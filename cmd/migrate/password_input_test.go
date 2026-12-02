package main

import (
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/google/uuid"
)

func TestPasswordInputExpansionPreservesLegacyAndGuardsNormalizedState(t *testing.T) {
	dir := migrationFixtureThrough(t, 34)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindPasswordInputSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	users := authpg.NewUserRepository(db)
	if users.SupportsNormalizedPasswords() {
		t.Fatal("schema 33 advertised normalized password writes")
	}
	legacy, err := users.Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: "legacy-password", NicknameNormalized: "legacy-password", PasswordHash: "fixed-historical-hash",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindPasswordInputSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	loaded, err := users.GetByID(ctx, legacy.ID)
	if err != nil || loaded.PasswordNFC || loaded.PasswordHash != legacy.PasswordHash || loaded.CredentialEpoch != legacy.CredentialEpoch {
		t.Fatalf("schema upgrade changed the legacy credential or its epoch: %v", err)
	}
	fresh, err := users.Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: "nfc-password", NicknameNormalized: "nfc-password", PasswordHash: "map-to-nfc", PasswordNFC: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	loaded, err = users.GetByNickname(ctx, fresh.Nickname)
	if err != nil || !loaded.PasswordNFC || loaded.PasswordHash != fresh.PasswordHash {
		t.Fatalf("normalized credential marker did not persist: %v", err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "normalized password state exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
	var version int
	if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&version); err != nil || version != 34 {
		t.Fatalf("refused rollback changed the version to %d: %v", version, err)
	}
}

func TestPasswordRecoveryExpansionProtectsAuditAndRefusesLossyRollback(t *testing.T) {
	dir := migrationFixtureThrough(t, 35)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	if err := authpg.BindPasswordInputSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err := authpg.VerifyPasswordRecoverySchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, authpg.VerifyPasswordRecoverySchema(ctx, db), "password recovery requires the expanded password recovery schema")
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_password_events(user_id,kind,credential_epoch,occurred_at)
		VALUES($1,'password_reset',2,clock_timestamp())`, uuid.New()); err != nil {
		t.Fatal(err)
	}
	_, err := conn.Exec(ctx, "DELETE FROM auth_password_events")
	requireRoleViolation(t, err, "42501", "password history is append-only")
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "password recovery state exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
}

func TestPasswordChangeExpansionPreservesAuditOnRollback(t *testing.T) {
	dir := migrationFixtureThrough(t, 36)
	ctx, conn, db := managedAuthorityThrough(t, dir)
	recovered := uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO auth_password_events(user_id,kind,credential_epoch,occurred_at)
		VALUES($1,'password_reset',2,clock_timestamp())`, recovered); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindPasswordInputSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err := authpg.VerifyPasswordChangeSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, authpg.VerifyPasswordChangeSchema(ctx, db), "password change requires the expanded password change schema")
	if err := authpg.VerifyPasswordRecoverySchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	var oldAuditRetained bool
	if err := conn.QueryRow(ctx, `SELECT EXISTS (SELECT FROM auth_password_events WHERE user_id=$1
		AND kind='password_reset' AND session_id IS NULL AND credential_epoch=2)`, recovered).Scan(&oldAuditRetained); err != nil || !oldAuditRetained {
		t.Fatalf("compatible rollback discarded an earlier recovery record: %v", err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_password_events(user_id,kind,credential_epoch,occurred_at)
		VALUES($1,'password_changed',2,clock_timestamp())`, uuid.New()); err == nil {
		t.Fatal("password change audit without a session was accepted")
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_password_events(user_id,session_id,kind,credential_epoch,occurred_at)
		VALUES($1,$2,'password_changed',2,clock_timestamp())`, uuid.New(), uuid.New()); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "password change history exists")
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
}
