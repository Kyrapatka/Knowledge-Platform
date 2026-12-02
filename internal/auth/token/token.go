package token

import (
	"context"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/google/uuid"
)

type AccessToken struct {
	Value     string
	ExpiresAt time.Time
}

type AccessTokenClaims struct {
	UserID    uuid.UUID
	SessionID uuid.UUID

	// AccessIdentity resolves these fields from the current database snapshot.
	// The signed JWT does not carry them.
	CredentialEpoch int64
	AuthzRevision   int64
	Roles           auth.RoleSet
}

type RefreshToken struct {
	Value string
	Hash  string
}

type Manager interface {
	CreateAccessToken(
		ctx context.Context,
		userID uuid.UUID,
		sessionID uuid.UUID,
		issuedAt time.Time,
	) (AccessToken, error)

	ParseAccessToken(
		ctx context.Context,
		token string,
	) (AccessTokenClaims, error)

	CreateRefreshToken(
		ctx context.Context,
	) (RefreshToken, error)

	HashRefreshToken(token string) string
}
