package postgres

import (
	"context"
	"errors"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ApproveGodPasskeyEnrollment records an operator's review of the exact
// active God session. First enrollment consumes this grant in its audit row.
func ApproveGodPasskeyEnrollment(ctx context.Context, conn *pgx.Conn, userID, sessionID, requestID uuid.UUID) error {
	if userID == uuid.Nil || sessionID == uuid.Nil || requestID == uuid.Nil {
		return errors.New("passkey approval requires nonzero account, session and request UUIDs")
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
	if err := tx.QueryRow(ctx, `SELECT current_user=pg_catalog.pg_get_userbyid(relowner)
		FROM pg_catalog.pg_class WHERE oid=pg_catalog.to_regclass('auth_god_passkey_enrollment_grants')`).Scan(&owner); err != nil {
		return err
	}
	if !owner {
		return errors.New("passkey approval requires the operator schema owner")
	}
	var revision, epoch int64
	err = tx.QueryRow(ctx, `SELECT authz_revision,credential_epoch FROM users
		WHERE id=$1 AND status='active' FOR UPDATE`, userID).Scan(&revision, &epoch)
	if errors.Is(err, pgx.ErrNoRows) {
		return passkey.ErrUnavailable
	}
	if err != nil {
		return err
	}
	var same bool
	// The initial command also works on schema 32, where the recovery field is absent.
	err = tx.QueryRow(ctx, `SELECT g.user_id=$2 AND g.session_id=$3 AND to_jsonb(g)->>'recovery_request_id' IS NULL
		FROM auth_god_passkey_enrollment_grants g WHERE g.request_id=$1`, requestID, userID, sessionID).Scan(&same)
	if err == nil {
		if !same {
			return errors.New("passkey approval request UUID belongs to another operation")
		}
		return tx.Commit(ctx)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	var sid uuid.UUID
	err = tx.QueryRow(ctx, "SELECT id FROM auth_sessions WHERE id=$1 AND user_id=$2 FOR SHARE", sessionID, userID).Scan(&sid)
	if errors.Is(err, pgx.ErrNoRows) {
		return passkey.ErrUnavailable
	}
	if err != nil {
		return err
	}
	var allowed bool
	err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT FROM auth_sessions WHERE id=$1 AND user_id=$2
		AND credential_epoch=$3 AND revoked_at IS NULL AND expires_at>clock_timestamp())
		AND EXISTS (SELECT FROM user_roles WHERE user_id=$2 AND role='god')
		AND NOT EXISTS (SELECT FROM auth_passkey_credentials WHERE user_id=$2)`, sid, userID, epoch).Scan(&allowed)
	if err != nil {
		return err
	}
	if !allowed {
		return passkey.ErrUnavailable
	}
	if _, err := tx.Exec(ctx, `WITH decision AS (SELECT clock_timestamp() AS now)
		INSERT INTO auth_god_passkey_enrollment_grants (request_id,user_id,session_id,credential_epoch,authz_revision,issued_at,expires_at)
		SELECT $1,$2,$3,$4,$5,now,now+INTERVAL '5 minutes' FROM decision`, requestID, userID, sid, epoch, revision); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
