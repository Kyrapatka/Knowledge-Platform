package app

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/capacity"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
)

func TestRefreshAdmissionSharesBudgetAcrossVerifiedSessions(t *testing.T) {
	ctx, sql, app, _ := identityFixture(t)
	const account = `{"nickname":"refresh-budget","password":"synthetic-refresh-passphrase"}`
	var first, second, unrelated struct {
		Refresh string `json:"refresh_token"`
	}
	identityPOST(t, ctx, app, "/auth/register", "", account, http.StatusCreated, &first)
	identityPOST(t, ctx, app, "/auth/login", "", account, http.StatusOK, &second)
	identityPOST(t, ctx, app, "/auth/register", "", `{"nickname":"other-admission","password":"synthetic-account-passphrase"}`,
		http.StatusCreated, &unrelated)
	refresh := func(credential, peer string) (int, string) {
		t.Helper()
		body, err := json.Marshal(map[string]string{"refresh_token": credential})
		if err != nil {
			t.Fatal(err)
		}
		r := appRequest(http.MethodPost, "/api/v1/auth/refresh", strings.NewReader(string(body))).WithContext(ctx)
		r.RemoteAddr = peer
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		app.server.Handler.ServeHTTP(w, r)
		return w.Code, w.Header().Get("Retry-After")
	}
	const peer = "192.0.2.62:40000"
	if status, _ := refresh("synthetic-invalid-token", peer); status != http.StatusUnauthorized {
		t.Fatalf("unverified refresh returned %d", status)
	}
	for _, value := range []string{first.Refresh, second.Refresh, first.Refresh, second.Refresh, first.Refresh} {
		if status, _ := refresh(value, peer); status != http.StatusOK {
			t.Fatalf("burst refresh returned %d", status)
		}
	}
	var before, after time.Time
	lastUse := `SELECT max(s.last_used_at) FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE u.nickname_normalized='refresh-budget'`
	if err := sql.QueryRow(ctx, lastUse).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if status, retry := refresh(second.Refresh, peer); status != http.StatusTooManyRequests || retry == "" {
		t.Fatalf("shared refresh budget returned %d and %q", status, retry)
	}
	if err := sql.QueryRow(ctx, lastUse).Scan(&after); err != nil || !before.Equal(after) {
		t.Fatalf("denied refresh advanced the session: before=%v after=%v err=%v", before, after, err)
	}
	if status, _ := refresh(unrelated.Refresh, peer); status != http.StatusOK {
		t.Fatalf("one account's refresh limit affected a different account: %d", status)
	}
}

func TestManagedSessionQuotaAtConcurrentCapEdge(t *testing.T) {
	ctx, sql, fixture, cfg := identityFixture(t)
	if err := fixture.Close(); err != nil {
		t.Fatal(err)
	}
	actor := uuid.New()
	if _, err := sql.Exec(ctx, "INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES($1,'quota-fixture','quota-fixture','fixture')", actor); err != nil {
		t.Fatal(err)
	}
	pg, err := database.OpenAPIPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pg.Close() })
	store := authpg.NewSessionRepository(pg.GORM)
	create := func(sequence byte) (repository.ManagedSession, error) {
		return store.CreateManaged(ctx, repository.CreateManagedSessionParams{
			ID: uuid.New(), UserID: actor, CredentialEpoch: 1, Digest: [32]byte{sequence},
		})
	}
	var first uuid.UUID
	for i := byte(1); i <= 9; i++ {
		session, err := create(i)
		if err != nil {
			t.Fatal(err)
		}
		if i == 1 {
			first = session.ID
		}
	}
	start := make(chan struct{})
	results := make(chan error, 2)
	for i := byte(10); i <= 11; i++ {
		go func(sequence byte) {
			<-start
			_, err := create(sequence)
			results <- err
		}(i)
	}
	close(start)
	admitted, limited := 0, 0
	for range 2 {
		err := <-results
		switch {
		case err == nil:
			admitted++
		case errors.Is(err, auth.ErrSessionLimit):
			limited++
		default:
			t.Fatal(err)
		}
	}
	if admitted != 1 || limited != 1 {
		t.Fatalf("concurrent admission produced %d sessions and %d quota rejections", admitted, limited)
	}
	if err := store.Revoke(database.CriticalContext(ctx), first, time.Now()); err != nil {
		t.Fatal(err)
	}
	if _, err := create(12); err != nil {
		t.Fatalf("revocation did not make exactly one slot available: %v", err)
	}
	var active, total, generations int
	if err := sql.QueryRow(ctx, `SELECT count(*) FILTER(WHERE s.revoked_at IS NULL),count(DISTINCT s.id),count(g.generation)
		FROM auth_sessions s JOIN auth_refresh_generations g ON g.session_id=s.id WHERE s.user_id=$1`, actor).Scan(&active, &total, &generations); err != nil || active != 10 || total != 11 || generations != 11 {
		t.Fatalf("quota accounting drifted: active=%d total=%d generations=%d err=%v", active, total, generations, err)
	}
}

func TestPhysicalCapacityBlocksGrowthAndKeepsReadsAndLogout(t *testing.T) {
	ctx, sql, fixture, cfg := identityFixture(t)
	var principal struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
		User    struct{ ID uuid.UUID }
	}
	identityPOST(t, ctx, fixture, "/auth/register", "", `{"nickname":"capacity-fixture","password":"synthetic-capacity-passphrase"}`, http.StatusCreated, &principal)
	if principal.Access == "" || principal.Refresh == "" || principal.User.ID == uuid.Nil {
		t.Fatal("fixture did not register a signed session")
	}
	if err := fixture.Close(); err != nil {
		t.Fatal(err)
	}
	sample, err := json.Marshal(capacity.Snapshot{
		ObservedAt: time.Now().UTC(),
		Database:   capacity.Volume{TotalBytes: 100 * capacity.GiB, AvailableBytes: 60 * capacity.GiB},
		WAL:        capacity.Volume{TotalBytes: 100 * capacity.GiB, AvailableBytes: 5 * capacity.GiB},
		Temporary:  capacity.Volume{TotalBytes: 10 * capacity.GiB, AvailableBytes: 6 * capacity.GiB},
	})
	if err != nil {
		t.Fatal(err)
	}
	cfg.CapacitySnapshotPath = filepath.Join(t.TempDir(), "capacity.json")
	if err := os.WriteFile(cfg.CapacitySnapshotPath, sample, 0o600); err != nil {
		t.Fatal(err)
	}
	app, err := New(cfg, testLogger())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.Close() })
	blocked := identityRequest(ctx, app, http.MethodPost, "/folders", principal.Access, `{"title":"Should not exist","template_key":"english_words"}`)
	if blocked.Code != http.StatusServiceUnavailable || blocked.Body.String() != `{"error":"capacity_unavailable"}` || blocked.Header().Get("Retry-After") != "5" {
		t.Fatalf("growth during critical pressure returned HTTP %d: %s", blocked.Code, blocked.Body.String())
	}
	if got := identityRequest(ctx, app, http.MethodGet, "/folders", principal.Access, ""); got.Code != http.StatusOK {
		t.Fatalf("pressure blocked read-only routes: HTTP %d %s", got.Code, got.Body.String())
	}
	for _, path := range []string{"/training/plans", "/training/mock-presets", "/interview/concepts"} {
		if got := identityRequest(ctx, app, http.MethodGet, path, principal.Access, ""); got.Code != http.StatusOK {
			t.Fatalf("pressure blocked read-only route %s: HTTP %d %s", path, got.Code, got.Body.String())
		}
	}
	refreshBody, err := json.Marshal(map[string]string{"refresh_token": principal.Refresh})
	if err != nil {
		t.Fatal(err)
	}
	identityPOST(t, ctx, app, "/auth/logout", "", string(refreshBody), http.StatusNoContent, nil)
	var folders, revoked int
	if err := sql.QueryRow(ctx, `SELECT (SELECT count(*) FROM folders WHERE owner_id=$1),
		(SELECT count(*) FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NOT NULL)`, principal.User.ID).Scan(&folders, &revoked); err != nil || folders != 0 || revoked != 1 {
		t.Fatalf("growth or opaque logout committed unexpected state: folders=%d revoked=%d err=%v", folders, revoked, err)
	}
}

func TestLogoutAllCommitsWithAnExhaustedOrdinaryPool(t *testing.T) {
	ctx, sql, fixture, cfg := identityFixture(t)
	if err := fixture.Close(); err != nil {
		t.Fatal(err)
	}
	var pg *database.Postgres
	app, err := newWithDatabase(cfg, testLogger(), func(dsn string) (*database.Postgres, error) {
		var openErr error
		pg, openErr = database.OpenAPIPostgres(dsn)
		return pg, openErr
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.Close() })
	var principal struct {
		Access string `json:"access_token"`
		User   struct{ ID uuid.UUID }
	}
	identityPOST(t, ctx, app, "/auth/register", "", `{"nickname":"pressure-fixture","password":"synthetic-admission-passphrase"}`, http.StatusCreated, &principal)
	if principal.Access == "" || principal.User.ID == uuid.Nil {
		t.Fatal("the fixture did not register a signed session")
	}
	if limit := pg.SQL.Stats().MaxOpenConnections; limit != 14 {
		t.Fatalf("ordinary connection budget is %d", limit)
	}
	for range 14 {
		conn, err := pg.SQL.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = conn.Close() })
	}
	read := identityRequest(ctx, app, http.MethodGet, "/folders", principal.Access, "")
	if read.Code != http.StatusServiceUnavailable || read.Header().Get("Retry-After") != "1" {
		t.Fatalf("ordinary request under pressure returned HTTP %d: %s", read.Code, read.Body.String())
	}
	logout := identityRequest(ctx, app, http.MethodPost, "/auth/logout-all", principal.Access, "{}")
	if logout.Code != http.StatusNoContent {
		t.Fatalf("critical revocation under pressure returned HTTP %d: %s", logout.Code, logout.Body.String())
	}
	var count int
	if err := sql.QueryRow(ctx, "SELECT count(*) FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NOT NULL", principal.User.ID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("successful critical revocation committed %d rows: %v", count, err)
	}
}
