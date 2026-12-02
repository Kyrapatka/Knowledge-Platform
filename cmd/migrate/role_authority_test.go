package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func roleAuthorityFixture(t *testing.T, directory string, names ...string) (context.Context, *pgx.Conn, []uuid.UUID) {
	t.Helper()
	ctx, conn, db := newEnforcedResourceTestDB(t)
	if err := migrate(ctx, conn, directory, "up"); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindRoleSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	owners := make([]uuid.UUID, 0, len(names))
	for _, name := range names {
		account, err := authpg.NewUserRepository(db).Create(ctx, repository.CreateUserParams{
			ID: uuid.New(), Nickname: name, NicknameNormalized: name, PasswordHash: "synthetic",
		})
		if err != nil {
			t.Fatal(err)
		}
		owners = append(owners, account.ID)
	}
	return ctx, conn, owners
}

func secondRoleConnection(t *testing.T, ctx context.Context, first *pgx.Conn) *pgx.Conn {
	t.Helper()
	var schema string
	if err := first.QueryRow(ctx, "SELECT current_schema()").Scan(&schema); err != nil {
		t.Fatal(err)
	}
	config := first.Config()
	config.RuntimeParams["search_path"] = schema
	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		t.Fatal("connect to isolated role authority schema")
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	return conn
}

func requireRoleViolation(t *testing.T, err error, code, message string) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != code || pgErr.Message != message {
		t.Fatalf("want PostgreSQL %s (%s), got %v", code, message, err)
	}
}

func TestRoleAuthorityBootstrapCompetitionAndRollback(t *testing.T) {
	dir := migrationFixtureThrough(t, 30)
	ctx, first, owners := roleAuthorityFixture(t, dir, "creator-first", "creator-second")
	second := secondRoleConnection(t, ctx, first)
	if err := migrate(ctx, first, dir, "down"); err != nil {
		t.Fatal(err)
	}
	var oldVersion int
	if err := first.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&oldVersion); err != nil || oldVersion != 29 {
		t.Fatalf("empty role schema rollback left version %d (%v)", oldVersion, err)
	}
	if err := migrate(ctx, first, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, first, dir, "verify"); err != nil {
		t.Fatal(err)
	}

	requests := []uuid.UUID{uuid.New(), uuid.New()}
	if _, err := first.Exec(ctx, "ALTER TABLE role_audit_events ADD CONSTRAINT fixture_audit_failure CHECK(reason_code <> 'bootstrap')"); err != nil {
		t.Fatal(err)
	}
	var pgErr *pgconn.PgError
	if err := authpg.BootstrapIdentity(ctx, first, owners[0], requests[0]); !errors.As(err, &pgErr) || pgErr.ConstraintName != "fixture_audit_failure" {
		t.Fatalf("expected audit failure during bootstrap, got %v", err)
	}
	var clean bool
	if err := first.QueryRow(ctx, `SELECT (NOT EXISTS(SELECT FROM user_roles))
		AND (NOT EXISTS(SELECT FROM role_audit_events)) AND (NOT EXISTS(SELECT FROM users WHERE authz_revision<>0))
		AND (SELECT generation=0 FROM role_admin_guard WHERE singleton)`).Scan(&clean); err != nil || !clean {
		t.Fatalf("failed audit left partially committed state (%v)", err)
	}
	if _, err := first.Exec(ctx, "ALTER TABLE role_audit_events DROP CONSTRAINT fixture_audit_failure"); err != nil {
		t.Fatal(err)
	}

	if _, err := second.Exec(ctx, "SET ROLE pg_read_all_data"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, authpg.BootstrapIdentity(ctx, second, owners[0], requests[0]), "requires the role schema owner")
	if _, err := second.Exec(ctx, "RESET ROLE"); err != nil {
		t.Fatal(err)
	}

	start := make(chan struct{})
	results := make(chan struct {
		index int
		err   error
	}, 2)
	for index, conn := range []*pgx.Conn{first, second} {
		go func() {
			<-start
			results <- struct {
				index int
				err   error
			}{index, authpg.BootstrapIdentity(ctx, conn, owners[index], requests[index])}
		}()
	}
	close(start)
	winner, refused := -1, -1
	for range 2 {
		select {
		case outcome := <-results:
			switch {
			case outcome.err == nil:
				winner = outcome.index
			case errors.Is(outcome.err, authpg.ErrIdentityBootstrapClosed):
				refused = outcome.index
			default:
				t.Fatalf("bootstrap competition failed: %v", outcome.err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	if winner < 0 || refused < 0 || winner == refused {
		t.Fatalf("expected exactly one bootstrap winner (winner %d, refused %d)", winner, refused)
	}
	if err := authpg.BootstrapIdentity(ctx, second, owners[winner], requests[winner]); err != nil {
		t.Fatalf("identical committed bootstrap did not replay: %v", err)
	}
	requireMigrationError(t, authpg.BootstrapIdentity(ctx, second, owners[refused], requests[winner]), "request UUID already belongs")
	var exact bool
	if err := first.QueryRow(ctx, `SELECT
		(SELECT count(*)=2 AND bool_and(user_id=$1 AND granted_by IS NULL) FROM user_roles)
		AND (SELECT count(*)=2 AND bool_and(target_id=$1 AND request_id=$2 AND actor_id IS NULL
			AND operation='grant' AND reason_code='bootstrap')
			AND array_agg(role || ':' || before_revision || '>' || after_revision ORDER BY after_revision)
				= ARRAY['admin:0>1','god:1>2'] FROM role_audit_events)
		AND (SELECT authz_revision=2 FROM users WHERE id=$1)
		AND (SELECT authz_revision=0 FROM users WHERE id=$3)`, owners[winner], requests[winner], owners[refused]).Scan(&exact); err != nil || !exact {
		t.Fatalf("role or audit state differs from the winning request: %v", err)
	}
	_, err := first.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=$1", owners[winner])
	requireRoleViolation(t, err, "23514", "operator recovery is required for the platform owner")
	_, err = first.Exec(ctx, "DELETE FROM role_audit_events")
	requireRoleViolation(t, err, "42501", "role history is append-only")
	requireMigrationError(t, migrate(ctx, first, dir, "down"), "role authority state exists")
	if err := migrate(ctx, first, dir, "verify"); err != nil {
		t.Fatal(err)
	}
}

func TestRoleAuthorityLastAdminAfterConcurrentStatusChange(t *testing.T) {
	ctx, first, accounts := roleAuthorityFixture(t, "../../migrations", "admin-first", "admin-second")
	second := secondRoleConnection(t, ctx, first)
	seed, err := first.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer seed.Rollback(context.Background())
	if _, err := seed.Exec(ctx, `SELECT set_config('kp.role_request_id',$1,true),
		set_config('kp.role_reason','recovery',true)`, uuid.NewString()); err != nil {
		t.Fatal(err)
	}
	// An operator-only fixture creates two plain admins without a God account.
	if _, err := seed.Exec(ctx, "INSERT INTO user_roles(user_id,role) SELECT id,'admin' FROM users ORDER BY id"); err != nil {
		t.Fatal(err)
	}
	if err := seed.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	_, err = first.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=ANY($1)", accounts)
	requireRoleViolation(t, err, "23514", "last active administrator is protected")
	var count int
	if err := first.QueryRow(ctx, "SELECT count(*) FROM users WHERE status='active' AND authz_revision=1").Scan(&count); err != nil || count != 2 {
		t.Fatalf("rejected batch altered active admins or revisions: %d (%v)", count, err)
	}

	blocked, err := first.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer blocked.Rollback(context.Background())
	if _, err := blocked.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=$1", accounts[0]); err != nil {
		t.Fatal(err)
	}
	firstPID, secondPID := first.PgConn().PID(), second.PgConn().PID()
	finished := make(chan error, 1)
	go func() {
		_, err := second.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=$1", accounts[1])
		finished <- err
	}()
	deadline := time.NewTimer(5 * time.Second)
	defer deadline.Stop()
	poll := time.NewTicker(10 * time.Millisecond)
	defer poll.Stop()
	for waiting := false; !waiting; {
		select {
		case <-poll.C:
			if err := blocked.QueryRow(ctx, "SELECT $1=ANY(pg_blocking_pids($2))", firstPID, secondPID).Scan(&waiting); err != nil {
				t.Fatal(err)
			}
		case err := <-finished:
			t.Fatalf("competing account block did not wait on the administration guard: %v", err)
		case <-deadline.C:
			t.Fatal("did not observe wait on the administration guard")
		}
	}
	if err := blocked.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-finished:
		requireRoleViolation(t, err, "23514", "last active administrator is protected")
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	var remaining uuid.UUID
	if err := first.QueryRow(ctx, `SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id
		WHERE r.role='admin' AND u.status='active' AND u.authz_revision=1`).Scan(&remaining); err != nil || remaining != accounts[1] {
		t.Fatalf("unexpected remaining administrator %s (%v)", remaining, err)
	}

	revoke, err := first.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer revoke.Rollback(context.Background())
	if _, err := revoke.Exec(ctx, `SELECT set_config('kp.role_request_id',$1,true), set_config('kp.role_actor_id',$2,true),
		set_config('kp.role_reason','role_change',true)`, uuid.NewString(), remaining.String()); err != nil {
		t.Fatal(err)
	}
	_, err = revoke.Exec(ctx, "DELETE FROM user_roles WHERE role='admin' AND user_id=$1", remaining)
	requireRoleViolation(t, err, "23514", "last active administrator is protected")
}
