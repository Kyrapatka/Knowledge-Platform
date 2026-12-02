package postgres

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// RecoverPrivilegedPasskeys records offline operator recovery and fences
// credentials for the exact account in one database statement.
func RecoverPrivilegedPasskeys(ctx context.Context, conn *pgx.Conn, account, request uuid.UUID) error {
	_, err := conn.Exec(ctx, "SELECT identity_recover_privileged_passkeys($1,$2)", account, request)
	return err
}

// ApproveRecoveredPasskey authorizes enrollment by the newly verified session.
func ApproveRecoveredPasskey(ctx context.Context, conn *pgx.Conn, account, session, request, recovery uuid.UUID) error {
	_, err := conn.Exec(ctx, "SELECT identity_approve_recovered_passkey($1,$2,$3,$4)", account, session, request, recovery)
	return err
}
