package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrIdentityBootstrapClosed = errors.New("identity bootstrap is closed")

// BootstrapIdentity assigns the two initial operator roles in one audited
// transaction. The caller must hold the schema's owner credentials.
func BootstrapIdentity(ctx context.Context, conn *pgx.Conn, target, request uuid.UUID) error {
	if target == uuid.Nil || request == uuid.Nil {
		return errors.New("bootstrap requires a nonzero account and request UUID")
	}
	tx, err := conn.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if _, err := tx.Exec(ctx, "SET LOCAL lock_timeout='1s'; SET LOCAL statement_timeout='4s'"); err != nil {
		return err
	}
	var owner bool
	err = tx.QueryRow(ctx, `SELECT current_user=pg_catalog.pg_get_userbyid(relowner)
		FROM pg_catalog.pg_class WHERE oid=pg_catalog.to_regclass('user_roles')`).Scan(&owner)
	if err != nil {
		return err
	}
	if !owner {
		return errors.New("identity bootstrap requires the role schema owner")
	}
	if _, err := tx.Exec(ctx, "SELECT generation FROM role_admin_guard WHERE singleton FOR UPDATE"); err != nil {
		return err
	}
	var total, exact int
	err = tx.QueryRow(ctx, `SELECT count(*), count(*) FILTER (
		WHERE target_id=$2 AND operation='grant' AND role IN ('admin','god') AND reason_code='bootstrap' AND actor_id IS NULL
	) FROM role_audit_events WHERE request_id=$1`, request, target).Scan(&total, &exact)
	if err != nil {
		return err
	}
	if total != 0 {
		if total == 2 && exact == 2 {
			return tx.Commit(ctx)
		}
		return errors.New("bootstrap request UUID already belongs to another operation")
	}
	var used bool
	err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT FROM user_roles WHERE role IN ('admin','god'))
		OR EXISTS (SELECT FROM role_audit_events WHERE role IN ('admin','god'))`).Scan(&used)
	if err != nil {
		return err
	}
	if used {
		return ErrIdentityBootstrapClosed
	}
	var active bool
	if err := tx.QueryRow(ctx, "SELECT status='active' FROM users WHERE id=$1 FOR UPDATE", target).Scan(&active); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errors.New("bootstrap target must be an existing active account")
		}
		return err
	}
	if !active {
		return errors.New("bootstrap target must be an existing active account")
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('kp.role_request_id',$1,true),
		set_config('kp.role_actor_id','',true), set_config('kp.role_reason','bootstrap',true)`, request.String()); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "INSERT INTO user_roles(user_id,role) VALUES($1,'admin'),($1,'god')", target); err != nil {
		return fmt.Errorf("assign initial identity roles: %w", err)
	}
	return tx.Commit(ctx)
}
