package app

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/config"
	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
)

func TestHTTPSPasswordRecoveryIsSingleUseAndRevokesSessionsAtomically(t *testing.T) {
	const origin = "https://knowledge.test"
	const original = "synthetic-old-password"
	const replacement = "synthetic-new-password-e\u0301"
	const composed = "synthetic-new-password-é"
	ctx, conn, application, cfg := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = origin
		cfg.AuthLimits.Login = 70
		cfg.AuthLimits.Register = 70
		cfg.BrowserAuth = config.BrowserAuth{Mode: "cookie", RecoveryEnabled: true,
			RefreshKey: bytes.Repeat([]byte{1}, 32), CSRFKey: bytes.Repeat([]byte{2}, 32), RecoveryKey: bytes.Repeat([]byte{3}, 32)}
	})
	type browserSession struct {
		csrf    string
		cookies []*http.Cookie
	}
	peer := "192.0.2.20:41000"
	call := func(method, path, from string, session browserSession, body []byte) *httptest.ResponseRecorder {
		req := appRequest(method, origin+"/api/v1/auth"+path, bytes.NewReader(body)).WithContext(ctx)
		req.RemoteAddr = peer
		if session.csrf != "" {
			req.Header.Set("X-CSRF-Token", session.csrf)
		}
		if from != "" {
			req.Header.Set("Origin", from)
		}
		if len(body) != 0 {
			req.Header.Set("Content-Type", "application/json")
		}
		for _, cookie := range session.cookies {
			req.AddCookie(cookie)
		}
		reply := httptest.NewRecorder()
		application.server.Handler.ServeHTTP(reply, req)
		return reply
	}
	status := func(response *httptest.ResponseRecorder, want int) {
		t.Helper()
		if response.Code != want {
			t.Fatalf("want HTTP %d, got %d", want, response.Code)
		}
	}
	proof := func(purpose string, session browserSession) browserSession {
		t.Helper()
		reply := call("GET", "/csrf?purpose="+purpose, "", session, nil)
		status(reply, 200)
		var csrf struct {
			Token string `json:"csrf_token"`
		}
		if err := json.Unmarshal(reply.Body.Bytes(), &csrf); err != nil || csrf.Token == "" {
			t.Fatal("CSRF response lacked proof")
		}
		if len(session.cookies) == 0 {
			session.cookies = reply.Result().Cookies()
		}
		session.csrf = csrf.Token
		return session
	}
	enter := func(action, nickname, password string, want int) (uuid.UUID, browserSession) {
		t.Helper()
		reply := call("POST", "/browser/"+action, origin, proof(action, browserSession{}),
			passkeyJSON(t, map[string]string{"nickname": nickname, "password": password}))
		status(reply, want)
		if want >= 400 {
			return uuid.Nil, browserSession{}
		}
		var id struct{ User struct{ ID uuid.UUID } }
		if err := json.Unmarshal(reply.Body.Bytes(), &id); err != nil || id.User.ID == uuid.Nil {
			t.Fatal("authentication response did not contain an account")
		}
		return id.User.ID, browserSession{cookies: reply.Result().Cookies()}
	}
	replace := func(session browserSession, password string, want int) []string {
		t.Helper()
		reply := call("POST", "/browser/recovery-codes", origin, session,
			passkeyJSON(t, map[string]string{"password": password}))
		status(reply, want)
		if want != 201 {
			return nil
		}
		if !strings.Contains(reply.Header().Get("Cache-Control"), "no-store") {
			t.Fatal("code issue response allowed caching")
		}
		var codeSet struct{ Codes []string }
		if err := json.Unmarshal(reply.Body.Bytes(), &codeSet); err != nil || len(codeSet.Codes) != token.RecoveryCodeCount {
			t.Fatal("missing recovery codes")
		}
		return codeSet.Codes
	}
	resetBody := func(code, password string) []byte {
		return passkeyJSON(t, map[string]string{"code": code, "new_password": password})
	}
	reset := func(code, password string, want int) *httptest.ResponseRecorder {
		t.Helper()
		reply := call("POST", "/browser/password-reset", origin, proof("password_reset", browserSession{}), resetBody(code, password))
		status(reply, want)
		return reply
	}

	profile := call("GET", "/csrf", "", browserSession{}, nil)
	status(profile, 200)
	if !strings.Contains(profile.Body.String(), `"password_recovery":true`) {
		t.Fatal("enabled recovery did not advertise its availability")
	}
	account, first := enter("register", "recovery-user", original, 201)
	_, second := enter("login", "recovery-user", original, 200)
	other, foreign := enter("register", "recovery-other", original, 201)
	write := proof("write", first)
	replace(first, original, 403)
	replace(write, "wrong-synthetic-password", 401)
	firstSet := replace(write, original, 201)
	codes := replace(write, original, 201)
	codec, err := token.NewRecoveryCodec(cfg.BrowserAuth.RecoveryKey)
	if err != nil {
		t.Fatal(err)
	}
	digests := make(map[[32]byte]bool)
	for slot, code := range codes {
		digest, ok := codec.Digest(code)
		if !ok || digests[digest] {
			t.Fatal("issued code is malformed or duplicated")
		}
		digests[digest] = true
		var persisted []byte
		if err := conn.QueryRow(ctx, "SELECT digest FROM auth_recovery_codes WHERE user_id=$1 AND slot=$2", account, slot+1).
			Scan(&persisted); err != nil || !bytes.Equal(persisted, digest[:]) {
			t.Fatal("database did not store only the expected HMAC digest")
		}
	}
	// Each independent recovery probe group has its own synthetic client network.
	peer = "192.0.2.21:41000"
	invalidOld := reset(firstSet[0], replacement, 401).Body.String()
	if invalidOld != reset("invalid-fixture", replacement, 401).Body.String() {
		t.Fatal("invalid and regenerated codes were distinguishable")
	}
	badCSRF := proof("login", browserSession{})
	status(call("POST", "/browser/password-reset", origin, badCSRF, resetBody(codes[0], replacement)), 403)
	foreignOrigin := proof("password_reset", browserSession{})
	status(call("POST", "/browser/password-reset", "https://external.test", foreignOrigin, resetBody(codes[0], replacement)), 403)
	reset(codes[0], "too-short", 400)

	legacy := uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,refresh_token_hash,last_used_at,expires_at)
		VALUES($1,$2,'synthetic-legacy-recovery',now(),now()+INTERVAL '1 hour')`, legacy, account); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_password_events ADD CONSTRAINT fixture_reject_reset CHECK(kind<>'password_reset')"); err != nil {
		t.Fatal(err)
	}
	peer = "192.0.2.22:41000"
	reset(codes[0], replacement, 503)
	status(call("GET", "/browser/session", "", first, nil), 200)
	status(call("GET", "/browser/session", "", second, nil), 200)
	var intact bool
	if err := conn.QueryRow(ctx, `SELECT (SELECT credential_epoch=1 FROM users WHERE id=$1)
		AND (SELECT count(*)=8 FROM auth_recovery_codes WHERE user_id=$1)
		AND (SELECT count(*)=3 FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL)
		AND NOT EXISTS (SELECT FROM auth_password_events WHERE kind='password_reset')`, account).Scan(&intact); err != nil || !intact {
		t.Fatalf("failed audit left partial reset state: %v", err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_password_events DROP CONSTRAINT fixture_reject_reset"); err != nil {
		t.Fatal(err)
	}
	one, two := proof("password_reset", browserSession{}), proof("password_reset", browserSession{})
	body := resetBody(codes[0], replacement)
	pending := make(chan *httptest.ResponseRecorder, 2)
	for _, prepared := range []browserSession{one, two} {
		go func() { pending <- call("POST", "/browser/password-reset", origin, prepared, body) }()
	}
	counts := make(map[int]int)
	for range 2 {
		reply := <-pending
		counts[reply.Code]++
		if reply.Code == 204 && (reply.Body.Len() != 0 || !strings.Contains(reply.Header().Get("Cache-Control"), "no-store")) {
			t.Fatal("password reset returned credentials or a cacheable response")
		}
	}
	if counts[204] != 1 || counts[401] != 1 {
		t.Fatalf("same recovery code did not have one winner: %v", counts)
	}
	for _, old := range []browserSession{first, second} {
		status(call("GET", "/browser/session", "", old, nil), 401)
		status(call("GET", "/csrf?purpose=refresh", "", old, nil), 401)
	}
	status(call("GET", "/browser/session", "", foreign, nil), 200)
	if err := conn.QueryRow(ctx, `SELECT (SELECT credential_epoch=2 AND password_nfc FROM users WHERE id=$1)
		AND (SELECT count(*)=7 FROM auth_recovery_codes WHERE user_id=$1)
		AND (SELECT count(*)=3 AND bool_and(revoked_at IS NOT NULL) FROM auth_sessions WHERE user_id=$1)
		AND (SELECT count(*)=1 FROM auth_password_events WHERE user_id=$1 AND kind='password_reset' AND credential_epoch=2)`,
		account).Scan(&intact); err != nil || !intact {
		t.Fatalf("reset did not atomically update the password epoch, audit and session fence: %v", err)
	}
	peer = "192.0.2.23:41000"
	enter("login", "recovery-user", original, 401)
	got, fresh := enter("login", "recovery-user", composed, 200)
	if got != account {
		t.Fatal("reset diverged from the account being recovered")
	}
	status(call("GET", "/browser/session", "", fresh, nil), 200)
	if reply := reset(codes[0], replacement, 401); reply.Body.String() != invalidOld {
		t.Fatal("replay has a distinct public error")
	}

	pg, err := database.OpenPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pg.Close() })
	if err := authpg.BindSessionSchema(ctx, pg.GORM); err != nil {
		t.Fatal(err)
	}
	sessions := authpg.NewSessionRepository(pg.GORM)
	now := time.Now().UTC()
	if _, err := sessions.Create(ctx, repository.CreateSessionParams{
		VerifiedCredentialEpoch: 1, ID: uuid.New(), UserID: account, RefreshTokenHash: "synthetic-stale-login",
		CreatedAt: now, LastUsedAt: now, ExpiresAt: now.Add(time.Hour),
	}); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("legacy authentication with a stale verified password epoch created a session: %v", err)
	}
	ordinary := authpg.NewPasswordRecoveryRepository(sessions)
	foreignCodes := replace(proof("write", foreign), original, 201)
	digest, _ := codec.Digest(foreignCodes[0])
	if id, err := ordinary.FindRecoveryAccount(ctx, digest); err != nil || id != other {
		t.Fatalf("lookup before privilege change failed: %v", err)
	}
	if err := authpg.BootstrapIdentity(ctx, conn, other, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if err := ordinary.ResetPasswordWithCode(ctx, other, digest, "forbidden-credential"); !errors.Is(err, repository.ErrInvalidRecoveryCode) {
		t.Fatalf("transaction honored a lookup from before a role change: %v", err)
	}
	replace(proof("write", foreign), original, 403)
	if reply := reset(foreignCodes[0], replacement, 401); reply.Body.String() != invalidOld {
		t.Fatal("public recovery exposed privileged account state")
	}
}
