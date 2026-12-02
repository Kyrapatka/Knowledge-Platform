package auth

import (
	"context"

	"github.com/google/uuid"
)

type RequestSession struct {
	UserID          uuid.UUID
	SessionID       uuid.UUID
	CredentialEpoch int64
	AuthzRevision   int64
	Roles           RoleSet
}

type requestSessionKey struct{}

func WithRequestSession(ctx context.Context, principal RequestSession) context.Context {
	return context.WithValue(ctx, requestSessionKey{}, principal)
}

func RequestSessionFrom(ctx context.Context) (RequestSession, bool) {
	principal, ok := ctx.Value(requestSessionKey{}).(RequestSession)
	return principal, ok
}
