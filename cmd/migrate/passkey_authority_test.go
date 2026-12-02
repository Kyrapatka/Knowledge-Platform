package main

import (
	"crypto/sha256"
	"errors"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestPasskeyAuthorityExpandPreservesSessionsAndRetainsAudit(t *testing.T) {
	dir := migrationFixtureThrough(t, 31)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	checkVersion := func(want int) {
		t.Helper()
		var got int
		if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&got); err != nil || got != want {
			t.Fatalf("want schema version %d, got %d (%v)", want, got, err)
		}
	}
	checkVersion(31)
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	checkVersion(30)
	users := authpg.NewUserRepository(db)
	var accounts []uuid.UUID
	for _, name := range []string{"passkey-owner", "passkey-foreign"} {
		user, err := users.Create(ctx, repository.CreateUserParams{
			ID: uuid.New(), Nickname: name, NicknameNormalized: name, PasswordHash: "synthetic",
		})
		if err != nil {
			t.Fatal(err)
		}
		accounts = append(accounts, user.ID)
	}
	store := authpg.NewSessionRepository(db)
	sid := uuid.New()
	login, err := store.CreateManaged(ctx, repository.CreateManagedSessionParams{
		ID: sid, UserID: accounts[0], CredentialEpoch: 1, Digest: sha256.Sum256(sid[:]),
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	checkVersion(31)
	var same bool
	if err := conn.QueryRow(ctx, `SELECT user_id=$2 AND credential_epoch=1 AND expires_at=$3 AND absolute_expires_at=$4
		FROM auth_sessions WHERE id=$1`, sid, accounts[0], login.IdleExpiresAt, login.AbsoluteExpiresAt).Scan(&same); err != nil || !same {
		t.Fatalf("migration changed an existing managed session: %v", err)
	}
	_, err = conn.Exec(ctx, `WITH decision AS (SELECT clock_timestamp() AS now)
		INSERT INTO auth_passkey_challenges (digest,user_id,session_id,purpose,credential_epoch,authz_revision,state,issued_at,expires_at)
		SELECT decode(repeat('ab',32),'hex'),$1,$2,'elevate',1,0,'{"challenge":""}'::jsonb,now,now+INTERVAL '5 minutes' FROM decision`,
		accounts[1], sid)
	var foreignKey *pgconn.PgError
	if !errors.As(err, &foreignKey) || foreignKey.Code != "23503" || foreignKey.ConstraintName != "auth_passkey_challenge_session_owner_fk" {
		t.Fatalf("foreign account challenge was not rejected by the exact session binding: %v", err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_passkey_events(user_id,session_id,kind,authz_revision,occurred_at)
		VALUES($1,$2,'elevation_issued',0,clock_timestamp())`, accounts[0], sid); err != nil {
		t.Fatal(err)
	}
	_, err = conn.Exec(ctx, "DELETE FROM auth_passkey_events")
	requireRoleViolation(t, err, "42501", "passkey history is append-only")
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "WebAuthn authority state exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
	checkVersion(31)
}

func TestPasskeyLifecycleExpansionOnlyRollsBackWhenUnused(t *testing.T) {
	dir := migrationFixtureThrough(t, 32)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	account, err := authpg.NewUserRepository(db).Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: "approval-fixture", NicknameNormalized: "approval-fixture", PasswordHash: "synthetic",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := authpg.BootstrapIdentity(ctx, conn, account.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	sid := uuid.New()
	if _, err := authpg.NewSessionRepository(db).CreateManaged(ctx, repository.CreateManagedSessionParams{
		ID: sid, UserID: account.ID, CredentialEpoch: 1, Digest: sha256.Sum256(sid[:]),
	}); err != nil {
		t.Fatal(err)
	}
	if err := authpg.ApproveGodPasskeyEnrollment(ctx, conn, account.ID, sid, uuid.New()); err != nil {
		t.Fatal(err)
	}
	_, err = conn.Exec(ctx, "DELETE FROM auth_god_passkey_enrollment_grants")
	requireRoleViolation(t, err, "42501", "passkey history is append-only")
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "passkey lifecycle history exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
}

func TestPrivilegedPasskeyRecoveryExpansionOnlyRollsBackWhenUnused(t *testing.T) {
	dir := migrationFixtureThrough(t, 33)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	if err := authpg.VerifyPasskeyLifecycleSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, authpg.VerifyPasskeyLifecycleSchema(ctx, db), "requires the expanded passkey lifecycle schema")
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if err := authpg.VerifyPasskeyLifecycleSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	account, err := authpg.NewUserRepository(db).Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: "recovery-owner", NicknameNormalized: "recovery-owner", PasswordHash: "synthetic",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := authpg.BootstrapIdentity(ctx, conn, account.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_passkey_credentials(id,user_id,public_key_fingerprint,record)
		VALUES(decode('a1','hex'),$1,decode(repeat('b2',32),'hex'),'{}')`, account.ID); err != nil {
		t.Fatal(err)
	}
	if err := authpg.RecoverPrivilegedPasskeys(ctx, conn, account.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "privileged passkey recovery history exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
	var version int
	if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&version); err != nil || version != 33 {
		t.Fatalf("recovery rollback changed the schema version to %d: %v", version, err)
	}
}
