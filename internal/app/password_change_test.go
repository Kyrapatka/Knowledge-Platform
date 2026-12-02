package app

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/config"
	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
)

func TestHTTPSPasswordChangeFencesTheVerifiedCredentialAndSession(t *testing.T) {
	const origin = "https://knowledge.test"
	const previous = "legacy-short"
	const next = "synthetic-rotation-e\u0301"
	ctx, conn, app, cfg := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = origin
		cfg.AuthLimits.Login = 40
		cfg.BrowserAuth = config.BrowserAuth{Mode: "cookie", PasswordChangeEnabled: true,
			RefreshKey: bytes.Repeat([]byte{1}, 32), CSRFKey: bytes.Repeat([]byte{2}, 32)}
	})
	id := uuid.New()
	hasher := password.NewArgon2id()
	initialHash, err := hasher.Hash(previous)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash)
		VALUES($1,'password-legacy','password-legacy',$2)`, id, initialHash); err != nil {
		t.Fatal(err)
	}
	call := func(method, path, csrf string, cookies []*http.Cookie, body []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := appRequest(method, origin+"/api/v1/auth"+path, bytes.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", origin)
		if len(body) != 0 {
			req.Header.Set("Content-Type", "application/json")
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		for _, cookie := range cookies {
			req.AddCookie(cookie)
		}
		reply := httptest.NewRecorder()
		app.server.Handler.ServeHTTP(reply, req)
		if reply.Code != want {
			t.Fatalf("%s %s returned HTTP %d instead of %d", method, path, reply.Code, want)
		}
		return reply
	}
	proof := func(purpose string, cookies []*http.Cookie) (string, []*http.Cookie) {
		t.Helper()
		resp := call("GET", "/csrf?purpose="+purpose, "", cookies, nil, 200)
		var data struct {
			CSRF string `json:"csrf_token"`
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &data); err != nil || data.CSRF == "" {
			t.Fatal("CSRF proof was missing")
		}
		return data.CSRF, resp.Result().Cookies()
	}
	login := func(value string, want int, advice bool) []*http.Cookie {
		t.Helper()
		csrf, jar := proof("login", nil)
		resp := call("POST", "/browser/login", csrf, jar, passkeyJSON(t, map[string]string{
			"nickname": "password-legacy", "password": value,
		}), want)
		var result struct {
			Advice bool `json:"password_update_recommended"`
			User   struct{ ID uuid.UUID }
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &result); err != nil ||
			result.Advice != advice || (want == 200 && result.User.ID != id) {
			t.Fatal("login did not preserve the account or scoped password advice")
		}
		return resp.Result().Cookies()
	}
	profile := call("GET", "/csrf", "", nil, nil, 200)
	if !strings.Contains(profile.Body.String(), `"password_change":true`) {
		t.Fatal("password change unavailable in profile")
	}
	login("invalid-old-password", 401, false)
	first, second := login(previous, 200, true), login(previous, 200, true)
	csrf, _ := proof("write", first)
	change := func(value, newValue, writeProof string, want int) *httptest.ResponseRecorder {
		t.Helper()
		return call("POST", "/browser/password-change", writeProof, first, passkeyJSON(t, map[string]string{
			"current_password": value, "new_password": newValue,
		}), want)
	}
	change(previous, next, "", 403)
	change("invalid-old-password", next, csrf, 401)
	change(previous, "short", csrf, 400)
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_password_events ADD CONSTRAINT fixture_change_audit_failure CHECK(kind<>'password_changed')"); err != nil {
		t.Fatal(err)
	}
	change(previous, next, csrf, 503)
	for _, cookies := range [][]*http.Cookie{first, second} {
		call("GET", "/browser/session", "", cookies, nil, 200)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_password_events DROP CONSTRAINT fixture_change_audit_failure"); err != nil {
		t.Fatal(err)
	}
	db, err := database.OpenPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := authpg.BindSessionSchema(ctx, db.GORM); err != nil {
		t.Fatal(err)
	}
	verified, err := authpg.NewUserRepository(db.GORM).GetByID(ctx, id)
	if err != nil || verified.PasswordHash != initialHash {
		t.Fatalf("audit rollback touched the active hash: %v", err)
	}
	var sid uuid.UUID
	if err := conn.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE user_id=$1 ORDER BY created_at,id LIMIT 1", id).Scan(&sid); err != nil {
		t.Fatal(err)
	}
	concurrentHash, err := hasher.Hash(previous)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$1 WHERE id=$2", concurrentHash, id); err != nil {
		t.Fatal(err)
	}
	stale := auth.WithRequestSession(ctx, auth.RequestSession{UserID: id, SessionID: sid, CredentialEpoch: 1})
	store := authpg.NewPasswordRecoveryRepository(authpg.NewSessionRepository(db.GORM))
	if err := store.ChangePassword(stale, verified, "stale-write"); !errors.Is(err, repository.ErrPasswordChangeConflict) {
		t.Fatalf("superseded password proof was accepted: %v", err)
	}
	response := change(previous, next, csrf, 204)
	if response.Body.Len() != 0 || !strings.Contains(response.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("password change minted a response credential or allowed caching")
	}
	for _, cookies := range [][]*http.Cookie{first, second} {
		call("GET", "/browser/session", "", cookies, nil, 401)
		call("GET", "/csrf?purpose=refresh", "", cookies, nil, 401)
	}
	var changed bool
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT credential_epoch=2 AND password_nfc FROM users WHERE id=$1)
		AND (SELECT count(*)=2 AND bool_and(revoked_at IS NOT NULL) FROM auth_sessions WHERE user_id=$1)
		AND (SELECT count(*)=1 FROM auth_password_events
			WHERE user_id=$1 AND kind='password_changed' AND session_id IS NOT NULL AND credential_epoch=2)`,
		id).Scan(&changed); err != nil || !changed {
		t.Fatalf("change did not atomically set password, audit and session fence: %v", err)
	}
	login(previous, 401, false)
	login("synthetic-rotation-é", 200, false)
}
