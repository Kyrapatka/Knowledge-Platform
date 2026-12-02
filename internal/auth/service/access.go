package service

import (
	"context"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/google/uuid"
)

func (s *Service) CurrentUser(ctx context.Context, id uuid.UUID) (model.User, error) {
	return s.users.GetByID(ctx, id)
}

// ActiveSessionReader uses the current primary database account and session.
type ActiveSessionReader interface {
	ReadSessionAuthority(ctx context.Context, userID, sessionID uuid.UUID, managed bool) (auth.RequestSession, bool, error)
}

type AccessIdentity struct {
	tokens   token.Manager
	sessions ActiveSessionReader
	managed  bool
}

func NewManagedAccessIdentity(tokens token.Manager, sessions ActiveSessionReader) *AccessIdentity {
	identity := NewAccessIdentity(tokens, sessions)
	identity.managed = true
	return identity
}

func NewAccessIdentity(tokens token.Manager, sessions ActiveSessionReader) *AccessIdentity {
	if tokens == nil || sessions == nil {
		panic("access identity: token and session dependencies are required")
	}
	return &AccessIdentity{tokens: tokens, sessions: sessions}
}

func (s *AccessIdentity) ParseAccessToken(ctx context.Context, value string) (token.AccessTokenClaims, error) {
	claims, err := s.tokens.ParseAccessToken(ctx, value)
	if err != nil {
		if limitErr := auth.CheckActorAdmission(ctx, uuid.Nil); limitErr != nil {
			return token.AccessTokenClaims{}, limitErr
		}
		return token.AccessTokenClaims{}, err
	}
	if err := auth.CheckActorAdmission(ctx, claims.UserID); err != nil {
		return token.AccessTokenClaims{}, err
	}
	readCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	authority, active, err := s.sessions.ReadSessionAuthority(readCtx, claims.UserID, claims.SessionID, s.managed)
	if err != nil {
		return token.AccessTokenClaims{}, errors.Join(token.ErrAuthorityUnavailable, err)
	}
	if !active {
		return token.AccessTokenClaims{}, token.ErrInvalidAccessToken
	}
	claims.CredentialEpoch = authority.CredentialEpoch
	claims.AuthzRevision = authority.AuthzRevision
	claims.Roles = authority.Roles
	return claims, nil
}
