package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/config"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/argon2"
)

func identityFixture(t *testing.T) (context.Context, *pgx.Conn, *App, config.Config) {
	t.Helper()
	return identityFixtureWithConfig(t, nil)
}

func TestLoginUpgradesTheVerifiedLegacyHash(t *testing.T) {
	ctx, conn, app, cfg := identityFixture(t)
	const oldPassword = "re\u0301tro-auth"
	const account = `{"nickname":"legacy-rehash","password":"` + oldPassword + `"}`
	var registration struct {
		User struct{ ID uuid.UUID } `json:"user"`
	}
	identityPOST(t, ctx, app, "/auth/register", "", `{"nickname":"legacy-rehash","password":"synthetic-legacy-fixture"}`, 201, &registration)
	actor := registration.User.ID
	salt := []byte("synthetic-salt-1")
	legacy := "$argon2id$v=19$m=65536,t=3,p=4$" + base64.RawStdEncoding.EncodeToString(salt) + "$" +
		base64.RawStdEncoding.EncodeToString(argon2.IDKey([]byte(oldPassword), salt, 3, 65536, 4, 32))
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$2,password_nfc=false WHERE id=$1", actor, legacy); err != nil {
		t.Fatal(err)
	}
	snapshot := func() (string, int64) {
		t.Helper()
		var encoded string
		var epoch int64
		var nfc bool
		if err := conn.QueryRow(ctx, "SELECT password_hash,credential_epoch,password_nfc FROM users WHERE id=$1", actor).Scan(&encoded, &epoch, &nfc); err != nil {
			t.Fatal(err)
		}
		if nfc {
			t.Fatal("legacy rehash changed the password convention")
		}
		return encoded, epoch
	}
	identityPOST(t, ctx, app, "/auth/login", "", `{"nickname":"legacy-rehash","password":"wrong-fixture"}`, 401, nil)
	if encoded, epoch := snapshot(); encoded != legacy || epoch != 1 {
		t.Fatal("failed authentication updated the legacy credential")
	}
	identityPOST(t, ctx, app, "/auth/login", "", account, 200, nil)
	identityPOST(t, ctx, app, "/auth/login", "", `{"nickname":"legacy-rehash","password":"rétro-auth"}`, 401, nil)
	upgraded, epoch := snapshot()
	if !strings.HasPrefix(upgraded, "$argon2id$v=19$m=65536,t=3,p=1$") || epoch != 1 {
		t.Fatal("verified login did not migrate the hash without changing the epoch")
	}
	identityPOST(t, ctx, app, "/auth/login", "", account, 200, nil)
	if encoded, _ := snapshot(); encoded != upgraded {
		t.Fatal("p=1 login replaced an already current password")
	}
	db, err := database.OpenPostgres(cfg.DatabaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := authpg.BindSessionSchema(ctx, db.GORM); err != nil {
		t.Fatal(err)
	}
	writer := authpg.NewUserRepository(db.GORM)
	if updated, err := writer.ReplaceVerifiedPasswordHash(ctx, actor, 1, legacy, "synthetic-loser"); err != nil || updated {
		t.Fatalf("stale verified hash won compare-and-set: %v", err)
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET credential_epoch=2 WHERE id=$1", actor); err != nil {
		t.Fatal(err)
	}
	if updated, err := writer.ReplaceVerifiedPasswordHash(ctx, actor, 1, upgraded, "synthetic-loser"); err != nil || updated {
		t.Fatalf("stale credential epoch won compare-and-set: %v", err)
	}
	if encoded, epoch := snapshot(); encoded != upgraded || epoch != 2 {
		t.Fatal("refused compare-and-set modified the new credential epoch")
	}
}

func TestIdentityRegistrationUsesNFCAndTheLocalPasswordPolicy(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	body := func(nickname, password string) string {
		t.Helper()
		value, err := json.Marshal(map[string]string{"nickname": nickname, "password": password})
		if err != nil {
			t.Fatal(err)
		}
		return string(value)
	}
	const nickname = "unicode-policy"
	for _, tc := range []struct{ body, code string }{
		{body(nickname, strings.Repeat("e\u0301", 14)), "invalid_password"},
		{body(nickname, strings.Repeat("A", 15)), "password_blocklisted"},
		{`{"nickname":"unicode-policy","password":"\ud800 synthetic password"}`, "invalid_request"},
	} {
		var response struct{ Error string }
		identityPOST(t, ctx, app, "/auth/register", "", tc.body, http.StatusBadRequest, &response)
		if response.Error != tc.code {
			t.Fatalf("want registration rejection %s, got %s", tc.code, response.Error)
		}
	}
	original := strings.Repeat("e\u0301🌊", 64)
	composed := strings.Repeat("é🌊", 64)
	var registered struct{ User struct{ ID uuid.UUID } }
	identityPOST(t, ctx, app, "/auth/register", "", body(nickname, original), http.StatusCreated, &registered)
	if registered.User.ID == uuid.Nil {
		t.Fatal("registration did not return an account")
	}
	var nfc bool
	if err := conn.QueryRow(ctx, "SELECT password_nfc FROM users WHERE id=$1", registered.User.ID).Scan(&nfc); err != nil || !nfc {
		t.Fatalf("new account has no normalized-password marker: %v", err)
	}
	var loggedIn struct{ User struct{ ID uuid.UUID } }
	identityPOST(t, ctx, app, "/auth/login", "", body(nickname, composed), http.StatusOK, &loggedIn)
	if loggedIn.User.ID != registered.User.ID {
		t.Fatal("normalized credential did not open the same account")
	}
	identityPOST(t, ctx, app, "/auth/login", "", body(nickname, strings.Replace(composed, "é", "É", 1)), http.StatusUnauthorized, nil)
}

func TestRegistrationRollsBackWhenItsFirstSessionCannotBeSaved(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	const account = `{"nickname":"atomic-register","password":"synthetic-registration-fixture"}`
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_sessions ADD CONSTRAINT fixture_registration_rejection CHECK (false) NOT VALID"); err != nil {
		t.Fatal(err)
	}
	failed := identityRequest(ctx, app, http.MethodPost, "/auth/register", "", account)
	if failed.Code != http.StatusServiceUnavailable {
		t.Fatalf("session write rejection returned HTTP %d: %s", failed.Code, failed.Body.String())
	}
	var accounts int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM users WHERE nickname_normalized='atomic-register'").Scan(&accounts); err != nil || accounts != 0 {
		t.Fatalf("failed registration persisted %d accounts: %v", accounts, err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_sessions DROP CONSTRAINT fixture_registration_rejection"); err != nil {
		t.Fatal(err)
	}
	var credentials struct {
		Access string `json:"access_token"`
		User   struct{ ID uuid.UUID }
	}
	identityPOST(t, ctx, app, "/auth/register", "", account, http.StatusCreated, &credentials)
	if credentials.Access == "" || credentials.User.ID == uuid.Nil {
		t.Fatal("retry did not return credentials for the committed account")
	}
	var sessions int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM auth_sessions WHERE user_id=$1", credentials.User.ID).Scan(&sessions); err != nil || sessions != 1 {
		t.Fatalf("retry persisted %d sessions: %v", sessions, err)
	}
	if got := identityRequest(ctx, app, http.MethodGet, "/folders", credentials.Access, ""); got.Code != http.StatusOK {
		t.Fatalf("the committed access credential returned HTTP %d", got.Code)
	}
}

func identityFixtureWithConfig(t *testing.T, setup func(*config.Config)) (context.Context, *pgx.Conn, *App, config.Config) {
	t.Helper()
	dsn := os.Getenv("TRAINING_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TRAINING_TEST_DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("connect to dedicated PostgreSQL test database")
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	schema := "identity_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := conn.Exec(cleanup, "DROP SCHEMA "+quoted+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	if _, err := conn.Exec(ctx, "SET search_path TO "+quoted); err != nil {
		t.Fatal(err)
	}
	files, err := filepath.Glob("../../migrations/*.up.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("baseline migration files unavailable: %v", err)
	}
	for _, file := range files {
		source, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, string(source)); err != nil {
			t.Fatalf("apply %s: %v", file, err)
		}
	}
	scopedDSN := dsn + " search_path=" + schema
	if parsed, err := url.Parse(dsn); err == nil && (parsed.Scheme == "postgres" || parsed.Scheme == "postgresql") {
		query := parsed.Query()
		query.Set("search_path", schema)
		parsed.RawQuery = query.Encode()
		scopedDSN = parsed.String()
	}
	cfg := config.Config{DatabaseURL: scopedDSN, JWTSecret: "test-secret-with-at-least-32-characters",
		JWTIssuer: "identity-test", AccessTokenTTL: 15 * time.Minute, RefreshTokenTTL: time.Hour}
	if setup != nil {
		setup(&cfg)
	}
	a, err := New(cfg, testLogger())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = a.Close() })
	return ctx, conn, a, cfg
}

func identityRequest(ctx context.Context, a *App, method, path, bearer, body string) *httptest.ResponseRecorder {
	r := appRequest(method, "/api/v1"+path, strings.NewReader(body)).WithContext(ctx)
	r.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		r.Header.Set("Authorization", "Bearer "+bearer)
	}
	w := httptest.NewRecorder()
	a.server.Handler.ServeHTTP(w, r)
	return w
}

func TestProtectedRoutesFollowDatabaseSession(t *testing.T) {
	ctx, conn, a, cfg := identityFixture(t)
	request := func(method, path, bearer, body string, want int) []byte {
		t.Helper()
		w := identityRequest(ctx, a, method, path, bearer, body)
		if w.Code != want {
			t.Fatalf("%s %s returned %d, want %d", method, path, w.Code, want)
		}
		if bearer != "" && w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("%s %s did not protect the response from caching", method, path)
		}
		return w.Body.Bytes()
	}
	type credentials struct {
		Access  string                 `json:"access_token"`
		Refresh string                 `json:"refresh_token"`
		User    struct{ ID uuid.UUID } `json:"user"`
	}
	decode := func(raw []byte) credentials {
		t.Helper()
		var value credentials
		if err := json.Unmarshal(raw, &value); err != nil || value.Access == "" || value.Refresh == "" || value.User.ID == uuid.Nil {
			t.Fatalf("auth did not return a user and credentials: %v", err)
		}
		return value
	}
	const account = `{"nickname":"session-user","password":"synthetic-test-passphrase"}`
	first := decode(request("POST", "/auth/register", "", account, 201))
	request("POST", "/auth/login", "", `{"Nickname":"session-user","password":"synthetic-test-passphrase"}`, 400)
	request("POST", "/auth/login", "", account+`{}`, 400)
	wrong := request("POST", "/auth/login", "", `{"nickname":"session-user","password":"wrong-fixture"}`, 401)
	unknown := request("POST", "/auth/login", "", `{"nickname":"absent-user","password":"wrong-fixture"}`, 401)
	if string(wrong) != string(unknown) || string(wrong) != `{"error":"invalid_credentials"}` {
		t.Fatal("login error exposed whether the account exists")
	}
	second := decode(request("POST", "/auth/login", "", account, 200))
	request("GET", "/folders", first.Access, "", 200)
	request("GET", "/library", second.Access, "", 200)
	manager, err := token.NewJWTManager(cfg.JWTSecret, cfg.JWTIssuer, cfg.AccessTokenTTL)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := manager.ParseAccessToken(ctx, second.Access)
	if err != nil || claims.UserID != second.User.ID || claims.SessionID == uuid.Nil {
		t.Fatalf("login access was not bound to the live session: %v", err)
	}
	refresh, err := json.Marshal(map[string]string{"refresh_token": second.Refresh})
	if err != nil {
		t.Fatal(err)
	}
	request("POST", "/auth/refresh", "", string(refresh[:len(refresh)-1])+`,"role":"member"}`, 400)
	refreshed := decode(request("POST", "/auth/refresh", "", string(refresh), 200))
	nextClaims, err := manager.ParseAccessToken(ctx, refreshed.Access)
	if err != nil || nextClaims != claims {
		t.Fatalf("refresh changed the account or session: %v", err)
	}
	unmatched, err := manager.CreateAccessToken(ctx, uuid.New(), claims.SessionID, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	request("GET", "/folders", unmatched.Value, "", 401)
	logout, err := json.Marshal(map[string]string{"refresh_token": first.Refresh})
	if err != nil {
		t.Fatal(err)
	}
	request("POST", "/auth/logout", "", string(logout)+` {}`, 400)
	request("GET", "/folders", first.Access, "", 200)
	request("POST", "/auth/logout", "", string(logout), 204)
	request("GET", "/folders", first.Access, "", 401)
	request("GET", "/library", first.Access, "", 401)
	request("POST", "/auth/logout-all", first.Access, "", 401)
	request("GET", "/library", second.Access, "", 200)
	if _, err := conn.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=$1", second.User.ID); err != nil {
		t.Fatal(err)
	}
	request("GET", "/folders", second.Access, "", 401)
	if _, err := conn.Exec(ctx, "UPDATE users SET status='active' WHERE id=$1", second.User.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `UPDATE auth_sessions SET created_at=clock_timestamp()-interval '2 hours',
		expires_at=clock_timestamp()-interval '1 hour' WHERE id=$1`, claims.SessionID); err != nil {
		t.Fatal(err)
	}
	request("GET", "/folders", second.Access, "", 401)
	request("GET", "/library", refreshed.Access, "", 401)
	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	request("GET", "/folders", refreshed.Access, "", 503)
}
