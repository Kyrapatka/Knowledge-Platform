package app

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/config"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/google/uuid"
)

func TestCookieTransportEnforcesOriginCSRFAndCurrentSession(t *testing.T) {
	const origin = "https://knowledge.test"
	ctx, conn, app, cfg := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = origin
		cfg.AuthLimits.Register = 20
		cfg.BrowserAuth = config.BrowserAuth{Mode: "cookie",
			RefreshKey: bytes.Repeat([]byte{1}, 32), CSRFKey: bytes.Repeat([]byte{2}, 32)}
	})
	peer := "192.0.2.10:41000"
	send := func(method, path, csrf, body string, cookies []*http.Cookie, alter func(*http.Request)) *httptest.ResponseRecorder {
		req := appRequest(method, origin+"/api/v1"+path, strings.NewReader(body)).WithContext(ctx)
		req.RemoteAddr = peer
		req.Header.Set("Content-Type", "application/json")
		if method != http.MethodGet {
			req.Header.Set("Origin", origin)
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		for _, cookie := range cookies {
			req.AddCookie(cookie)
		}
		if alter != nil {
			alter(req)
		}
		w := httptest.NewRecorder()
		app.server.Handler.ServeHTTP(w, req)
		return w
	}
	requireStatus := func(w *httptest.ResponseRecorder, want int) {
		t.Helper()
		if w.Code != want {
			t.Fatalf("status %d, expected %d (%s)", w.Code, want, w.Body.String())
		}
	}
	findCookie := func(w *httptest.ResponseRecorder, name string) *http.Cookie {
		t.Helper()
		for _, value := range w.Result().Cookies() {
			if value.Name == name {
				if !value.Secure || !value.HttpOnly || value.SameSite != http.SameSiteLaxMode || value.Domain != "" || value.Path != "/" {
					t.Fatalf("unexpected attributes on cookie %s", name)
				}
				return value
			}
		}
		t.Fatalf("missing cookie %s", name)
		return nil
	}
	proof := func(purpose string, cookies ...*http.Cookie) (string, *httptest.ResponseRecorder) {
		t.Helper()
		w := send("GET", "/auth/csrf?purpose="+purpose, "", "", cookies, nil)
		requireStatus(w, 200)
		var data struct {
			Token string `json:"csrf_token"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &data); err != nil || data.Token == "" {
			t.Fatal("missing CSRF proof")
		}
		return data.Token, w
	}
	const signup = `{"nickname":"cookie-user","password":"fixture secure passphrase"}`
	requireStatus(send("POST", "/auth/register", "", signup, nil, nil), 404)
	requireStatus(send("GET", "/auth/csrf?purpose=register", "", "", nil, func(r *http.Request) {
		r.Host = "foreign.example"
		r.Header.Set("Origin", origin)
	}), 403)
	requireStatus(send("GET", "/auth/csrf?purpose=register", "", "", nil, func(r *http.Request) {
		r.TLS = nil
		r.Header.Set("X-Forwarded-Proto", "https")
		r.Header.Set("Origin", origin)
	}), 403)
	requireStatus(send("POST", "/auth/browser/register", "", signup, nil, nil), 403)
	for _, invalid := range []string{
		`{"nickname":"one","nickname":"two","password":"fixture secure passphrase"}`,
		`{"nickname":"one","password":"fixture secure passphrase\uD800"}`,
		`{"nickname":"one","password":"fixture secure passphrase","role":"admin"}`,
	} {
		challenge, pending := proof("register")
		requireStatus(send("POST", "/auth/browser/register", challenge, invalid,
			[]*http.Cookie{findCookie(pending, "__Host-kp_preauth")}, nil), 400)
	}
	csrf, preauth := proof("register")
	pending := []*http.Cookie{findCookie(preauth, "__Host-kp_preauth")}
	requireStatus(send("POST", "/auth/browser/register", csrf, signup, pending, func(r *http.Request) {
		r.Header.Del("Origin")
	}), 403)
	requireStatus(send("POST", "/auth/browser/register", csrf, signup, pending, func(r *http.Request) {
		r.Header.Set("Origin", "https://foreign.example")
	}), 403)
	requireStatus(send("POST", "/auth/browser/register", csrf, signup, pending, func(r *http.Request) {
		r.Header.Set("Sec-Fetch-Site", "cross-site")
	}), 403)
	// Start the registration persistence checks from a fresh synthetic client network.
	peer = "192.0.2.11:41000"
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_refresh_generations ADD CONSTRAINT fixture_registration_rejection CHECK (false) NOT VALID"); err != nil {
		t.Fatal(err)
	}
	failed := send("POST", "/auth/browser/register", csrf, signup, pending, nil)
	requireStatus(failed, 503)
	for _, cookie := range failed.Result().Cookies() {
		if (cookie.Name == "__Host-kp_access" || cookie.Name == "__Host-kp_refresh") && cookie.Value != "" {
			t.Fatal("failed registration issued a browser credential")
		}
	}
	var accounts, sessions int
	if err := conn.QueryRow(ctx, "SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM auth_sessions)").Scan(&accounts, &sessions); err != nil || accounts != 0 || sessions != 0 {
		t.Fatalf("failed registration persisted %d accounts and %d sessions: %v", accounts, sessions, err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_refresh_generations DROP CONSTRAINT fixture_registration_rejection"); err != nil {
		t.Fatal(err)
	}
	csrf, preauth = proof("register")
	pending = []*http.Cookie{findCookie(preauth, "__Host-kp_preauth")}
	browserLogin := send("POST", "/auth/browser/register", csrf, signup, pending, func(r *http.Request) {
		r.Header.Del("Origin")
		r.Header.Set("Referer", origin+"/signup")
	})
	requireStatus(browserLogin, 201)
	if strings.Contains(browserLogin.Body.String(), "access_token") || strings.Contains(browserLogin.Body.String(), "refresh_token") {
		t.Fatal("managed credentials were exposed in JSON")
	}
	requireStatus(send("POST", "/auth/browser/register", csrf, signup, pending, nil), 403)
	access := findCookie(browserLogin, "__Host-kp_access")
	refresh := findCookie(browserLogin, "__Host-kp_refresh")
	both := []*http.Cookie{access, refresh}
	requireStatus(send("GET", "/folders", "", "", both, nil), 200)
	requireStatus(send("GET", "/auth/browser/session", "", "", both, nil), 200)
	requireStatus(send("GET", "/auth/passkeys", "", "", both, nil), 404)
	requireStatus(send("GET", "/auth/capabilities", "", "", both, nil), 200)
	requireStatus(send("GET", "/auth/capabilities", "", "", []*http.Cookie{refresh}, nil), 401)
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{refresh}, nil), 401)
	requireStatus(send("GET", "/folders", "", "", both, func(r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+access.Value)
	}), 401)
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{access, access}, nil), 401)

	manager, err := token.NewJWTManager(cfg.JWTSecret, cfg.JWTIssuer, cfg.AccessTokenTTL)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := manager.ParseAccessToken(ctx, access.Value)
	if err != nil {
		t.Fatal(err)
	}
	legacySID := uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,refresh_token_hash,created_at,expires_at,last_used_at)
		VALUES($1,$2,'legacy-fixture',now(),now()+interval '1 hour',now())`, legacySID, claims.UserID); err != nil {
		t.Fatal(err)
	}
	legacy, err := manager.CreateAccessToken(ctx, claims.UserID, legacySID, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{{Name: access.Name, Value: legacy.Value}}, nil), 401)
	folderBody := `{"title":"cookie proof","template_key":"english_words"}`
	requireStatus(send("POST", "/folders", "", folderBody, both, nil), 403)
	writeProof, _ := proof("write", both...)
	requireStatus(send("POST", "/folders", writeProof, folderBody, both, func(r *http.Request) {
		r.Header.Set("Content-Type", "text/plain")
	}), 415)
	requireStatus(send("POST", "/folders", writeProof, folderBody, both, nil), 201)
	fixture, err := os.ReadFile("../../docs/import/examples/english_words.json")
	if err != nil {
		t.Fatal(err)
	}
	var upload bytes.Buffer
	writer := multipart.NewWriter(&upload)
	part, err := writer.CreateFormFile("file", "english.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(fixture); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	uploadHeader := func(r *http.Request) { r.Header.Set("Content-Type", writer.FormDataContentType()) }
	requireStatus(send("POST", "/folders/import/validate", "", upload.String(), both, uploadHeader), 403)
	requireStatus(send("POST", "/folders/import/validate", writeProof, upload.String(), both, uploadHeader), 200)
	secondProof, secondPreauth := proof("register")
	second := send("POST", "/auth/browser/register", secondProof,
		`{"nickname":"second-cookie","password":"another fixture passphrase"}`,
		[]*http.Cookie{findCookie(secondPreauth, "__Host-kp_preauth")}, nil)
	requireStatus(second, 201)
	secondAccess := findCookie(second, "__Host-kp_access")
	secondRefresh := findCookie(second, "__Host-kp_refresh")
	requireStatus(send("POST", "/folders", writeProof, folderBody, []*http.Cookie{secondAccess}, nil), 403)

	// Give the independent refresh lifecycle its own network budget. The two
	// concurrent refresh calls below still share the same peer and credential.
	peer = "192.0.2.12:41000"
	refreshOnly := []*http.Cookie{refresh}
	renewal, _ := proof("refresh", refreshOnly...)
	var before int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM auth_refresh_generations WHERE session_id=$1", claims.SessionID).Scan(&before); err != nil || before != 1 {
		t.Fatal("CSRF bootstrap rotated the refresh credential")
	}
	results := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { results <- send("POST", "/auth/browser/refresh", renewal, "{}", refreshOnly, nil) }()
	}
	var rotated *httptest.ResponseRecorder
	var conflict bool
	for range 2 {
		w := <-results
		switch w.Code {
		case 200:
			rotated = w
		case 409:
			conflict = strings.Contains(w.Body.String(), "refresh_conflict") && len(w.Result().Cookies()) == 0
		default:
			t.Fatalf("unexpected refresh status %d", w.Code)
		}
	}
	if rotated == nil || !conflict {
		t.Fatal("parallel refresh did not produce one winner and one safe conflict")
	}
	newRefresh := findCookie(rotated, "__Host-kp_refresh")
	requireStatus(send("POST", "/auth/browser/logout", renewal, "{}", []*http.Cookie{newRefresh}, nil), 403)
	if _, err := conn.Exec(ctx, `UPDATE auth_refresh_generations
		SET issued_at=clock_timestamp()-interval '12 seconds', spent_at=clock_timestamp()-interval '11 seconds'
		WHERE session_id=$1 AND generation=1`, claims.SessionID); err != nil {
		t.Fatal(err)
	}
	requireStatus(send("POST", "/auth/browser/refresh", renewal, "{}", refreshOnly, nil), 401)
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{access}, nil), 401)
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{secondAccess}, nil), 200)

	logout, _ := proof("logout", secondRefresh)
	loggedOut := send("POST", "/auth/browser/logout", logout, "{}", []*http.Cookie{secondRefresh}, nil)
	requireStatus(loggedOut, 204)
	if findCookie(loggedOut, "__Host-kp_access").MaxAge >= 0 || findCookie(loggedOut, "__Host-kp_refresh").MaxAge >= 0 {
		t.Fatal("logout did not expire both managed cookies")
	}
	requireStatus(send("GET", "/folders", "", "", []*http.Cookie{secondAccess}, nil), 401)
}
