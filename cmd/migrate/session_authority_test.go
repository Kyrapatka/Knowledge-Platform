package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestSessionAuthorityExpandPreservesLegacyAfterResourceSwitch(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	directory := migrationFixtureThrough(t, 29)
	run := func(action string) {
		t.Helper()
		if err := migrate(ctx, conn, directory, action); err != nil {
			t.Fatal(err)
		}
	}
	version := func(want int) {
		t.Helper()
		var got int
		if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&got); err != nil || got != want {
			t.Fatalf("schema is at %d, want %d (%v)", got, want, err)
		}
	}
	run("up")
	version(27)
	owner, legacy := uuid.New(), uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash)
		VALUES($1,'legacy-test','legacy-test','fixture')`, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,refresh_token_hash,user_agent,created_at,expires_at,last_used_at)
		VALUES($1,$2,'synthetic-legacy-digest','fixture-agent','2025-01-01 UTC','2025-01-31 UTC','2025-01-02 UTC')`, legacy, owner); err != nil {
		t.Fatal(err)
	}
	legacySnapshot := func() string {
		t.Helper()
		var row string
		if err := conn.QueryRow(ctx, `SELECT (to_jsonb(s) - 'absolute_expires_at' - 'credential_epoch')::text
			FROM auth_sessions s WHERE id=$1`, legacy).Scan(&row); err != nil {
			t.Fatal(err)
		}
		return row
	}
	before := legacySnapshot()
	run("verify")
	run("resource-switch")
	version(28)
	requireMigrationError(t, migrate(ctx, conn, directory, "verify"), "requires migration 29; database is at 28")
	run("up")
	run("up")
	run("resource-switch")
	run("verify")
	version(29)
	if after := legacySnapshot(); after != before {
		t.Fatal("expand modified the legacy session")
	}
	var preserved bool
	if err := conn.QueryRow(ctx, `SELECT s.absolute_expires_at IS NULL AND s.credential_epoch IS NULL AND u.credential_epoch=1
		FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1`, legacy).Scan(&preserved); err != nil || !preserved {
		t.Fatalf("expected preserved legacy mode and initialized owner epoch (%v)", err)
	}

	run("down")
	version(28)
	if legacySnapshot() != before {
		t.Fatal("empty managed-session rollback modified the legacy session")
	}
	run("up")
	if _, err := conn.Exec(ctx, "UPDATE users SET credential_epoch=2 WHERE id=$1", owner); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, directory, "down"), "managed identity state exists")
	var epoch int64
	if err := conn.QueryRow(ctx, "SELECT credential_epoch FROM users WHERE id=$1", owner).Scan(&epoch); err != nil || epoch != 2 {
		t.Fatalf("refused down changed the account epoch (%v)", err)
	}
	managed := uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO auth_sessions(id,user_id,credential_epoch,absolute_expires_at,expires_at,created_at,last_used_at)
		VALUES($1,$2,2,'2025-01-08 UTC','2025-01-01 12:00 UTC','2025-01-01 UTC','2025-01-01 UTC')`, managed, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_refresh_generations(session_id,generation,digest,issued_at)
		VALUES($1,1,decode(repeat('1a',32),'hex'),'2025-01-01 UTC')`, managed); err != nil {
		t.Fatal(err)
	}
	// Restore the synthetic epoch so the next refusal is due to managed rows.
	if _, err := conn.Exec(ctx, "UPDATE users SET credential_epoch=1 WHERE id=$1", owner); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, directory, "down"), "managed identity state exists")
	run("verify")
	version(29)
	var generations int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM auth_refresh_generations WHERE session_id=$1", managed).Scan(&generations); err != nil || generations != 1 {
		t.Fatalf("managed generation disappeared after refused down (%v)", err)
	}
}

func migrationFixtureThrough(t *testing.T, version int) string {
	t.Helper()
	const source = "../../migrations"
	dir := t.TempDir()
	scripts, err := migrationFiles(source)
	if err != nil || len(scripts) < version {
		t.Fatalf("load historical migration pair list: %v", err)
	}
	if err := os.Mkdir(filepath.Join(dir, "maintenance"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, up := range scripts[:version] {
		down := strings.TrimSuffix(up, ".up.sql") + ".down.sql"
		for _, path := range []string{up, down} {
			content, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			name, err := filepath.Rel(source, path)
			if err != nil {
				t.Fatal(err)
			}
			writeMigrationFixture(t, dir, name, string(content))
		}
	}
	return dir
}
