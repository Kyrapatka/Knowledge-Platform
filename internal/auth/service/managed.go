package service

import (
	"context"
	"errors"
	"net/netip"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
)

type managedSessionStore interface {
	CreateManaged(context.Context, repository.CreateManagedSessionParams) (repository.ManagedSession, error)
	LookupManagedRefresh(context.Context, [32]byte) (repository.ManagedRefreshSession, error)
	RotateManaged(context.Context, [32]byte, [32]byte) (repository.ManagedSession, error)
}

type managedSessions struct {
	store managedSessionStore
	codec *token.RefreshCodec
}

// ConfigureManagedSessions selects the expanded credential path at startup,
// before registering handlers for the deployment's credential transport.
func (s *Service) ConfigureManagedSessions(codec *token.RefreshCodec) error {
	store, ok := s.sessions.(managedSessionStore)
	if !ok || codec == nil {
		return errors.New("managed sessions require an expanded session store and refresh codec")
	}
	s.managed = &managedSessions{store, codec}
	return nil
}

func (s *Service) LookupManagedRefresh(ctx context.Context, value string) (repository.ManagedRefreshSession, error) {
	if s.managed == nil {
		return repository.ManagedRefreshSession{}, auth.ErrIdentityUnavailable
	}
	digest, err := s.managed.codec.Digest(value)
	if err != nil {
		return repository.ManagedRefreshSession{}, auth.ErrSessionInactive
	}
	return s.managed.store.LookupManagedRefresh(ctx, digest)
}

func (s *Service) issueManagedSession(ctx context.Context, store managedSessionStore, user model.User, agent string, address *netip.Addr) (AuthResult, error) {
	sessionID := uuid.New()
	access, err := s.tokens.CreateAccessToken(ctx, user.ID, sessionID, time.Now().UTC())
	if err != nil {
		return AuthResult{}, err
	}
	refresh, digest, err := s.managed.codec.Issue()
	if err != nil {
		return AuthResult{}, err
	}
	session, err := store.CreateManaged(ctx, repository.CreateManagedSessionParams{
		ID: sessionID, UserID: user.ID, CredentialEpoch: user.CredentialEpoch,
		Digest: digest, UserAgent: agent, IPAddress: address,
	})
	if err != nil {
		return AuthResult{}, err
	}
	return managedResult(user, access, refresh, session), nil
}

func (s *Service) refreshManaged(ctx context.Context, value string) (AuthResult, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	digest, err := s.managed.codec.Digest(value)
	if err != nil {
		return AuthResult{}, ErrInvalidRefreshToken
	}
	current, err := s.managed.store.LookupManagedRefresh(ctx, digest)
	if err != nil {
		return AuthResult{}, err
	}
	// An already spent credential must still reach the replay decision.
	if !current.Spent {
		if err := auth.CheckRefreshAdmission(ctx, current.UserID, current.ID); err != nil {
			return AuthResult{}, err
		}
	}
	user, err := s.users.GetByID(ctx, current.UserID)
	if errors.Is(err, auth.ErrUserNotFound) {
		return AuthResult{}, auth.ErrSessionInactive
	}
	if err != nil {
		return AuthResult{}, errors.Join(auth.ErrIdentityUnavailable, err)
	}
	access, err := s.tokens.CreateAccessToken(ctx, current.UserID, current.ID, time.Now().UTC())
	if err != nil {
		return AuthResult{}, err
	}
	next, nextDigest, err := s.managed.codec.Issue()
	if err != nil {
		return AuthResult{}, err
	}
	session, err := s.managed.store.RotateManaged(ctx, digest, nextDigest)
	if err != nil {
		return AuthResult{}, err
	}
	return managedResult(user, access, next, session), nil
}

func (s *Service) logoutManaged(ctx context.Context, value string) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	digest, err := s.managed.codec.Digest(value)
	if err != nil {
		return ErrInvalidRefreshToken
	}
	session, err := s.managed.store.LookupManagedRefresh(ctx, digest)
	if errors.Is(err, auth.ErrSessionInactive) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := auth.CheckActorAdmission(ctx, session.UserID); err != nil {
		return err
	}
	err = s.sessions.Revoke(database.CriticalContext(ctx), session.ID, time.Now().UTC())
	if errors.Is(err, auth.ErrSessionNotFound) {
		return nil
	}
	return err
}

func managedResult(user model.User, access token.AccessToken, refresh string, session repository.ManagedSession) AuthResult {
	expiresAt := access.ExpiresAt
	if session.IdleExpiresAt.Before(expiresAt) {
		expiresAt = session.IdleExpiresAt
	}
	return AuthResult{
		User: user, AccessToken: access.Value, RefreshToken: refresh,
		ExpiresAt: expiresAt, RefreshExpiresAt: session.IdleExpiresAt,
	}
}
