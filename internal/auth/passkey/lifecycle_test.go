package passkey_test

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/google/uuid"
)

func TestPostgresPasskeyLifecycleRequiresCurrentProofAndKeepsRequiredKeys(t *testing.T) {
	ctx, conn, db := elevationDB(t)
	actor := currentAccount(t, ctx, db, "passkey-owner")
	if err := authpg.BootstrapIdentity(ctx, conn, actor, uuid.New()); err != nil {
		t.Fatal(err)
	}
	const secret = "synthetic-lifecycle-password"
	hasher := password.NewArgon2id()
	encoded, err := hasher.Hash(secret)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$1 WHERE id=$2", encoded, actor); err != nil {
		t.Fatal(err)
	}
	verifier, err := passkey.NewVerifier(fixtureOrigin)
	if err != nil {
		t.Fatal(err)
	}
	store := authpg.NewPasskeyStore(db, verifier, hasher)
	first := createPasskeySession(t, ctx, db, actor)
	second := createPasskeySession(t, ctx, db, actor)
	firstAuthority, _ := auth.RequestSessionFrom(first)
	secondAuthority, _ := auth.RequestSessionFrom(second)
	reload := func() {
		first = passkeySessionContext(t, ctx, db, actor, firstAuthority.SessionID)
		second = passkeySessionContext(t, ctx, db, actor, secondAuthority.SessionID)
	}
	type factor struct {
		key *ecdsa.PrivateKey
		id  uuid.UUID
	}
	newFactor := func() factor {
		t.Helper()
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		return factor{key, uuid.New()}
	}
	optionsForEnroll := func(session context.Context, candidate factor) []byte {
		t.Helper()
		options, err := store.BeginEnrollment(session, secret)
		if err != nil {
			t.Fatal(err)
		}
		return fixtureRegistration(t, candidate.key, candidate.id[:], optionChallenge(t, options), fixtureOrigin, verifiedFlags)
	}
	finishEnroll := func(session context.Context, body []byte, id uuid.UUID) {
		t.Helper()
		got, err := store.CompleteEnrollment(session, body)
		if err != nil || !bytes.Equal(got, id[:]) {
			t.Fatalf("credential was not registered: %v", err)
		}
	}
	elevate := func(session context.Context, key factor, counter uint32) {
		t.Helper()
		options, err := store.BeginElevation(session)
		if err != nil {
			t.Fatal(err)
		}
		proof := fixtureAssertion(t, key.key, key.id[:], assertionFixture{
			origin: fixtureOrigin, rp: "knowledge.test", challenge: optionChallenge(t, options),
			kind: "webauthn.get", handle: actor[:], flags: verifiedFlags, counter: counter,
		})
		if _, err := store.CompleteElevation(session, proof); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := store.BeginEnrollment(first, secret); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("God enrolled without operator review: %v", err)
	}
	if _, err := conn.Exec(ctx, "SET ROLE pg_read_all_data"); err != nil {
		t.Fatal(err)
	}
	approvalID := uuid.New()
	err = authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, firstAuthority.SessionID, approvalID)
	if _, resetErr := conn.Exec(ctx, "RESET ROLE"); resetErr != nil {
		t.Fatal(resetErr)
	}
	if err == nil || !strings.Contains(err.Error(), "requires the operator schema owner") {
		t.Fatalf("read-only role was permitted to approve a passkey: %v", err)
	}
	for range 2 { // Exact replay must not produce a second approval or extend it.
		if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, firstAuthority.SessionID, approvalID); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := store.BeginEnrollment(second, secret); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("second session obtained the reviewed session's authority: %v", err)
	}
	if _, err := store.BeginEnrollment(first, "wrong-fixture"); !errors.Is(err, passkey.ErrPassword) {
		t.Fatalf("incorrect password granted a challenge: %v", err)
	}

	keyOne := newFactor()
	proof := optionsForEnroll(first, keyOne)
	if _, err := store.CompleteEnrollment(second, proof); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("wrong session finished enrollment: %v", err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events ADD CONSTRAINT fixture_deny_enrollment CHECK(kind<>'credential_enrolled')"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.CompleteEnrollment(first, proof); err == nil {
		t.Fatal("enrollment committed without its audit record")
	}
	var retained bool
	if err := conn.QueryRow(ctx, `SELECT NOT EXISTS(SELECT FROM auth_passkey_credentials)
		AND (SELECT count(*)=1 FROM auth_passkey_challenges)
		AND NOT EXISTS(SELECT FROM auth_passkey_events WHERE operator_request_id=$1)`, approvalID).Scan(&retained); err != nil || !retained {
		t.Fatalf("failed audit consumed the approval, challenge, or credential state: %v", err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events DROP CONSTRAINT fixture_deny_enrollment"); err != nil {
		t.Fatal(err)
	}
	finishEnroll(first, proof, keyOne.id)
	if _, err := store.CompleteEnrollment(first, proof); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("enrollment proof was replayed: %v", err)
	}
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, secondAuthority.SessionID, uuid.New()); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("operator first-factor procedure could skip existing factor: %v", err)
	}
	reload()
	if _, err := store.BeginEnrollment(first, secret); !errors.Is(err, passkey.ErrElevationRequired) {
		t.Fatalf("password alone enrolled a subsequent factor: %v", err)
	}

	elevate(first, keyOne, 1)
	elevate(second, keyOne, 2)
	keyTwo := newFactor()
	expiringProof := optionsForEnroll(first, keyTwo)
	if _, err := conn.Exec(ctx, `UPDATE auth_passkey_elevations SET issued_at=issued_at-INTERVAL '20 minutes',
		expires_at=expires_at-INTERVAL '20 minutes' WHERE session_id=$1`, firstAuthority.SessionID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.CompleteEnrollment(first, expiringProof); !errors.Is(err, passkey.ErrElevationRequired) {
		t.Fatalf("expired current factor approval still enrolled another factor: %v", err)
	}
	elevate(first, keyOne, 3)
	duplicate := factor{keyOne.key, uuid.New()}
	if _, err := store.CompleteEnrollment(first, optionsForEnroll(first, duplicate)); !errors.Is(err, passkey.ErrCredentialConflict) {
		t.Fatalf("same key material enrolled under a second identifier: %v", err)
	}
	finishEnroll(first, expiringProof, keyTwo.id)
	reload()
	if _, err := store.BeginEnrollment(second, secret); !errors.Is(err, passkey.ErrElevationRequired) {
		t.Fatalf("adding a credential kept another session's elevation: %v", err)
	}
	elevate(first, keyOne, 4)
	if err := store.RevokeCredential(first, keyTwo.id[:]); !errors.Is(err, passkey.ErrCredentialConflict) {
		t.Fatalf("removal could reduce the number of usable keys below policy: %v", err)
	}

	keyThree := newFactor()
	finishEnroll(first, optionsForEnroll(first, keyThree), keyThree.id)
	reload()
	if err := store.RevokeCredential(first, keyThree.id[:]); !errors.Is(err, passkey.ErrElevationRequired) {
		t.Fatalf("revocation used an old elevation: %v", err)
	}
	elevate(first, keyOne, 5)
	elevate(second, keyTwo, 1)
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events ADD CONSTRAINT fixture_deny_revocation CHECK(kind<>'credential_revoked')"); err != nil {
		t.Fatal(err)
	}
	if err := store.RevokeCredential(first, keyThree.id[:]); err == nil {
		t.Fatal("revocation committed without its audit record")
	}
	var unchanged bool
	if err := conn.QueryRow(ctx, `SELECT (SELECT revoked_at IS NULL FROM auth_passkey_credentials WHERE id=$1)
		AND (SELECT count(*)=2 FROM auth_passkey_elevations)`, keyThree.id[:]).Scan(&unchanged); err != nil || !unchanged {
		t.Fatalf("failed revocation audit left partially committed state: %v", err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events DROP CONSTRAINT fixture_deny_revocation"); err != nil {
		t.Fatal(err)
	}
	if err := store.RevokeCredential(first, keyThree.id[:]); err != nil {
		t.Fatal(err)
	}
	reload()
	if _, err := store.BeginEnrollment(second, secret); !errors.Is(err, passkey.ErrElevationRequired) {
		t.Fatalf("revocation left an elevation active in another session: %v", err)
	}
	var result bool
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT count(*)=2 FROM auth_passkey_credentials WHERE revoked_at IS NULL)
		AND (SELECT count(*)=1 FROM auth_passkey_events WHERE operator_request_id=$1 AND kind='credential_enrolled')
		AND (SELECT count(*)=1 FROM auth_passkey_events WHERE kind='credential_revoked')
		AND NOT EXISTS(SELECT FROM auth_passkey_elevations)`, approvalID).Scan(&result); err != nil || !result {
		t.Fatalf("wrong final factor state or audit: %v", err)
	}
}

func TestPostgresGodPasskeyApprovalExpiresForTheReviewedSession(t *testing.T) {
	ctx, conn, db := elevationDB(t)
	actor := currentAccount(t, ctx, db, "passkey-operator")
	if err := authpg.BootstrapIdentity(ctx, conn, actor, uuid.New()); err != nil {
		t.Fatal(err)
	}
	session := createPasskeySession(t, ctx, db, actor)
	authority, _ := auth.RequestSessionFrom(session)
	request := uuid.New()
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, authority.SessionID, request); err != nil {
		t.Fatal(err)
	}
	var issued, expires time.Time
	if err := conn.QueryRow(ctx, "SELECT issued_at,expires_at FROM auth_god_passkey_enrollment_grants WHERE request_id=$1", request).Scan(&issued, &expires); err != nil || expires.Sub(issued) != passkey.ChallengeTTL {
		t.Fatalf("unexpected approval lifetime: %v", err)
	}
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, authority.SessionID, request); err != nil {
		t.Fatal(err)
	}
	var replayed time.Time
	if err := conn.QueryRow(ctx, "SELECT expires_at FROM auth_god_passkey_enrollment_grants WHERE request_id=$1", request).Scan(&replayed); err != nil || !replayed.Equal(expires) {
		t.Fatalf("replay modified the approval deadline: %v", err)
	}
	const secret = "synthetic-expiry-password"
	hasher := password.NewArgon2id()
	encoded, err := hasher.Hash(secret)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$1 WHERE id=$2", encoded, actor); err != nil {
		t.Fatal(err)
	}
	other := createPasskeySession(t, ctx, db, actor)
	otherAuthority, _ := auth.RequestSessionFrom(other)
	if _, err := conn.Exec(ctx, `INSERT INTO auth_god_passkey_enrollment_grants
		(request_id,user_id,session_id,credential_epoch,authz_revision,issued_at,expires_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, uuid.New(), actor, otherAuthority.SessionID, otherAuthority.CredentialEpoch,
		otherAuthority.AuthzRevision, issued.Add(-6*time.Minute), issued.Add(-time.Minute)); err != nil {
		t.Fatal(err)
	}
	verifier, err := passkey.NewVerifier(fixtureOrigin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := authpg.NewPasskeyStore(db, verifier, hasher).BeginEnrollment(other, secret); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("an expired approval returned creation options: %v", err)
	}
}

type gatedEnrollmentHasher struct {
	password.Hasher
	compared chan struct{}
	resume   chan struct{}
}

func (h gatedEnrollmentHasher) Compare(secret, encoded string) (bool, error) {
	match, err := h.Hasher.Compare(secret, encoded)
	close(h.compared)
	<-h.resume
	return match, err
}

func TestPostgresPasskeyEnrollmentRechecksPasswordAfterKDF(t *testing.T) {
	ctx, conn, db := elevationDB(t)
	operator := currentAccount(t, ctx, db, "proof-operator")
	actor := currentAccount(t, ctx, db, "proof-admin")
	if err := authpg.BootstrapIdentity(ctx, conn, operator, uuid.New()); err != nil {
		t.Fatal(err)
	}
	changeAdmin(t, ctx, conn, operator, actor, true)
	const secret = "synthetic-compared-password"
	hasher := password.NewArgon2id()
	oldHash, err := hasher.Hash(secret)
	if err != nil {
		t.Fatal(err)
	}
	newHash, err := hasher.Hash("synthetic-new-password")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$1 WHERE id=$2", oldHash, actor); err != nil {
		t.Fatal(err)
	}
	session := createPasskeySession(t, ctx, db, actor)
	verifier, err := passkey.NewVerifier(fixtureOrigin)
	if err != nil {
		t.Fatal(err)
	}
	gate := gatedEnrollmentHasher{Hasher: hasher, compared: make(chan struct{}), resume: make(chan struct{}, 1)}
	defer close(gate.resume)
	result := make(chan error, 1)
	go func() {
		_, err := authpg.NewPasskeyStore(db, verifier, gate).BeginEnrollment(session, secret)
		result <- err
	}()
	select {
	case <-gate.compared:
	case err := <-result:
		t.Fatalf("enrollment finished before returning from password verification: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET password_hash=$1 WHERE id=$2", newHash, actor); err != nil {
		t.Fatal(err)
	}
	gate.resume <- struct{}{}
	select {
	case err := <-result:
		if !errors.Is(err, passkey.ErrPassword) {
			t.Fatalf("a verified but replaced password returned options: %v", err)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	var pending int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM auth_passkey_challenges").Scan(&pending); err != nil || pending != 0 {
		t.Fatalf("stale password wrote challenge state: %v", err)
	}
}
