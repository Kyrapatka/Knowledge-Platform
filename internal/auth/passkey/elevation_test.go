package passkey_test

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
)

func TestPostgresPasskeyElevationIsCurrentAndSingleUse(t *testing.T) {
	ctx, conn, db := elevationDB(t)
	owner := currentAccount(t, ctx, db, "passkey-operator")
	actor := currentAccount(t, ctx, db, "passkey-actor")
	if err := authpg.BootstrapIdentity(ctx, conn, owner, uuid.New()); err != nil {
		t.Fatal(err)
	}
	changeAdmin(t, ctx, conn, owner, actor, true)
	verifier, err := passkey.NewVerifier(fixtureOrigin)
	if err != nil {
		t.Fatal(err)
	}
	store := authpg.NewPasskeyStore(db, verifier, password.NewArgon2id())
	device, credentialID := seedVerifiedKey(t, ctx, conn, verifier, actor)
	var duplicate *pgconn.PgError
	if err := insertVerifiedKey(t, ctx, conn, verifier, actor, device, uuid.New()); !errors.As(err, &duplicate) ||
		duplicate.Code != "23505" || duplicate.ConstraintName != "auth_passkey_credentials_user_key_fingerprint" {
		t.Fatalf("the same key material could count as a second factor: %v", err)
	}
	first := createPasskeySession(t, ctx, db, actor)
	second := createPasskeySession(t, ctx, db, actor)
	foreign := createPasskeySession(t, ctx, db, owner)
	makeProof := func(session context.Context, counter uint32) []byte {
		t.Helper()
		options, err := store.BeginElevation(session)
		if err != nil {
			t.Fatal(err)
		}
		return fixtureAssertion(t, device, credentialID[:], assertionFixture{
			origin: fixtureOrigin, rp: "knowledge.test", challenge: optionChallenge(t, options),
			kind: "webauthn.get", handle: actor[:], flags: verifiedFlags, counter: counter,
		})
	}
	check := func(session context.Context, capability auth.Capability, want error) {
		t.Helper()
		err := db.WithContext(session).Transaction(func(tx *gorm.DB) error {
			return store.LockElevatedCapability(tx, capability)
		})
		if !errors.Is(err, want) {
			t.Fatalf("capability %s: want %v, got %v", capability, want, err)
		}
	}
	proof := makeProof(first, 1)
	expires := makeProof(second, 1)
	makeProof(first, 1)
	if _, err := store.BeginElevation(second); !errors.Is(err, passkey.ErrChallengeLimit) {
		t.Fatalf("fourth challenge across sessions was accepted: %v", err)
	}
	for _, other := range []context.Context{second, foreign} {
		if _, err := store.CompleteElevation(other, proof); !errors.Is(err, passkey.ErrInvalidProof) {
			t.Fatalf("pending proof was accepted outside its exact session: %v", err)
		}
	}

	// Fault at the last statement. The proof must remain usable and neither the
	// credential counter nor the elevation may be committed on that attempt.
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events ADD CONSTRAINT fixture_deny_audit CHECK(kind <> 'elevation_issued')"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.CompleteElevation(first, proof); err == nil {
		t.Fatal("elevation committed without an audit event")
	}
	var unchanged bool
	err = conn.QueryRow(ctx, `SELECT (SELECT count(*)=3 AND bool_and(expires_at=issued_at+INTERVAL '5 minutes'
		AND octet_length(digest)=32 AND state->>'challenge'='') FROM auth_passkey_challenges)
		AND (SELECT revision=0 FROM auth_passkey_credentials WHERE id=$1)
		AND NOT EXISTS(SELECT FROM auth_passkey_elevations) AND NOT EXISTS(SELECT FROM auth_passkey_events)`, credentialID[:]).Scan(&unchanged)
	if err != nil || !unchanged {
		t.Fatalf("failed audit left partially committed data: %v", err)
	}
	if _, err := conn.Exec(ctx, "ALTER TABLE auth_passkey_events DROP CONSTRAINT fixture_deny_audit"); err != nil {
		t.Fatal(err)
	}
	start, results := make(chan struct{}), make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			_, err := store.CompleteElevation(first, proof)
			results <- err
		}()
	}
	close(start)
	var winners int
	for range 2 {
		select {
		case err := <-results:
			if err == nil {
				winners++
			} else if !errors.Is(err, passkey.ErrInvalidProof) {
				t.Fatalf("completion race returned %v", err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	if winners != 1 {
		t.Fatalf("expected exactly one recorded completion, got %d", winners)
	}
	check(first, auth.ManageRoles, passkey.ErrElevationRequired)
	expired, err := passkey.ParseResponse(expires, passkey.Elevate)
	if err != nil {
		t.Fatal(err)
	}
	digest := expired.Digest()
	if _, err := conn.Exec(ctx, `UPDATE auth_passkey_challenges SET issued_at=issued_at-INTERVAL '6 minutes',
		expires_at=expires_at-INTERVAL '6 minutes' WHERE digest=$1`, digest[:]); err != nil {
		t.Fatal(err)
	}
	if _, err := store.CompleteElevation(second, expires); !errors.Is(err, passkey.ErrInvalidProof) {
		t.Fatalf("expired challenge was accepted: %v", err)
	}

	// The enrollment writer will invalidate previous elevations. The fixture
	// clears that receipt and seeds the second independently registered key.
	if _, err := conn.Exec(ctx, "DELETE FROM auth_passkey_elevations"); err != nil {
		t.Fatal(err)
	}
	seedVerifiedKey(t, ctx, conn, verifier, actor)
	if _, err := store.CompleteElevation(first, makeProof(first, 2)); err != nil {
		t.Fatal(err)
	}
	check(first, auth.ManageRoles, nil)
	check(first, auth.PublishArticle, passkey.ErrElevationRequired)
	check(second, auth.ManageRoles, passkey.ErrElevationRequired)
	var ttlCorrect bool
	var beforeRefresh time.Time
	if err := conn.QueryRow(ctx, "SELECT expires_at=issued_at+INTERVAL '15 minutes',expires_at FROM auth_passkey_elevations").Scan(&ttlCorrect, &beforeRefresh); err != nil || !ttlCorrect {
		t.Fatalf("invalid stored elevation lifetime: %v", err)
	}
	principalBeforeRefresh, _ := auth.RequestSessionFrom(first)
	rotated, err := authpg.NewSessionRepository(db).RotateManaged(ctx, sha256.Sum256(principalBeforeRefresh.SessionID[:]),
		sha256.Sum256([]byte("synthetic passkey fixture refresh")))
	if err != nil || rotated.ID != principalBeforeRefresh.SessionID {
		t.Fatalf("test refresh changed the session identity: %v", err)
	}
	var afterRefresh time.Time
	if err := conn.QueryRow(ctx, "SELECT expires_at FROM auth_passkey_elevations").Scan(&afterRefresh); err != nil || !beforeRefresh.Equal(afterRefresh) {
		t.Fatalf("ordinary refresh extended the elevation deadline: %v", err)
	}
	if _, err := conn.Exec(ctx, "UPDATE auth_passkey_elevations SET issued_at=issued_at-INTERVAL '20 minutes', expires_at=expires_at-INTERVAL '20 minutes'"); err != nil {
		t.Fatal(err)
	}
	check(first, auth.ManageRoles, passkey.ErrElevationRequired)
	if _, err := store.CompleteElevation(first, makeProof(first, 3)); err != nil {
		t.Fatal(err)
	}
	check(first, auth.ManageRoles, nil)
	waitingProof := makeProof(first, 4)
	revocation := beginAdminChange(t, ctx, conn, owner, actor, false)
	defer revocation.Rollback(context.Background())
	completion := make(chan error, 1)
	go func() {
		_, err := store.CompleteElevation(first, waitingProof)
		completion <- err
	}()
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	deadline := time.NewTimer(3 * time.Second)
	defer deadline.Stop()
	for blocked := false; !blocked; {
		select {
		case <-ticker.C:
			if err := revocation.QueryRow(ctx, `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
				AND $1=ANY(pg_blocking_pids(pid)))`, conn.PgConn().PID()).Scan(&blocked); err != nil {
				t.Fatal(err)
			}
		case err := <-completion:
			t.Fatalf("confirmation returned before the competing role change committed: %v", err)
		case <-deadline.C:
			t.Fatal("confirmation did not wait on the account authority lock")
		}
	}
	if err := revocation.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-completion:
		if !errors.Is(err, passkey.ErrInvalidProof) {
			t.Fatalf("pending challenge retained its authority after role loss: %v", err)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	check(first, auth.ManageRoles, passkey.ErrElevationRequired)
	if _, err := store.BeginElevation(first); !errors.Is(err, passkey.ErrUnavailable) {
		t.Fatalf("account retained elevation eligibility after committed role loss: %v", err)
	}
	changeAdmin(t, ctx, conn, owner, actor, true)
	firstAuthority, _ := auth.RequestSessionFrom(first)
	secondAuthority, _ := auth.RequestSessionFrom(second)
	first = passkeySessionContext(t, ctx, db, actor, firstAuthority.SessionID)
	second = passkeySessionContext(t, ctx, db, actor, secondAuthority.SessionID)
	check(first, auth.ManageRoles, passkey.ErrElevationRequired)
	if _, err := store.CompleteElevation(first, makeProof(first, 4)); err != nil {
		t.Fatal(err)
	}
	check(first, auth.ManageRoles, nil)
	if _, err := conn.Exec(ctx, "UPDATE auth_sessions SET revoked_at=clock_timestamp() WHERE id=$1", firstAuthority.SessionID); err != nil {
		t.Fatal(err)
	}
	check(first, auth.ManageRoles, auth.ErrSessionInactive)
	if _, err := store.CompleteElevation(second, makeProof(second, 5)); err != nil {
		t.Fatal(err)
	}
	check(second, auth.ManageRoles, nil)
	if _, err := store.CompleteElevation(second, makeProof(second, 1)); !errors.Is(err, passkey.ErrCounterReview) {
		t.Fatalf("a signed counter rollback did not enter review: %v", err)
	}
	check(second, auth.ManageRoles, passkey.ErrElevationRequired)
	var alert bool
	err = conn.QueryRow(ctx, `SELECT (SELECT counter_alert_at IS NOT NULL FROM auth_passkey_credentials WHERE id=$1)
		AND NOT EXISTS(SELECT FROM auth_passkey_elevations)
		AND (SELECT count(*)=1 FROM auth_passkey_events WHERE kind='counter_alert')`, credentialID[:]).Scan(&alert)
	if err != nil || !alert {
		t.Fatalf("expected one persisted review event and invalidated elevation: %v", err)
	}
}

func elevationDB(t *testing.T) (context.Context, *pgx.Conn, *gorm.DB) {
	t.Helper()
	dsn := os.Getenv("TRAINING_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TRAINING_TEST_DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("connect to isolated PostgreSQL")
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	name := "passkey_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	schema := pgx.Identifier{name}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE") })
	if _, err := conn.Exec(ctx, "SET search_path TO "+schema); err != nil {
		t.Fatal(err)
	}
	for _, pattern := range []string{"000001", "000002", "000029", "000030", "000031", "000032", "000033"} {
		files, err := filepath.Glob("../../../migrations/" + pattern + "_*.up.sql")
		if err != nil || len(files) != 1 {
			t.Fatalf("migration %s not available: %v", pattern, err)
		}
		data, err := os.ReadFile(files[0])
		if err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, string(data)); err != nil {
			t.Fatal(err)
		}
	}
	scoped := dsn + " search_path=" + name
	if parsed, err := url.Parse(dsn); err == nil && (parsed.Scheme == "postgres" || parsed.Scheme == "postgresql") {
		query := parsed.Query()
		query.Set("search_path", name)
		parsed.RawQuery = query.Encode()
		scoped = parsed.String()
	}
	postgres, err := database.OpenPostgres(scoped)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = postgres.Close() })
	if err := authpg.BindSessionSchema(ctx, postgres.GORM); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindRoleSchema(ctx, postgres.GORM); err != nil {
		t.Fatal(err)
	}
	return ctx, conn, postgres.GORM
}

func currentAccount(t *testing.T, ctx context.Context, db *gorm.DB, name string) uuid.UUID {
	t.Helper()
	user, err := authpg.NewUserRepository(db).Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: name, NicknameNormalized: name, PasswordHash: "synthetic",
	})
	if err != nil {
		t.Fatal(err)
	}
	return user.ID
}

func createPasskeySession(t *testing.T, ctx context.Context, db *gorm.DB, actor uuid.UUID) context.Context {
	t.Helper()
	store := authpg.NewSessionRepository(db)
	sid := uuid.New()
	_, err := store.CreateManaged(ctx, repository.CreateManagedSessionParams{
		ID: sid, UserID: actor, CredentialEpoch: 1, Digest: sha256.Sum256(sid[:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	return passkeySessionContext(t, ctx, db, actor, sid)
}

func passkeySessionContext(t *testing.T, ctx context.Context, db *gorm.DB, actor, sid uuid.UUID) context.Context {
	t.Helper()
	store := authpg.NewSessionRepository(db)
	principal, active, err := store.ReadSessionAuthority(ctx, actor, sid, true)
	if err != nil || !active {
		t.Fatalf("managed test session unavailable: %v", err)
	}
	return auth.WithRequestSession(ctx, principal)
}

func seedVerifiedKey(t *testing.T, ctx context.Context, conn *pgx.Conn, v *passkey.Verifier, actor uuid.UUID) (*ecdsa.PrivateKey, uuid.UUID) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := insertVerifiedKey(t, ctx, conn, v, actor, key, id); err != nil {
		t.Fatal(err)
	}
	return key, id
}

func insertVerifiedKey(t *testing.T, ctx context.Context, conn *pgx.Conn, v *passkey.Verifier, actor uuid.UUID, key *ecdsa.PrivateKey, id uuid.UUID) error {
	t.Helper()
	user := passkey.User{ID: actor, Name: "passkey-fixture"}
	options, pending, err := v.Begin(user, passkey.Enroll)
	if err != nil {
		t.Fatal(err)
	}
	raw := fixtureRegistration(t, key, id[:], optionChallenge(t, options), fixtureOrigin, verifiedFlags)
	response, err := passkey.ParseResponse(raw, passkey.Enroll)
	if err != nil {
		t.Fatal(err)
	}
	credential, err := v.Verify(user, pending, response)
	if err != nil {
		t.Fatal(err)
	}
	fingerprint, err := passkey.PublicKeyFingerprint(credential.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	_, err = conn.Exec(ctx, `INSERT INTO auth_passkey_credentials (id,user_id,public_key_fingerprint,record)
		VALUES($1,$2,$3,$4)`, id[:], actor, fingerprint[:], fixtureJSON(t, credential))
	return err
}

func changeAdmin(t *testing.T, ctx context.Context, conn *pgx.Conn, actor, target uuid.UUID, grant bool) {
	t.Helper()
	tx := beginAdminChange(t, ctx, conn, actor, target, grant)
	defer tx.Rollback(context.Background())
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

func beginAdminChange(t *testing.T, ctx context.Context, conn *pgx.Conn, actor, target uuid.UUID, grant bool) pgx.Tx {
	t.Helper()
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(context.Background()) })
	if _, err := tx.Exec(ctx, "SELECT generation FROM role_admin_guard WHERE singleton FOR UPDATE"); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('kp.role_request_id',$1,true), set_config('kp.role_actor_id',$2,true),
		set_config('kp.role_reason','role_change',true)`, uuid.NewString(), actor.String()); err != nil {
		t.Fatal(err)
	}
	if grant {
		_, err = tx.Exec(ctx, "INSERT INTO user_roles(user_id,role,granted_by) VALUES($1,'admin',$2)", target, actor)
	} else {
		_, err = tx.Exec(ctx, "DELETE FROM user_roles WHERE user_id=$1 AND role='admin'", target)
	}
	if err != nil {
		t.Fatal(err)
	}
	return tx
}
