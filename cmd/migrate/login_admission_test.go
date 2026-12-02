package main

import "testing"

func TestLoginAdmissionRollbackPreservesFailureHistory(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	directory := migrationFixtureThrough(t, 37)
	for _, action := range []string{"up", "resource-switch", "up", "verify"} {
		if err := migrate(ctx, conn, directory, action); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_login_windows
		(kind,digest,bucket,slot,window_ends,expires_at,failures,generation,last_failed)
		VALUES (1,decode(repeat('00',32),'hex'),0,1,now()+interval '15 minutes',now()+interval '24 hours',1,1,1)`); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, directory, "down"), "login admission contains active history")
	var found int
	if err := conn.QueryRow(ctx, "SELECT failures FROM auth_login_windows WHERE bucket=0 AND slot=1").Scan(&found); err != nil || found != 1 {
		t.Fatalf("failed rollback changed the failure budget: %d (%v)", found, err)
	}
	if _, err := conn.Exec(ctx, "DELETE FROM auth_login_windows WHERE bucket=0 AND slot=1"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, directory, "down"); err != nil {
		t.Fatal(err)
	}
	var version int
	var tablesAbsent bool
	if err := conn.QueryRow(ctx, `SELECT version, to_regclass('auth_login_windows') IS NULL
		AND to_regclass('auth_login_reservations') IS NULL FROM schema_migrations`).Scan(&version, &tablesAbsent); err != nil || version != 36 || !tablesAbsent {
		t.Fatalf("empty fixture did not roll back migration 37: version=%d tablesAbsent=%t err=%v", version, tablesAbsent, err)
	}
}
