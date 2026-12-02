package passkey_test

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/protocol/webauthncbor"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
)

const fixtureOrigin = "https://knowledge.test"

const verifiedFlags = byte(protocol.FlagUserPresent | protocol.FlagUserVerified)

func TestVerifiedWebAuthnRegistrationAndAssertion(t *testing.T) {
	v, err := passkey.NewVerifier(fixtureOrigin)
	if err != nil {
		t.Fatal(err)
	}
	device, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	user := passkey.User{ID: uuid.New(), Name: "fixture-account"}
	credentialID := uuid.New()
	registration, pending, err := v.Begin(user, passkey.Enroll)
	if err != nil {
		t.Fatal(err)
	}
	challenge := fixtureChallenge(t, registration, pending)
	if !bytes.Contains(registration, []byte(`"userVerification":"required"`)) {
		t.Fatal("missing required user verification in enrollment options")
	}
	proof := fixtureRegistration(t, device, credentialID[:], challenge, fixtureOrigin, verifiedFlags)
	duplicate := bytes.Replace(proof, []byte(`"type":"public-key"`), []byte(`"TYPE":"public-key","type":"public-key"`), 1)
	if bytes.Equal(proof, duplicate) {
		t.Fatal("duplicate-field fixture did not produce a different body")
	}
	if _, err := passkey.ParseResponse(duplicate, passkey.Enroll); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("duplicate field accepted: %v", err)
	}
	for _, tc := range []struct {
		name   string
		suffix string
		want   error
	}{
		{"browser-supplied member", `,"browser_hint":{"text":"\ud83d\ude42"}`, nil},
		{"invalid Unicode in signed JSON", `,"browser_hint":"\ud800"`, passkey.ErrInvalidProof},
		{"noncanonical known field", `,"CrossOrigin":false`, passkey.ErrInvalidProof},
		{"null known boolean", `,"crossOrigin":null`, passkey.ErrInvalidProof},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var envelope map[string]json.RawMessage
			var fields map[string]string
			if err := json.Unmarshal(proof, &envelope); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(envelope["response"], &fields); err != nil {
				t.Fatal(err)
			}
			client, err := base64.RawURLEncoding.DecodeString(fields["clientDataJSON"])
			if err != nil {
				t.Fatal(err)
			}
			client = append(client[:len(client)-1], (tc.suffix + "}")...)
			fields["clientDataJSON"] = base64.RawURLEncoding.EncodeToString(client)
			envelope["response"] = fixtureJSON(t, fields)
			parsed, err := passkey.ParseResponse(fixtureJSON(t, envelope), passkey.Enroll)
			if !errors.Is(err, tc.want) {
				t.Fatalf("proof parse returned %v, want %v", err, tc.want)
			}
			if err == nil {
				if _, err := v.Verify(user, pending, parsed); err != nil {
					t.Fatalf("browser member changed proof verification: %v", err)
				}
			}
		})
	}
	parsed, err := passkey.ParseResponse(proof, passkey.Enroll)
	if err != nil {
		t.Fatal(err)
	}
	key, err := v.Verify(user, pending, parsed)
	if err != nil || !bytes.Equal(key.ID, credentialID[:]) || !key.Flags.UserVerified || len(key.Attestation.ClientDataJSON) != 0 {
		t.Fatalf("enrollment did not return a verified public credential: %v", err)
	}
	noUV := fixtureRegistration(t, device, credentialID[:], challenge, fixtureOrigin, byte(protocol.FlagUserPresent))
	parsed, err = passkey.ParseResponse(noUV, passkey.Enroll)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v.Verify(user, pending, parsed); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("enrollment accepted presence without verification: %v", err)
	}

	user.Credentials = []webauthn.Credential{*key}
	options, pending, err := v.Begin(user, passkey.Elevate)
	if err != nil {
		t.Fatal(err)
	}
	challenge = fixtureChallenge(t, options, pending)
	assertion := assertionFixture{origin: fixtureOrigin, rp: "knowledge.test", challenge: challenge,
		kind: "webauthn.get", handle: user.ID[:], flags: verifiedFlags, counter: 1}
	prove := func(input assertionFixture, matchedUser passkey.User) (*webauthn.Credential, error) {
		t.Helper()
		parsed, err := passkey.ParseResponse(fixtureAssertion(t, device, credentialID[:], input), passkey.Elevate)
		if err != nil {
			return nil, err
		}
		return v.Verify(matchedUser, pending, parsed)
	}
	verified, err := prove(assertion, user)
	if err != nil || verified.Authenticator.SignCount != 1 || verified.Authenticator.CloneWarning {
		t.Fatalf("valid signed assertion did not advance counter: %v", err)
	}
	withBrowserHint := assertion
	withBrowserHint.clientDataSuffix = `,"browser_hint":{"text":"\ud83d\ude42"}`
	if _, err := prove(withBrowserHint, user); err != nil {
		t.Fatalf("additional browser data changed the signed client bytes: %v", err)
	}
	otherID := uuid.New()
	for _, test := range []struct {
		name   string
		change func(*assertionFixture)
	}{
		{"other origin", func(a *assertionFixture) { a.origin = "https://other.test" }},
		{"cross origin", func(a *assertionFixture) { a.crossOrigin = true }},
		{"other RP", func(a *assertionFixture) { a.rp = "other.test" }},
		{"other challenge", func(a *assertionFixture) { a.challenge = base64.RawURLEncoding.EncodeToString(make([]byte, 32)) }},
		{"wrong ceremony", func(a *assertionFixture) { a.kind = "webauthn.create" }},
		{"wrong user handle", func(a *assertionFixture) { a.handle = otherID[:] }},
		{"missing user verification", func(a *assertionFixture) { a.flags = byte(protocol.FlagUserPresent) }},
		{"invalid signature", func(a *assertionFixture) { a.breakSignature = true }},
		{"foreign extension", func(a *assertionFixture) { a.extension = map[string]any{"appid": true} }},
	} {
		t.Run(test.name, func(t *testing.T) {
			input := assertion
			test.change(&input)
			if _, err := prove(input, user); !errors.Is(err, passkey.ErrInvalidProof) {
				t.Fatalf("invalid assertion accepted: %v", err)
			}
		})
	}
	otherUser := user
	otherUser.ID = otherID
	if _, err := prove(assertion, otherUser); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("pending challenge belongs to another account: %v", err)
	}
	assertion.counter = 0
	verifiedZero, err := prove(assertion, user)
	if err != nil || verifiedZero.Authenticator.CloneWarning {
		t.Fatalf("zero counter incorrectly reported as a rollback: %v", err)
	}
	user.Credentials = []webauthn.Credential{*verified}
	rollback, err := prove(assertion, user)
	if err != nil || !rollback.Authenticator.CloneWarning || rollback.Authenticator.SignCount != 1 {
		t.Fatalf("counter rollback was not flagged with the old count retained: %v", err)
	}
}

func fixtureChallenge(t *testing.T, options json.RawMessage, pending passkey.Pending) string {
	t.Helper()
	value := optionChallenge(t, options)
	if raw, err := base64.RawURLEncoding.DecodeString(value); err != nil || len(raw) != 32 || sha256.Sum256(raw) != pending.Digest || bytes.Contains(pending.State, []byte(value)) {
		t.Fatalf("unexpected challenge digest or raw challenge stored in pending state: %v", err)
	}
	return value
}

func optionChallenge(t *testing.T, options json.RawMessage) string {
	t.Helper()
	var payload struct {
		PublicKey struct{ Challenge string } `json:"publicKey"`
	}
	if err := json.Unmarshal(options, &payload); err != nil {
		t.Fatal(err)
	}
	return payload.PublicKey.Challenge
}

func fixtureRegistration(t *testing.T, key *ecdsa.PrivateKey, id []byte, challenge, origin string, flags byte) []byte {
	t.Helper()
	x, y := key.X.FillBytes(make([]byte, 32)), key.Y.FillBytes(make([]byte, 32))
	publicKey, err := webauthncbor.Marshal(map[int64]any{1: 2, 3: -7, -1: 1, -2: x, -3: y})
	if err != nil {
		t.Fatal(err)
	}
	data := authData("knowledge.test", flags|byte(protocol.FlagAttestedCredentialData), 0)
	data = append(data, make([]byte, 16)...)
	data = binary.BigEndian.AppendUint16(data, uint16(len(id)))
	data = append(data, id...)
	data = append(data, publicKey...)
	attestation, err := webauthncbor.Marshal(map[string]any{"fmt": "none", "authData": data, "attStmt": map[string]any{}})
	if err != nil {
		t.Fatal(err)
	}
	client := fixtureJSON(t, map[string]any{"type": "webauthn.create", "origin": origin, "challenge": challenge})
	return fixtureResponse(t, id, map[string]string{
		"clientDataJSON":    base64.RawURLEncoding.EncodeToString(client),
		"attestationObject": base64.RawURLEncoding.EncodeToString(attestation),
	}, nil)
}

type assertionFixture struct {
	origin, rp, challenge, kind string
	clientDataSuffix            string
	handle                      []byte
	flags                       byte
	counter                     uint32
	breakSignature              bool
	crossOrigin                 bool
	extension                   map[string]any
}

func fixtureAssertion(t *testing.T, key *ecdsa.PrivateKey, id []byte, input assertionFixture) []byte {
	t.Helper()
	client := fixtureJSON(t, map[string]any{"type": input.kind, "origin": input.origin,
		"challenge": input.challenge, "crossOrigin": input.crossOrigin})
	if input.clientDataSuffix != "" {
		client = append(client[:len(client)-1], (input.clientDataSuffix + "}")...)
	}
	data := authData(input.rp, input.flags, input.counter)
	clientDigest := sha256.Sum256(client)
	signed := sha256.Sum256(append(bytes.Clone(data), clientDigest[:]...))
	signature, err := ecdsa.SignASN1(rand.Reader, key, signed[:])
	if err != nil {
		t.Fatal(err)
	}
	if input.breakSignature {
		signature[len(signature)-1] ^= 1
	}
	return fixtureResponse(t, id, map[string]string{
		"clientDataJSON":    base64.RawURLEncoding.EncodeToString(client),
		"authenticatorData": base64.RawURLEncoding.EncodeToString(data),
		"signature":         base64.RawURLEncoding.EncodeToString(signature),
		"userHandle":        base64.RawURLEncoding.EncodeToString(input.handle),
	}, input.extension)
}

func authData(rp string, flags byte, count uint32) []byte {
	root := sha256.Sum256([]byte(rp))
	return binary.BigEndian.AppendUint32(append(root[:], flags), count)
}

func fixtureResponse(t *testing.T, id []byte, response map[string]string, extension map[string]any) []byte {
	t.Helper()
	encoded := base64.RawURLEncoding.EncodeToString(id)
	payload := map[string]any{"id": encoded, "rawId": encoded, "type": "public-key", "response": response}
	if extension != nil {
		payload["clientExtensionResults"] = extension
	}
	return fixtureJSON(t, payload)
}

func fixtureJSON(t *testing.T, value any) []byte {
	t.Helper()
	out, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return out
}
