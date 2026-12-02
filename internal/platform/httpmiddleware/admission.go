package httpmiddleware

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"hash/maphash"
	"math"
	randdelay "math/rand/v2"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const (
	admissionShards = 64
	reliefShards    = 4
	admissionKeys   = 100_000
	admissionIdle   = 15 * time.Minute
)

type bucketClass uint8

const (
	ingressOrdinary bucketClass = iota
	guestNetwork
	authenticatedNetwork
	ordinaryActor
	loginIngress
	loginNetwork
	refreshActor
	refreshSession
	ingressRelief
	reliefNetwork
	reliefActor
)

// Every starting profile refills its full burst in less than admissionIdle.
var admissionRates = [...]struct{ perSecond, burst float64 }{
	ingressOrdinary:      {100, 100},
	guestNetwork:         {1, 10},
	authenticatedNetwork: {10, 100},
	ordinaryActor:        {3, 30},
	loginIngress:         {10, 10},
	loginNetwork:         {10.0 / 60, 5},
	refreshActor:         {30.0 / 60, 5},
	refreshSession:       {30.0 / 60, 5},
	ingressRelief:        {10, 10},
	reliefNetwork:        {20.0 / 60, 5},
	reliefActor:          {20.0 / 60, 5},
}

type admissionKey struct {
	class   bucketClass
	subject [32]byte
}

type admissionBucket struct {
	updated time.Time
	tokens  float64
}

type admissionShard struct {
	mu        sync.Mutex
	keys      map[admissionKey]admissionBucket
	limit     int
	nextSweep time.Time
}

type admissionLimiter struct {
	shards [admissionShards]admissionShard
	hash   maphash.Seed
	ipKey  [32]byte
	now    func() time.Time
}

func newAdmissionLimiter(now func() time.Time) *admissionLimiter {
	l := &admissionLimiter{hash: maphash.MakeSeed(), now: now}
	rand.Read(l.ipKey[:])
	for i := range l.shards {
		s := &l.shards[i]
		s.keys = make(map[admissionKey]admissionBucket)
		s.limit = admissionKeys / admissionShards
		if i < admissionKeys%admissionShards {
			s.limit++
		}
	}
	return l
}

func (l *admissionLimiter) network(value string) [32]byte {
	ip, err := netip.ParseAddr(value)
	if err != nil {
		// Unparseable addresses share one budget.
		return [32]byte{}
	}
	ip = ip.Unmap().WithZone("")
	if ip.Is6() {
		ip = netip.PrefixFrom(ip, 64).Masked().Addr()
	}
	mac := hmac.New(sha256.New, l.ipKey[:])
	mac.Write(ip.AsSlice())
	return [32]byte(mac.Sum(nil))
}

func (l *admissionLimiter) shard(key admissionKey) int {
	hash := maphash.Comparable(l.hash, key)
	if key.class >= ingressRelief {
		return admissionShards - reliefShards + int(hash%reliefShards)
	}
	return int(hash % (admissionShards - reliefShards))
}

// reserve consumes one token from every applicable bucket or leaves all balances intact.
// Callers provide distinct classes in each stage.
func (l *admissionLimiter) reserve(keys ...admissionKey) time.Duration {
	indexes := make([]int, len(keys))
	for i, key := range keys {
		indexes[i] = l.shard(key)
	}
	shards := slices.Clone(indexes)
	slices.Sort(shards)
	shards = slices.Compact(shards)
	for _, index := range shards {
		l.shards[index].mu.Lock()
	}
	defer func() {
		for i := len(shards) - 1; i >= 0; i-- {
			l.shards[shards[i]].mu.Unlock()
		}
	}()
	now := l.now()
	for _, index := range shards {
		s := &l.shards[index]
		if now.Before(s.nextSweep) {
			continue
		}
		for key, bucket := range s.keys {
			if now.Sub(bucket.updated) >= admissionIdle {
				delete(s.keys, key)
			}
		}
		s.nextSweep = now.Add(time.Minute)
	}
	var retry time.Duration
	pending := make([]admissionBucket, len(keys))
	var newInShard [admissionShards]int
	for i, key := range keys {
		s := &l.shards[indexes[i]]
		profile := admissionRates[key.class]
		bucket, exists := s.keys[key]
		if !exists {
			newInShard[indexes[i]]++
			if len(s.keys)+newInShard[indexes[i]] > s.limit {
				retry = max(retry, s.nextSweep.Sub(now))
			}
			bucket = admissionBucket{updated: now, tokens: profile.burst}
		} else if elapsed := now.Sub(bucket.updated); elapsed > 0 {
			bucket.tokens = min(profile.burst, bucket.tokens+elapsed.Seconds()*profile.perSecond)
			bucket.updated = now
		}
		if bucket.tokens < 1 {
			deficit := time.Duration(math.Ceil((1 - bucket.tokens) / profile.perSecond * float64(time.Second)))
			retry = max(retry, bucket.updated.Sub(now)+deficit)
		}
		pending[i] = bucket
	}
	if retry > 0 {
		return retry
	}
	for i, key := range keys {
		pending[i].tokens--
		l.shards[indexes[i]].keys[key] = pending[i]
	}
	return 0
}

type rateLimitError struct{ retry time.Duration }

func (rateLimitError) Error() string { return "request rate limit exceeded" }

func WriteRateLimit(c *gin.Context, err error) bool {
	var limited rateLimitError
	var login auth.LoginRateLimit
	switch {
	case errors.As(err, &limited):
	case errors.As(err, &login):
		limited.retry = login.RetryAfter
	default:
		return false
	}
	c.Header("Retry-After", strconv.Itoa(min(3600, max(1, int(math.Ceil(limited.retry.Seconds()))))))
	c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "rate_limited"})
	return true
}

// Admission applies a coarse edge budget, followed by network and actor budgets
// after credential signature verification. All registered API aliases share them.
func Admission() gin.HandlerFunc {
	return newAdmissionLimiter(time.Now).middleware()
}

func (l *admissionLimiter) middleware() gin.HandlerFunc {
	ordinarySlots := make(chan struct{}, 64)
	reliefSlots := make(chan struct{}, 8)
	heavySlots := make(chan struct{}, 4)
	gradeSlots := make(chan struct{}, 8)
	return func(c *gin.Context) {
		path := c.FullPath()
		if !strings.HasPrefix(path, "/api/v1/") {
			c.Next()
			return
		}
		ip := l.network(c.ClientIP())
		edge, actor := ingressOrdinary, ordinaryActor
		slots := ordinarySlots
		guest := guestAuthRoute(c, path)
		opaqueRelief := opaqueReliefRoute(c, path)
		var retry time.Duration
		if opaqueRelief || signedReliefRoute(c.Request.Method, path) {
			edge, actor = ingressRelief, reliefActor
			slots = reliefSlots
			retry = l.reserve(admissionKey{class: edge}, admissionKey{class: reliefNetwork, subject: ip})
		} else if c.Request.Method == http.MethodPost && (path == "/api/v1/auth/login" || path == "/api/v1/auth/browser/login") {
			retry = l.reserve(admissionKey{class: edge}, admissionKey{class: guestNetwork, subject: ip},
				admissionKey{class: loginIngress}, admissionKey{class: loginNetwork, subject: ip})
		} else if guest {
			retry = l.reserve(admissionKey{class: edge}, admissionKey{class: guestNetwork, subject: ip})
		} else {
			retry = l.reserve(admissionKey{class: edge})
		}
		if retry > 0 {
			WriteRateLimit(c, rateLimitError{retry})
			return
		}
		if !takeRequestSlot(c, slots) {
			return
		}
		defer func() { <-slots }()
		if heavyImportRoute(path) {
			if !takeRequestSlot(c, heavySlots) {
				return
			}
			defer func() { <-heavySlots }()
		}
		if gradeRoute(c.Request.Method, path) {
			if !takeRequestSlot(c, gradeSlots) {
				return
			}
			defer func() { <-gradeSlots }()
		}
		ctx := c.Request.Context()
		if actor == reliefActor && !opaqueRelief {
			ctx = database.CriticalContext(ctx)
		}
		if c.Request.Method == http.MethodPost && (path == "/api/v1/auth/refresh" || path == "/api/v1/auth/browser/refresh") {
			ctx = auth.WithRefreshAdmission(ctx, func(actorID, sessionID uuid.UUID) error {
				actorKey := admissionKey{class: refreshActor}
				sessionKey := admissionKey{class: refreshSession}
				copy(actorKey.subject[:], actorID[:])
				copy(sessionKey.subject[:], sessionID[:])
				if retry := l.reserve(actorKey, sessionKey); retry > 0 {
					return rateLimitError{retry}
				}
				return nil
			})
		}
		c.Request = c.Request.WithContext(auth.WithActorAdmission(ctx, func(id uuid.UUID) error {
			var retry time.Duration
			key := admissionKey{class: actor}
			copy(key.subject[:], id[:])
			switch {
			case id == uuid.Nil:
				if !guest && actor != reliefActor {
					retry = l.reserve(admissionKey{class: guestNetwork, subject: ip})
				}
			case actor == reliefActor:
				retry = l.reserve(key)
			default:
				retry = l.reserve(key, admissionKey{class: authenticatedNetwork, subject: ip})
			}
			if retry > 0 {
				return rateLimitError{retry}
			}
			return nil
		}))
		c.Next()
	}
}

func opaqueReliefRoute(c *gin.Context, path string) bool {
	return (c.Request.Method == http.MethodPost && (path == "/api/v1/auth/logout" || path == "/api/v1/auth/browser/logout")) ||
		(c.Request.Method == http.MethodGet && path == "/api/v1/auth/csrf" && c.Query("purpose") == "logout")
}

func takeRequestSlot(c *gin.Context, slots chan struct{}) bool {
	select {
	case slots <- struct{}{}:
		return true
	default:
		c.Header("Retry-After", strconv.Itoa(1+randdelay.IntN(3)))
		c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "service_unavailable"})
		return false
	}
}

func heavyImportRoute(path string) bool {
	switch path {
	case "/api/v1/interview/seed/import", "/api/v1/folders/import", "/api/v1/folders/import/validate",
		"/api/v1/folders/:folderID/materials/import", "/api/v1/folders/:folderID/materials/import/validate":
		return true
	}
	return false
}

func gradeRoute(method, path string) bool {
	if method != http.MethodPost {
		return false
	}
	switch path {
	case "/api/v1/training/sessions/:sessionID/actions", "/api/v1/training/sessions/:sessionID/materials/:materialID/skip-rehab",
		"/api/v1/training/sessions/:sessionID/materials/:materialID/start-final":
		return true
	}
	return false
}

func guestAuthRoute(c *gin.Context, path string) bool {
	switch path {
	case "/api/v1/auth/csrf":
		return c.Query("purpose") != "write"
	case "/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/refresh", "/api/v1/auth/logout",
		"/api/v1/auth/browser/login", "/api/v1/auth/browser/register", "/api/v1/auth/browser/refresh",
		"/api/v1/auth/browser/logout", "/api/v1/auth/browser/password-reset":
		return true
	}
	return false
}

func signedReliefRoute(method, path string) bool {
	switch method {
	case http.MethodPost:
		switch path {
		case "/api/v1/auth/logout-all", "/api/v1/training/plans/:planID/cancel", "/api/v1/training/sessions/:sessionID/cancel":
			return true
		}
	case http.MethodDelete:
		switch path {
		case "/api/v1/auth/passkeys/credentials/:credential", "/api/v1/folders/:folderID", "/api/v1/folders/:folderID/materials/:materialID",
			"/api/v1/materials/:materialID/exercises/:exerciseID", "/api/v1/training/mock-presets/:presetID":
			return true
		}
	}
	return false
}
