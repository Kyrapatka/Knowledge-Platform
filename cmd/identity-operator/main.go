package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	authpostgres "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const usage = `usage: identity-operator <command>
  bootstrap <account-uuid> <request-uuid>
  approve-god-passkey <account-uuid> <session-uuid> <request-uuid>
  recover-passkeys <account-uuid> <recovery-request-uuid>
  approve-recovered-passkey <account-uuid> <session-uuid> <approval-request-uuid> <recovery-request-uuid>`

func run(args []string) (string, error) {
	if len(args) == 0 {
		return "", errors.New(usage)
	}
	var operands int
	switch args[0] {
	case "bootstrap", "recover-passkeys":
		operands = 2
	case "approve-god-passkey":
		operands = 3
	case "approve-recovered-passkey":
		operands = 4
	}
	if operands == 0 || len(args) != operands+1 {
		return "", errors.New(usage)
	}
	ids := make([]uuid.UUID, 0, operands)
	for _, value := range args[1:] {
		id, err := uuid.Parse(value)
		if err != nil || id == uuid.Nil || id.String() != value {
			return "", errors.New("identity operator requires nonzero canonical UUIDs")
		}
		ids = append(ids, id)
	}
	dsn := os.Getenv("IDENTITY_OPERATOR_DATABASE_URL")
	if dsn == "" {
		return "", errors.New("IDENTITY_OPERATOR_DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		return "", database.SafeConnectionError(err)
	}
	defer conn.Close(context.Background())
	switch args[0] {
	case "approve-god-passkey":
		return "First God passkey enrollment approved.", authpostgres.ApproveGodPasskeyEnrollment(ctx, conn, ids[0], ids[1], ids[2])
	case "recover-passkeys":
		return "Privileged passkey recovery recorded.", authpostgres.RecoverPrivilegedPasskeys(ctx, conn, ids[0], ids[1])
	case "approve-recovered-passkey":
		return "Recovered session passkey enrollment approved.", authpostgres.ApproveRecoveredPasskey(ctx, conn, ids[0], ids[1], ids[2], ids[3])
	default:
		return "Initial identity roles recorded.", authpostgres.BootstrapIdentity(ctx, conn, ids[0], ids[1])
	}
}

func main() {
	message, err := run(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(message)
}
