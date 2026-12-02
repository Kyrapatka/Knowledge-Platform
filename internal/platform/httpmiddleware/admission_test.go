package httpmiddleware

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func TestAdmissionAtomicallyReservesSharedLimits(t *testing.T) {
	now := time.Now()
	limiter := newAdmissionLimiter(func() time.Time { return now })
	ip := admissionKey{class: authenticatedNetwork, subject: limiter.network("2001:db8::1")}
	actor := admissionKey{class: ordinaryActor, subject: [32]byte{1}}
	var accepted atomic.Int32
	var wg sync.WaitGroup
	for range 80 {
		wg.Go(func() {
			if limiter.reserve(actor, ip) == 0 {
				accepted.Add(1)
			}
		})
	}
	wg.Wait()
	if got := accepted.Load(); got != 30 {
		t.Fatalf("actor burst accepted %d requests, want 30", got)
	}
	for range 70 {
		if limiter.reserve(ip) != 0 {
			t.Fatal("an actor rejection consumed a network token")
		}
	}
	if limiter.reserve(ip) == 0 {
		t.Fatal("network burst limit was bypassed")
	}
	now = now.Add(-time.Hour)
	if limiter.reserve(actor) == 0 {
		t.Fatal("clock reversal refilled a depleted bucket")
	}
	now = now.Add(time.Hour + 334*time.Millisecond)
	if limiter.reserve(ip, actor) != 0 || limiter.reserve(actor) == 0 {
		t.Fatal("bucket did not refill monotonically at the configured rate")
	}
}

func TestAdmissionNetworkAndBoundedKeySpace(t *testing.T) {
	now := time.Now()
	limiter := newAdmissionLimiter(func() time.Time { return now })
	if limiter.network("2001:db8::1") != limiter.network("2001:db8::ffff") ||
		limiter.network("2001:db8::1") == limiter.network("2001:db8:0:1::1") ||
		limiter.network("192.0.2.1") != limiter.network("::ffff:192.0.2.1") {
		t.Fatal("network prefix normalization did not match the admission policy")
	}
	var total int
	for i := range limiter.shards {
		total += limiter.shards[i].limit
	}
	if total != admissionKeys {
		t.Fatalf("key space budget %d, want %d", total, admissionKeys)
	}
	first := admissionKey{class: guestNetwork, subject: [32]byte{1}}
	second := admissionKey{class: guestNetwork}
	for limiter.shard(first) != limiter.shard(second) || first == second {
		id := uuid.New()
		copy(second.subject[:], id[:])
	}
	limiter.shards[limiter.shard(first)].limit = 1
	for range 10 {
		if limiter.reserve(first) != 0 {
			t.Fatal("first key did not get its initial budget")
		}
	}
	if limiter.reserve(second) == 0 || limiter.reserve(first) == 0 {
		t.Fatal("a new key evicted an active restriction")
	}
	if limiter.reserve(admissionKey{class: reliefActor}) != 0 {
		t.Fatal("ordinary key exhaustion blocked relief")
	}
	now = now.Add(admissionIdle)
	if limiter.reserve(second) != 0 {
		t.Fatal("fully replenished idle key was not reclaimed")
	}
}

func TestAdmissionHTTPKeepsReliefAfterOrdinaryAliasesExhaustActorBudget(t *testing.T) {
	now := time.Now()
	router := gin.New()
	if err := router.SetTrustedProxies(nil); err != nil {
		t.Fatal(err)
	}
	router.Use(newAdmissionLimiter(func() time.Time { return now }).middleware())
	actor := uuid.New()
	handler := func(c *gin.Context) {
		if !WriteRateLimit(c, auth.CheckActorAdmission(c.Request.Context(), actor)) {
			c.Status(http.StatusNoContent)
		}
	}
	router.GET("/api/v1/folders", handler)
	router.GET("/api/v1/library", handler)
	router.POST("/api/v1/training/sessions/:sessionID/cancel", handler)
	request := func(method, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("X-Forwarded-For", "192.0.2.200")
		r.Header.Set("X-Priority", "critical")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	for range 15 {
		if request(http.MethodGet, "/api/v1/folders").Code != 204 || request(http.MethodGet, "/api/v1/library").Code != 204 {
			t.Fatal("ordinary aliases did not share the expected burst")
		}
	}
	if reply := request(http.MethodGet, "/api/v1/library"); reply.Code != 429 || reply.Header().Get("Retry-After") != "1" {
		t.Fatalf("rate rejection HTTP %d, Retry-After %q", reply.Code, reply.Header().Get("Retry-After"))
	}
	if reply := request(http.MethodPost, "/api/v1/training/sessions/test/cancel"); reply.Code != 204 {
		t.Fatalf("ordinary budget denied signed relief: HTTP %d", reply.Code)
	}
}

func TestAdmissionHTTPInFlightExhaustionAndRelease(t *testing.T) {
	for _, profile := range []struct {
		name, primaryRoute, primaryPath, secondRoute, secondPath string
		slots                                                    int
	}{
		{"import", "/api/v1/interview/seed/import", "/api/v1/interview/seed/import", "/api/v1/folders/import", "/api/v1/folders/import", 4},
		{"grade", "/api/v1/training/sessions/:sessionID/actions", "/api/v1/training/sessions/test/actions",
			"/api/v1/training/sessions/:sessionID/materials/:materialID/skip-rehab", "/api/v1/training/sessions/test/materials/card/skip-rehab", 8},
	} {
		t.Run(profile.name, func(t *testing.T) {
			assertSharedInFlightSlots(t, profile.primaryRoute, profile.primaryPath, profile.secondRoute, profile.secondPath, profile.slots)
		})
	}
}

func assertSharedInFlightSlots(t *testing.T, primaryRoute, primaryPath, secondRoute, secondPath string, slots int) {
	t.Helper()
	now := time.Now()
	router := gin.New()
	router.Use(newAdmissionLimiter(func() time.Time { return now }).middleware())
	entered := make(chan struct{}, slots)
	router.POST(primaryRoute, func(c *gin.Context) {
		entered <- struct{}{}
		<-c.Request.Context().Done()
		c.Status(http.StatusNoContent)
	})
	router.POST(secondRoute, func(c *gin.Context) { c.Status(http.StatusNoContent) })
	router.POST("/api/v1/auth/logout-all", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	run := func(r *http.Request) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	var wg sync.WaitGroup
	for range slots {
		wg.Go(func() {
			run(httptest.NewRequestWithContext(ctx, http.MethodPost, primaryPath, nil))
		})
	}
	for range slots {
		select {
		case <-entered:
		case <-time.After(5 * time.Second):
			t.Fatal("requests did not enter the execution lane")
		}
	}
	if reply := run(httptest.NewRequest(http.MethodPost, secondPath, nil)); reply.Code != 503 || reply.Header().Get("Retry-After") == "" {
		t.Fatalf("execution lane saturation returned HTTP %d", reply.Code)
	}
	if reply := run(httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout-all", nil)); reply.Code != 204 {
		t.Fatalf("execution lane saturation denied relief: %d", reply.Code)
	}
	cancel()
	wg.Wait()
	if reply := run(httptest.NewRequest(http.MethodPost, secondPath, nil)); reply.Code != 204 {
		t.Fatalf("cancelled requests retained their permits: %d", reply.Code)
	}
}

func TestAdmissionAnonymousRejectsUntrustedForwardedAddresses(t *testing.T) {
	now := time.Now()
	router := gin.New()
	if err := router.SetTrustedProxies(nil); err != nil {
		t.Fatal(err)
	}
	router.Use(newAdmissionLimiter(func() time.Time { return now }).middleware())
	router.GET("/api/v1/library", func(c *gin.Context) {
		if !WriteRateLimit(c, auth.CheckActorAdmission(c.Request.Context(), uuid.Nil)) {
			c.Status(http.StatusUnauthorized)
		}
	})
	for i := 1; i <= 11; i++ {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/library", nil)
		r.Header.Set("X-Forwarded-For", fmt.Sprintf("192.0.2.%d", i))
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		want := http.StatusUnauthorized
		if i == 11 {
			want = http.StatusTooManyRequests
		}
		if w.Code != want {
			t.Fatalf("anonymous request %d returned HTTP %d instead of %d", i, w.Code, want)
		}
	}
}

func TestAdmissionLoginAliasesShareThePreauthenticationBucket(t *testing.T) {
	now := time.Date(2026, 12, 2, 8, 0, 0, 0, time.UTC)
	router := gin.New()
	if err := router.SetTrustedProxies(nil); err != nil {
		t.Fatal(err)
	}
	router.Use(newAdmissionLimiter(func() time.Time { return now }).middleware())
	login := func(c *gin.Context) { c.Status(http.StatusUnauthorized) }
	paths := []string{"/api/v1/auth/login", "/api/v1/auth/browser/login"}
	for _, path := range paths {
		router.POST(path, login)
	}
	request := func(attempt int, remote string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, paths[attempt%len(paths)], nil)
		r.RemoteAddr = remote
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	for i := range 5 {
		if w := request(i, "192.0.2.1:50000"); w.Code != http.StatusUnauthorized {
			t.Fatalf("login burst request %d returned HTTP %d", i, w.Code)
		}
	}
	if w := request(5, "192.0.2.1:50000"); w.Code != http.StatusTooManyRequests || w.Header().Get("Retry-After") != "6" {
		t.Fatalf("shared login alias rate returned HTTP %d and %q", w.Code, w.Header().Get("Retry-After"))
	}
	for i := range 5 {
		if w := request(i, "192.0.2.2:50000"); w.Code != http.StatusUnauthorized {
			t.Fatalf("distinct client request %d returned HTTP %d", i, w.Code)
		}
	}
	if w := request(0, "192.0.2.3:50000"); w.Code != http.StatusTooManyRequests {
		t.Fatalf("global login rate returned HTTP %d", w.Code)
	}
	now = now.Add(6 * time.Second)
	if w := request(6, "192.0.2.1:50000"); w.Code != http.StatusUnauthorized {
		t.Fatalf("login rate did not recover: HTTP %d", w.Code)
	}
}
