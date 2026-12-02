package passkey_test

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
)

func TestPostgresPrivilegedPasskeyRecoveryFencesAccessAndBindsReenrollment(t *testing.T) {
	ctx, conn, db := elevationDB(t)
	actor := currentAccount(t, ctx, db, "recovery-owner")
	other := currentAccount(t, ctx, db, "recovery-other")
	if err := authpg.BootstrapIdentity(ctx, conn, actor, uuid.New()); err != nil {
		t.Fatal(err)
	}
	const secret = "synthetic-recovery-password"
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
	sessions := authpg.NewSessionRepository(db)
	first := createPasskeySession(t, ctx, db, actor)
	second := createPasskeySession(t, ctx, db, actor)
	foreign := createPasskeySession(t, ctx, db, other)
	before, _ := auth.RequestSessionFrom(first)
	secondPrincipal, _ := auth.RequestSessionFrom(second)
	foreignPrincipal, _ := auth.RequestSessionFrom(foreign)
	legacy := uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,refresh_token_hash,last_used_at,expires_at)
		VALUES($1,$2,'synthetic-legacy',now(),now()+INTERVAL '1 hour')`, legacy, actor); err != nil {
		t.Fatal(err)
	}
	oldDevice, oldID := seedVerifiedKey(t, ctx, conn, verifier, actor)
	seedVerifiedKey(t, ctx, conn, verifier, actor)
	oldAssertion := func(session context.Context, counter uint32) []byte {
		t.Helper()
		options, err := store.BeginElevation(session)
		if err != nil {
			t.Fatal(err)
		}
		return fixtureAssertion(t, oldDevice, oldID[:], assertionFixture{origin: fixtureOrigin, rp: "knowledge.test",
			challenge: optionChallenge(t, options), kind: "webauthn.get", handle: actor[:], flags: verifiedFlags, counter: counter})
	}
	if _, err := store.CompleteElevation(first, oldAssertion(first, 1)); err != nil {
		t.Fatal(err)
	}
	pending := oldAssertion(second, 2)
	capability := func(session context.Context, expected error) {
		t.Helper()
		err := db.WithContext(session).Transaction(func(tx *gorm.DB) error {
			return store.LockElevatedCapability(tx, auth.ManageRoles)
		})
		if !errors.Is(err, expected) {
			t.Fatalf("want capability result %v, got %v", expected, err)
		}
	}
	capability(first, nil)

	var schema string
	if err := conn.QueryRow(ctx, "SELECT current_schema()").Scan(&schema); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "GRANT USAGE ON SCHEMA "+pgx.Identifier{schema}.Sanitize()+" TO pg_monitor,pg_read_all_data"); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `GRANT EXECUTE ON FUNCTION identity_recover_privileged_passkeys(uuid,uuid),
		identity_approve_recovered_passkey(uuid,uuid,uuid,uuid) TO pg_monitor`); err != nil {
		t.Fatal(err)
	}
	asRole := func(role string, operation func() error) error {
		t.Helper()
		if _, err := conn.Exec(ctx, "SET ROLE "+pgx.Identifier{role}.Sanitize()); err != nil {
			t.Fatal(err)
		}
		result := operation()
		if _, err := conn.Exec(ctx, "RESET ROLE"); err != nil {
			t.Fatal(err)
		}
		return result
	}
	wantPG := func(err error, code string) {
		t.Helper()
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != code {
			t.Fatalf("want SQLSTATE %s, got %v", code, err)
		}
	}
	recovery := uuid.New()
	recoverAccount := func(target, request uuid.UUID) error {
		return authpg.RecoverPrivilegedPasskeys(ctx, conn, target, request)
	}
	wantPG(asRole("pg_read_all_data", func() error { return recoverAccount(actor, recovery) }), "42501")
	wantPG(asRole("pg_read_all_data", func() error {
		return authpg.ApproveRecoveredPasskey(ctx, conn, actor, before.SessionID, uuid.New(), recovery)
	}), "42501")
	wantPG(asRole("pg_monitor", func() error { return recoverAccount(other, recovery) }), "22023")
	wantPG(asRole("pg_monitor", func() error {
		_, err := conn.Exec(ctx, "UPDATE users SET credential_epoch=100 WHERE id=$1", actor)
		return err
	}), "42501")
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_privileged_passkey_recoveries ADD CONSTRAINT fixture_denies_audit CHECK (false)"); err != nil {
		t.Fatal(err)
	}
	wantPG(asRole("pg_monitor", func() error { return recoverAccount(actor, recovery) }), "23514")
	var same bool
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT credential_epoch=$2 AND authz_revision=$3 FROM users WHERE id=$1)
		AND (SELECT count(*)=3 FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL)
		AND (SELECT count(*)=2 FROM auth_passkey_credentials WHERE user_id=$1 AND revoked_at IS NULL)
		AND EXISTS(SELECT FROM auth_passkey_challenges WHERE user_id=$1)
		AND NOT EXISTS (SELECT FROM auth_privileged_passkey_recoveries)`,
		actor, before.CredentialEpoch, before.AuthzRevision).Scan(&same); err != nil || !same {
		t.Fatalf("audit failure left a partially committed recovery: %v", err)
	}
	capability(first, nil)
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_privileged_passkey_recoveries DROP CONSTRAINT fixture_denies_audit"); err != nil {
		t.Fatal(err)
	}
	// A current privileged transaction holds R11 ahead of R12. Recovery
	// cannot mutate session or authority state until that transaction ends.
	func() {
		writer := db.WithContext(first).Begin()
		if writer.Error != nil {
			t.Fatal(writer.Error)
		}
		defer writer.Rollback()
		if err := store.LockElevatedCapability(writer, auth.ManageRoles); err != nil {
			t.Fatal(err)
		}
		wantPG(asRole("pg_monitor", func() error { return recoverAccount(actor, recovery) }), "55P03")
	}()
	for range 2 {
		if err := asRole("pg_monitor", func() error { return recoverAccount(actor, recovery) }); err != nil {
			t.Fatal(err)
		}
	}
	wantPG(asRole("pg_monitor", func() error { return recoverAccount(other, recovery) }), "23505")
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT status='active' AND credential_epoch=$2 AND authz_revision=$3 AND password_hash=$4 FROM users WHERE id=$1)
		AND (SELECT count(*)=2 FROM user_roles WHERE user_id=$1 AND role IN ('god','admin'))
		AND (SELECT count(*)=3 AND bool_and(revoked_at IS NOT NULL) FROM auth_sessions WHERE user_id=$1)
		AND (SELECT count(*)=2 AND bool_and(revoked_at IS NOT NULL) FROM auth_passkey_credentials WHERE user_id=$1)
		AND NOT EXISTS(SELECT FROM auth_passkey_challenges WHERE user_id=$1)
		AND NOT EXISTS(SELECT FROM auth_passkey_elevations WHERE user_id=$1)
		AND (SELECT count(*)=1 AND bool_and(request_id=$5 AND credential_epoch=$2 AND authz_revision=$3
			AND operator_name=session_user) FROM auth_privileged_passkey_recoveries WHERE user_id=$1)`,
		actor, before.CredentialEpoch+1, before.AuthzRevision+1, encoded, recovery).Scan(&same); err != nil || !same {
		t.Fatalf("recovery did not fence sessions, factors and elevations in the same audited transaction: %v", err)
	}
	for _, sid := range []uuid.UUID{before.SessionID, secondPrincipal.SessionID, legacy} {
		if _, active, err := sessions.ReadSessionAuthority(ctx, actor, sid, false); err != nil || active {
			t.Fatalf("old session remains active: %v", err)
		}
	}
	if _, active, err := sessions.ReadSessionAuthority(ctx, other, foreignPrincipal.SessionID, true); err != nil || !active {
		t.Fatalf("recovery revoked another account's session: %v", err)
	}
	capability(first, auth.ErrSessionInactive)
	if _, err := store.CompleteElevation(second, pending); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("challenge survived recovery: %v", err)
	}
	_, err = conn.Exec(ctx, "DELETE FROM auth_privileged_passkey_recoveries")
	wantPG(err, "42501")

	newSession := func() (context.Context, uuid.UUID) {
		t.Helper()
		sid := uuid.New()
		_, err := sessions.CreateManaged(ctx, repository.CreateManagedSessionParams{
			ID: sid, UserID: actor, CredentialEpoch: before.CredentialEpoch + 1, Digest: sha256.Sum256(sid[:]),
		})
		if err != nil {
			t.Fatal(err)
		}
		return passkeySessionContext(t, ctx, db, actor, sid), sid
	}
	fresh, sid := newSession()
	different, differentSID := newSession()
	if _, err := store.BeginEnrollment(fresh, secret); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("password-only re-enrollment after recovery: %v", err)
	}
	approval := uuid.New()
	approve := func(sessionID, request, caseID uuid.UUID) error {
		return asRole("pg_monitor", func() error {
			return authpg.ApproveRecoveredPasskey(ctx, conn, actor, sessionID, request, caseID)
		})
	}
	for _, bad := range []uuid.UUID{before.SessionID, foreignPrincipal.SessionID} {
		wantPG(approve(bad, approval, recovery), "22023")
	}
	wantPG(approve(sid, approval, uuid.New()), "22023")
	if err := approve(sid, approval, recovery); err != nil {
		t.Fatal(err)
	}
	var expires time.Time
	if err := conn.QueryRow(ctx, "SELECT expires_at FROM auth_god_passkey_enrollment_grants WHERE request_id=$1", approval).Scan(&expires); err != nil {
		t.Fatal(err)
	}
	if err := approve(sid, approval, recovery); err != nil {
		t.Fatal(err)
	}
	wantPG(approve(differentSID, approval, recovery), "23505")
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, actor, sid, approval); err == nil {
		t.Fatal("initial enrollment accepted a recovery request as its own")
	}
	if err := conn.QueryRow(ctx, `SELECT expires_at=$2 AND expires_at=issued_at+INTERVAL '5 minutes'
		AND recovery_request_id=$3 AND recovery_approved_by=session_user
		FROM auth_god_passkey_enrollment_grants WHERE request_id=$1`, approval, expires, recovery).Scan(&same); err != nil || !same {
		t.Fatalf("approval replay changed the bound recovery or deadline: %v", err)
	}
	if _, err := store.BeginEnrollment(different, secret); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("unreviewed session could use the recovery approval: %v", err)
	}
	options, err := store.BeginEnrollment(fresh, secret)
	if err != nil {
		t.Fatal(err)
	}
	challenge := optionChallenge(t, options)
	// WebAuthn verification accepts the shape of the old key but its immutable
	// credential history prevents it from being registered again.
	if _, err := store.CompleteEnrollment(fresh, fixtureRegistration(t, oldDevice, oldID[:], challenge, fixtureOrigin, verifiedFlags)); !errors.Is(err, passkey.ErrCredentialConflict) {
		t.Fatalf("recovery accepted a previously revoked key: %v", err)
	}
	device, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	body := fixtureRegistration(t, device, id[:], challenge, fixtureOrigin, verifiedFlags)
	if _, err := store.CompleteEnrollment(fresh, body); err != nil {
		t.Fatal(err)
	}
	if err := conn.QueryRow(ctx, `SELECT count(*)=1 FROM auth_passkey_events e JOIN auth_god_passkey_enrollment_grants g
		ON g.request_id=e.operator_request_id WHERE e.kind='credential_enrolled' AND e.session_id=$1 AND g.recovery_request_id=$2`,
		sid, recovery).Scan(&same); err != nil || !same {
		t.Fatalf("credential did not record the exact recovery approval: %v", err)
	}
	fresh = passkeySessionContext(t, ctx, db, actor, sid)
	options, err = store.BeginElevation(fresh)
	if err != nil {
		t.Fatal(err)
	}
	proof := fixtureAssertion(t, device, id[:], assertionFixture{origin: fixtureOrigin, rp: "knowledge.test",
		challenge: optionChallenge(t, options), kind: "webauthn.get", handle: actor[:], flags: verifiedFlags, counter: 1})
	if _, err := store.CompleteElevation(fresh, proof); err != nil {
		t.Fatal(err)
	}
	capability(fresh, passkey.ErrElevationRequired)
}
