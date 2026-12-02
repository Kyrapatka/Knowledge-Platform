package app

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/config"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/protocol/webauthncbor"
	"github.com/google/uuid"
)

func TestHTTPSPasskeysUseCookieSessionCSRFAndReviewedGodEnrollment(t *testing.T) {
	const origin = "https://knowledge.test"
	const secret = "synthetic-http-passkey-e\u0301"
	const composedSecret = "synthetic-http-passkey-é"
	ctx, conn, app, _ := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = origin
		cfg.AuthLimits.Login = 30
		cfg.BrowserAuth = config.BrowserAuth{Mode: "cookie", PasskeysEnabled: true, PasswordChangeEnabled: true,
			RefreshKey: bytes.Repeat([]byte{1}, 32), CSRFKey: bytes.Repeat([]byte{2}, 32)}
	})
	call := func(method, path, csrf, from string, body []byte, cookies []*http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := appRequest(method, origin+"/api/v1/auth"+path, bytes.NewReader(body)).WithContext(ctx)
		if from != "" {
			req.Header.Set("Origin", from)
		}
		if len(body) != 0 {
			req.Header.Set("Content-Type", "application/json")
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		for _, cookie := range cookies {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		app.server.Handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s returned %d, expected %d (%s)", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	proof := func(purpose string, cookies []*http.Cookie) (string, []*http.Cookie) {
		t.Helper()
		w := call(http.MethodGet, "/csrf?purpose="+purpose, "", "", nil, cookies, http.StatusOK)
		var result struct {
			Token string `json:"csrf_token"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.Token == "" {
			t.Fatalf("no CSRF token: %v", err)
		}
		return result.Token, w.Result().Cookies()
	}
	register := func(nickname string) (uuid.UUID, []*http.Cookie) {
		t.Helper()
		csrf, pending := proof("register", nil)
		reply := call(http.MethodPost, "/browser/register", csrf, origin,
			passkeyJSON(t, map[string]string{"nickname": nickname, "password": secret}), pending, http.StatusCreated)
		var result struct{ User struct{ ID uuid.UUID } }
		if err := json.Unmarshal(reply.Body.Bytes(), &result); err != nil || result.User.ID == uuid.Nil {
			t.Fatalf("registration returned no account: %v", err)
		}
		return result.User.ID, reply.Result().Cookies()
	}
	call(http.MethodGet, "/passkeys", "", "", nil, nil, http.StatusUnauthorized)
	actor, cookies := register("webauthn-god")
	_, otherCookies := register("webauthn-other")
	if err := authpg.BootstrapIdentity(ctx, conn, actor, uuid.New()); err != nil {
		t.Fatal(err)
	}
	getStatus := func(cookies []*http.Cookie) (uuid.UUID, int, []string) {
		t.Helper()
		w := call(http.MethodGet, "/passkeys", "", "", nil, cookies, http.StatusOK)
		var result struct {
			SessionID    uuid.UUID             `json:"session_id"`
			RequiredKeys int                   `json:"required_keys"`
			Credentials  []struct{ ID string } `json:"credentials"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || result.SessionID == uuid.Nil || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
			t.Fatalf("missing private passkey status: %v", err)
		}
		if strings.Contains(w.Body.String(), "publicKey") || strings.Contains(w.Body.String(), "fingerprint") {
			t.Fatal("passkey status disclosed credential record fields")
		}
		ids := make([]string, 0, len(result.Credentials))
		for _, credential := range result.Credentials {
			ids = append(ids, credential.ID)
		}
		return result.SessionID, result.RequiredKeys, ids
	}
	sid, required, ids := getStatus(cookies)
	if required != 2 || len(ids) != 0 {
		t.Fatal("God account reported the wrong factor requirements")
	}
	csrf, _ := proof("write", cookies)
	otherCSRF, _ := proof("write", otherCookies)
	request := passkeyJSON(t, map[string]string{"password": composedSecret})
	const start = "/passkeys/enrollment/options"
	call(http.MethodPost, start, "", origin, request, cookies, http.StatusForbidden)
	call(http.MethodPost, start, csrf, "https://foreign.test", request, cookies, http.StatusForbidden)
	call(http.MethodPost, start, otherCSRF, origin, request, cookies, http.StatusForbidden)
	call(http.MethodPost, start, csrf, origin, []byte(`{"password":"fixture","user_id":"foreign"}`), cookies, http.StatusBadRequest)
	call(http.MethodPost, start, csrf, origin, request, cookies, http.StatusForbidden)
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, sid, uuid.New()); err != nil {
		t.Fatal(err)
	}
	options := call(http.MethodPost, start, csrf, origin, request, cookies, http.StatusOK)
	device, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	registration := appPasskeyResponse(t, device, origin, "knowledge.test", "webauthn.create", passkeyChallenge(t, options.Body.Bytes()), id, actor)
	const finish = "/passkeys/enrollment/verify"
	call(http.MethodPost, finish, otherCSRF, origin, registration, otherCookies, http.StatusForbidden)
	call(http.MethodPost, finish, csrf, origin, registration, cookies, http.StatusCreated)
	call(http.MethodPost, finish, csrf, origin, registration, cookies, http.StatusForbidden)
	_, _, ids = getStatus(cookies)
	keyID := base64.RawURLEncoding.EncodeToString(id[:])
	if len(ids) != 1 || ids[0] != keyID {
		t.Fatal("registered key did not appear on the owning account")
	}
	_, _, otherIDs := getStatus(otherCookies)
	if len(otherIDs) != 0 {
		t.Fatal("foreign account could list a private credential")
	}
	challenge := call(http.MethodPost, "/passkeys/elevation/options", csrf, origin, nil, cookies, http.StatusOK)
	assertion := appPasskeyResponse(t, device, origin, "knowledge.test", "webauthn.get", passkeyChallenge(t, challenge.Body.Bytes()), id, actor)
	call(http.MethodPost, "/passkeys/elevation/verify", csrf, origin, assertion, cookies, http.StatusOK)
	call(http.MethodDelete, "/passkeys/credentials/"+keyID, csrf, origin, nil, cookies, http.StatusForbidden)
	call(http.MethodPost, "/passkeys/approve-god-passkey", csrf, origin, request, cookies, http.StatusNotFound)

	const change = "/browser/password-change"
	changeBody := passkeyJSON(t, map[string]string{"current_password": composedSecret, "new_password": "synthetic-privileged-replacement"})
	denyChange := func() {
		t.Helper()
		reply := call(http.MethodPost, change, csrf, origin, changeBody, cookies, http.StatusForbidden)
		if !strings.Contains(reply.Body.String(), "password_change_requires_passkey") {
			t.Fatal("privileged password change did not request current WebAuthn proof")
		}
	}
	denyChange() // An elevation from one factor is insufficient for God.
	options = call(http.MethodPost, start, csrf, origin, request, cookies, http.StatusOK)
	secondDevice, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	secondID := uuid.New()
	registration = appPasskeyResponse(t, secondDevice, origin, "knowledge.test", "webauthn.create",
		passkeyChallenge(t, options.Body.Bytes()), secondID, actor)
	call(http.MethodPost, finish, csrf, origin, registration, cookies, http.StatusCreated)
	if _, err := conn.Exec(ctx, `INSERT INTO auth_passkey_elevations
		(session_id,user_id,credential_id,credential_epoch,authz_revision,issued_at,expires_at)
		SELECT $1,id,$2,credential_epoch,authz_revision,now()-INTERVAL '2 minutes',now()-INTERVAL '1 minute'
		FROM users WHERE id=$3`, sid, secondID[:], actor); err != nil {
		t.Fatal(err)
	}
	denyChange() // Both keys exist, but the elevation has expired.
	challenge = call(http.MethodPost, "/passkeys/elevation/options", csrf, origin, nil, cookies, http.StatusOK)
	assertion = appPasskeyResponse(t, secondDevice, origin, "knowledge.test", "webauthn.get",
		passkeyChallenge(t, challenge.Body.Bytes()), secondID, actor)
	call(http.MethodPost, "/passkeys/elevation/verify", csrf, origin, assertion, cookies, http.StatusOK)
	call(http.MethodPost, change, csrf, origin, changeBody, cookies, http.StatusNoContent)
	call(http.MethodGet, "/passkeys", "", "", nil, cookies, http.StatusUnauthorized)
	call(http.MethodGet, "/browser/session", "", "", nil, otherCookies, http.StatusOK)
	var revoked bool
	if err := conn.QueryRow(ctx, `SELECT
		EXISTS (SELECT FROM auth_password_events WHERE user_id=$1 AND session_id=$2 AND kind='password_changed' AND credential_epoch=2)
		AND NOT EXISTS (SELECT FROM auth_passkey_elevations WHERE user_id=$1)
		AND (SELECT count(*)=2 FROM auth_passkey_credentials WHERE user_id=$1 AND revoked_at IS NULL)`,
		actor, sid).Scan(&revoked); err != nil || !revoked {
		t.Fatalf("privileged password change did not audit the session and remove its proof: %v", err)
	}
}

func passkeyChallenge(t *testing.T, data []byte) string {
	t.Helper()
	var options struct{ PublicKey struct{ Challenge string } }
	if err := json.Unmarshal(data, &options); err != nil || options.PublicKey.Challenge == "" {
		t.Fatalf("no WebAuthn challenge in options: %v", err)
	}
	return options.PublicKey.Challenge
}

func passkeyJSON(t *testing.T, data any) []byte {
	t.Helper()
	result, err := json.Marshal(data)
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func appPasskeyResponse(t *testing.T, key *ecdsa.PrivateKey, origin, rp, ceremony, challenge string, id, actor uuid.UUID) []byte {
	t.Helper()
	encode := base64.RawURLEncoding.EncodeToString
	client := passkeyJSON(t, map[string]string{"type": ceremony, "origin": origin, "challenge": challenge})
	response := map[string]string{"clientDataJSON": encode(client)}
	rpHash := sha256.Sum256([]byte(rp))
	flags := protocol.FlagUserPresent | protocol.FlagUserVerified
	if ceremony == "webauthn.create" {
		flags |= protocol.FlagAttestedCredentialData
		data := binary.BigEndian.AppendUint32(append(rpHash[:], byte(flags)), 0)
		data = append(data, make([]byte, 16)...)
		data = binary.BigEndian.AppendUint16(data, uint16(len(id)))
		data = append(data, id[:]...)
		publicKey, err := webauthncbor.Marshal(map[int64]any{1: 2, 3: -7, -1: 1,
			-2: key.X.FillBytes(make([]byte, 32)), -3: key.Y.FillBytes(make([]byte, 32))})
		if err != nil {
			t.Fatal(err)
		}
		authData := append(data, publicKey...)
		attestation, err := webauthncbor.Marshal(map[string]any{"fmt": "none", "authData": authData, "attStmt": map[string]any{}})
		if err != nil {
			t.Fatal(err)
		}
		response["attestationObject"] = encode(attestation)
	} else {
		data := binary.BigEndian.AppendUint32(append(rpHash[:], byte(flags)), 1)
		clientHash := sha256.Sum256(client)
		digest := sha256.Sum256(append(bytes.Clone(data), clientHash[:]...))
		sig, err := ecdsa.SignASN1(rand.Reader, key, digest[:])
		if err != nil {
			t.Fatal(err)
		}
		response["authenticatorData"] = encode(data)
		response["signature"] = encode(sig)
		response["userHandle"] = encode(actor[:])
	}
	return passkeyJSON(t, map[string]any{"type": "public-key", "id": encode(id[:]), "rawId": encode(id[:]), "response": response})
}
