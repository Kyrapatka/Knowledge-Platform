package app

import (
	"context"
	"errors"
	"net/http"
	"net/netip"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
)

func TestDurableLoginReservationsAndFailureGenerations(t *testing.T) {
	ctx, sql, fixture, cfg := identityFixture(t)
	if err := fixture.Close(); err != nil {
		t.Fatal(err)
	}
	pg, err := database.OpenAPIPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pg.Close() })
	store, err := authpg.OpenLoginAdmission(ctx, pg.GORM, []byte(cfg.JWTSecret))
	if err != nil || store == nil {
		t.Fatalf("login admission unavailable after migration: %v", err)
	}
	ip := netip.MustParseAddr("2001:db8:20::1")
	otherInPrefix := netip.MustParseAddr("2001:db8:20::f")
	start := make(chan struct{})
	type result struct {
		finish func(context.Context, bool) error
		err    error
	}
	results := make(chan result, 6)
	for i := range 6 {
		go func(address netip.Addr) {
			<-start
			finish, err := store.ReserveLogin(ctx, "unregistered-fixture", &address)
			results <- result{finish, err}
		}([]netip.Addr{ip, otherInPrefix}[i%2])
	}
	close(start)
	var reserved []func(context.Context, bool) error
	var limited int
	for range 6 {
		r := <-results
		var denial auth.LoginRateLimit
		switch {
		case r.err == nil:
			reserved = append(reserved, r.finish)
		case errors.As(r.err, &denial) && denial.RetryAfter > 0:
			limited++
		default:
			t.Fatalf("reserve login: %v", r.err)
		}
	}
	if len(reserved) != 5 || limited != 1 {
		t.Fatalf("admitted %d reservations and denied %d", len(reserved), limited)
	}
	var keys, reservations int
	if err := sql.QueryRow(ctx, `SELECT (SELECT count(*) FROM auth_login_windows),
		(SELECT count(*) FROM auth_login_reservations)`).Scan(&keys, &reservations); err != nil || keys != 2 || reservations != 10 {
		t.Fatalf("partial or duplicated reservations: keys=%d rows=%d err=%v", keys, reservations, err)
	}
	for _, finish := range reserved {
		if err := finish(ctx, true); err != nil {
			t.Fatal(err)
		}
	}
	reserve := func() func(context.Context, bool) error {
		t.Helper()
		finish, err := store.ReserveLogin(ctx, "unregistered-fixture", &ip)
		if err != nil {
			t.Fatal(err)
		}
		return finish
	}
	assertFailures := func(account, network int) {
		t.Helper()
		var a, n int
		if err := sql.QueryRow(ctx, `SELECT max(failures) FILTER (WHERE kind=1),max(failures) FILTER (WHERE kind=2)
			FROM auth_login_windows`).Scan(&a, &n); err != nil || a != account || n != network {
			t.Fatalf("wrong failure counters: account=%d network=%d err=%v", a, n, err)
		}
	}
	older, newer := reserve(), reserve()
	if err := newer(ctx, false); err != nil {
		t.Fatal(err)
	}
	if err := older(ctx, true); err != nil {
		t.Fatal(err)
	}
	assertFailures(1, 1)
	if err := newer(ctx, false); err != nil {
		t.Fatal(err)
	}
	assertFailures(1, 1)
	if err := reserve()(ctx, true); err != nil {
		t.Fatal(err)
	}
	assertFailures(0, 1)
	unknown := reserve()
	if _, err := sql.Exec(ctx, "UPDATE auth_login_reservations SET expires_at=clock_timestamp()-interval '1 second'"); err != nil {
		t.Fatal(err)
	}
	if err := unknown(ctx, true); err != nil {
		t.Fatal(err)
	}
	assertFailures(1, 2)
}

func TestLoginFailureBudgetSurvivesAPIReinitialization(t *testing.T) {
	ctx, sql, app, cfg := identityFixture(t)
	const body = `{"nickname":"absent-fixture","password":"synthetic-wrong-password"}`
	for i := 1; i <= 5; i++ {
		failed := identityRequest(ctx, app, http.MethodPost, "/auth/login", "", body)
		if failed.Code != 401 || failed.Body.String() != `{"error":"invalid_credentials"}` {
			t.Fatalf("attempt %d returned HTTP %d: %s", i, failed.Code, failed.Body.String())
		}
	}
	var keys int
	if err := sql.QueryRow(ctx, `SELECT count(*) FROM auth_login_windows WHERE octet_length(digest)=32 AND failures=5 AND blocked_until IS NOT NULL`).Scan(&keys); err != nil || keys != 2 {
		t.Fatalf("failure boundary did not persist for both keys: %d (%v)", keys, err)
	}
	if err := app.Close(); err != nil {
		t.Fatal(err)
	}
	// Give the restarted process a deterministic remainder of the same penalty.
	if _, err := sql.Exec(ctx, "UPDATE auth_login_windows SET blocked_until=clock_timestamp()+interval '10 seconds'"); err != nil {
		t.Fatal(err)
	}
	restarted, err := New(cfg, testLogger())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = restarted.Close() })
	limited := identityRequest(ctx, restarted, http.MethodPost, "/auth/login", "", body)
	if limited.Code != http.StatusTooManyRequests || limited.Header().Get("Retry-After") == "" || limited.Body.String() != `{"error":"rate_limited"}` {
		t.Fatalf("fresh process returned HTTP %d: %s", limited.Code, limited.Body.String())
	}
	if err := sql.QueryRow(ctx, "SELECT count(*) FROM auth_login_reservations").Scan(&keys); err != nil || keys != 0 {
		t.Fatalf("denied attempts reserved work: %d (%v)", keys, err)
	}
}

func TestLoginAdmissionCapacityPreservesLiveKeysAndSweepsExpired(t *testing.T) {
	ctx, sql, fixture, cfg := identityFixture(t)
	if err := fixture.Close(); err != nil {
		t.Fatal(err)
	}
	pg, err := database.OpenAPIPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pg.Close() })
	store, err := authpg.OpenLoginAdmission(ctx, pg.GORM, []byte(cfg.JWTSecret))
	if err != nil || store == nil {
		t.Fatalf("login admission unavailable after migration: %v", err)
	}
	ip := netip.MustParseAddr("192.0.2.35")
	const account = "capacity-fixture"
	finish, err := store.ReserveLogin(ctx, account, &ip)
	if err != nil {
		t.Fatal(err)
	}
	if err := finish(ctx, true); err != nil {
		t.Fatal(err)
	}
	var bucket int
	if err := sql.QueryRow(ctx, "DELETE FROM auth_login_windows WHERE kind=1 RETURNING bucket").Scan(&bucket); err != nil {
		t.Fatal(err)
	}
	maxSlots := 1562
	if bucket < 32 {
		maxSlots++
	}
	if _, err := sql.Exec(ctx, `INSERT INTO auth_login_windows
		(kind,digest,bucket,slot,window_ends,expires_at,failures,generation,last_failed)
		SELECT 1,set_byte(sha256(convert_to('fixture-' || slot,'UTF8')),0,$1),$1,slot,
		clock_timestamp()+interval '15 minutes',clock_timestamp()+interval '24 hours',1,1,1
		FROM generate_series(1,$2) AS slots(slot)
		ON CONFLICT (bucket,slot) DO NOTHING`, bucket, maxSlots); err != nil {
		t.Fatal(err)
	}
	if _, err := store.ReserveLogin(ctx, account, &ip); !errors.Is(err, auth.ErrIdentityUnavailable) {
		t.Fatalf("full bucket accepted new key: %v", err)
	}
	var slots, reservations int
	if err := sql.QueryRow(ctx, `SELECT (SELECT count(*) FROM auth_login_windows WHERE bucket=$1),
		(SELECT count(*) FROM auth_login_reservations)`, bucket).Scan(&slots, &reservations); err != nil || slots != maxSlots || reservations != 0 {
		t.Fatalf("capacity denial changed admission state: slots=%d reservations=%d err=%v", slots, reservations, err)
	}
	if _, err := sql.Exec(ctx, `UPDATE auth_login_windows SET expires_at=clock_timestamp()-interval '1 minute'
		WHERE bucket=$1 AND kind=1 AND slot IN
		(SELECT slot FROM auth_login_windows WHERE bucket=$1 AND kind=1 ORDER BY slot LIMIT 201)`, bucket); err != nil {
		t.Fatal(err)
	}
	for _, expected := range []int64{200, 1, 0} {
		if removed, err := store.SweepExpired(ctx); err != nil || removed != expected {
			t.Fatalf("sweep removed %d, want %d: %v", removed, expected, err)
		}
	}
	if _, err := store.ReserveLogin(ctx, account, &ip); err != nil {
		t.Fatalf("expired keys did not free capacity: %v", err)
	}
}
