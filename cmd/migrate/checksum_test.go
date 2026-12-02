package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func newMigrationTestSchema(t *testing.T) (context.Context, *pgx.Conn) {
	t.Helper()
	dsn := os.Getenv("TRAINING_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TRAINING_TEST_DATABASE_URL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal("connect test PostgreSQL failed")
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	schema := pgx.Identifier{"migration_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	if _, err = conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	if _, err = conn.Exec(ctx, "SET search_path TO "+schema); err != nil {
		t.Fatal(err)
	}
	return ctx, conn
}

func copyLegacyMigrationFixtures(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	files, err := filepath.Glob("../../migrations/0000*.sql")
	if err != nil || len(files) < 52 {
		t.Fatalf("legacy fixtures missing: %v", err)
	}
	for _, path := range files[:52] {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		writeMigrationFixture(t, dir, filepath.Base(path), string(data))
	}
	return dir
}

func writeMigrationFixture(t *testing.T, dir, name, sql string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(sql), 0o600); err != nil {
		t.Fatal(err)
	}
}

func requireMigrationError(t *testing.T, err error, message string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), message) {
		t.Fatalf("expected %q, got %v", message, err)
	}
}

func TestMigrationChecksumsOnFreshAndAfterRollback(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	dir := copyLegacyMigrationFixtures(t)
	writeMigrationFixture(t, dir, "000027_fixture.up.sql", "CREATE TABLE checksum_probe(id bigint PRIMARY KEY);\r\n")
	writeMigrationFixture(t, dir, "000027_fixture.down.sql", "DROP TABLE checksum_probe;\n")
	for i := 0; i < 2; i++ {
		if err := migrate(ctx, conn, dir, "up"); err != nil {
			t.Fatal(err)
		}
	}
	var count int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM schema_migration_checksums WHERE applied").Scan(&count); err != nil || count != 27 {
		t.Fatalf("expected 27 applied checksums, got %d (%v)", count, err)
	}
	// Changing the checkout line ending alone must not change the recorded hash.
	writeMigrationFixture(t, dir, "000027_fixture.up.sql", "CREATE TABLE checksum_probe(id bigint PRIMARY KEY);\n")
	if err := migrate(ctx, conn, dir, "down"); err != nil {
		t.Fatal(err)
	}
	writeMigrationFixture(t, dir, "000027_fixture.down.sql", "DROP TABLE checksum_probe; -- edited\n")
	writeMigrationFixture(t, dir, "000028_next.up.sql", "CREATE TABLE next_probe(id bigint PRIMARY KEY);\n")
	writeMigrationFixture(t, dir, "000028_next.down.sql", "DROP TABLE next_probe;\n")
	requireMigrationError(t, migrate(ctx, conn, dir, "up"), "checksum mismatch")
	var current int
	var nextExists bool
	err := conn.QueryRow(ctx, "SELECT version, to_regclass('next_probe') IS NOT NULL FROM schema_migrations").Scan(&current, &nextExists)
	if err != nil || current != 26 || nextExists {
		t.Fatalf("checksum drift changed schema: version=%d next=%v (%v)", current, nextExists, err)
	}
	writeMigrationFixture(t, dir, "000027_fixture.down.sql", "DROP TABLE checksum_probe;\n")
	writeMigrationFixture(t, dir, "000028_next.up.sql", "CREATE TABLE next_probe(id bigint PRIMARY KEY); SELECT 1 / 0;\n")
	requireMigrationError(t, migrate(ctx, conn, dir, "up"), "rolled back")
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM schema_migration_checksums WHERE version=28").Scan(&count); err != nil || count != 0 {
		t.Fatalf("failed DDL changed checksum ledger: %d (%v)", count, err)
	}
	err = conn.QueryRow(ctx, "SELECT version, to_regclass('next_probe') IS NOT NULL FROM schema_migrations").Scan(&current, &nextExists)
	if err != nil || current != 27 || nextExists {
		t.Fatalf("failed DDL should leave only migration 27 applied: version=%d next=%v (%v)", current, nextExists, err)
	}
}

func TestMigrationLegacyRequiresExplicitBaseline(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	dir := copyLegacyMigrationFixtures(t)
	first, err := os.ReadFile(filepath.Join(dir, "000001_create_users.up.sql"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, string(first)); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `CREATE TABLE schema_migrations(version bigint PRIMARY KEY, dirty boolean NOT NULL);
INSERT INTO schema_migrations VALUES (1, false)`); err != nil {
		t.Fatal(err)
	}
	user := uuid.New()
	if _, err := conn.Exec(ctx, "INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES($1,'legacy','legacy','fixture')", user); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "up"), "baseline")
	writeMigrationFixture(t, dir, "000001_create_users.up.sql", string(first)+"\n-- edited legacy SQL\n")
	requireMigrationError(t, migrate(ctx, conn, dir, "baseline"), "checksum mismatch")
	writeMigrationFixture(t, dir, "000001_create_users.up.sql", string(first))
	if err := migrate(ctx, conn, dir, "baseline"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	var nickname string
	if err := conn.QueryRow(ctx, "SELECT nickname FROM users WHERE id=$1", user).Scan(&nickname); err != nil || nickname != "legacy" {
		t.Fatalf("legacy data changed: %q (%v)", nickname, err)
	}
	var legacy bool
	if err := conn.QueryRow(ctx, "SELECT applied_at IS NULL FROM schema_migration_checksums WHERE version=1").Scan(&legacy); err != nil || !legacy {
		t.Fatalf("legacy timestamp fabricated: %v (%v)", legacy, err)
	}
}

func TestMigrationRunnerRejectsConcurrentLock(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	owner, err := pgx.Connect(ctx, os.Getenv("TRAINING_TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal("connect second test PostgreSQL session failed")
	}
	defer owner.Close(context.Background())
	if _, err := owner.Exec(ctx, "SELECT pg_advisory_lock(734291065)"); err != nil {
		t.Fatal(err)
	}
	dir := copyLegacyMigrationFixtures(t)
	// The holder remains locked until we receive the runner's explicit refusal.
	// Use the fixture deadline so filesystem hashing is not part of a timing test.
	requireMigrationError(t, migrate(ctx, conn, dir, "up"), "another migration runner")
	if err := owner.Close(ctx); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
}

func TestMigrationVerifyRequiresExactVersionWithoutWriting(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	if err := migrate(ctx, conn, copyLegacyMigrationFixtures(t), "up"); err != nil {
		t.Fatal(err)
	}
	dir := "../../migrations"
	requireMigrationError(t, migrate(ctx, conn, dir, "verify"), "requires migration 27; database is at 26")
	var actual int
	if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&actual); err != nil || actual != 26 {
		t.Fatalf("verification changed the database to %d (%v)", actual, err)
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "verify"); err != nil {
		t.Fatal(err)
	}
}
