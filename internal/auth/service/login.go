package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	autherrors "github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/analytics"
	"github.com/google/uuid"
)

// A synthetic PHC record uses the same cost as new accounts. Its comparison
// result is discarded even if the attempted password happened to match.
const dummyLoginHash = "$argon2id$v=19$m=65536,t=3,p=1$cGFzc3dvcmQtZHVtbXktMQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func (s *Service) Login(
	ctx context.Context,
	input LoginInput,
) (result AuthResult, resultErr error) {
	defer func() {
		if errors.Is(resultErr, ErrInvalidCredentials) || errors.Is(resultErr, ErrUserBlocked) {
			s.Publish(ctx, analytics.New(analytics.LoginFailed, uuid.Nil))
		}
	}()
	nickname := NormalizeNickname(input.Nickname)

	if nickname == "" || !password.ValidVerificationInput(input.Password) {
		return AuthResult{}, ErrInvalidCredentials
	}
	user, prepared, err := s.verifyLogin(ctx, nickname, input)
	if err != nil {
		return AuthResult{}, err
	}

	return s.createLoginSession(ctx, user, prepared, input)
}

func (s *Service) verifyLogin(ctx context.Context, nickname string, input LoginInput) (model.User, string, error) {
	var finish func(context.Context, bool) error
	if s.loginAdmission != nil {
		var err error
		finish, err = s.loginAdmission.ReserveLogin(ctx, nickname, input.IPAddress)
		if err != nil {
			return model.User{}, "", err
		}
	}
	user, prepared, err := s.compareLogin(ctx, nickname, input.Password)
	if finish != nil && (err == nil || errors.Is(err, ErrInvalidCredentials) || errors.Is(err, ErrUserBlocked)) {
		if finishErr := finish(ctx, err == nil); finishErr != nil && err == nil {
			return model.User{}, "", finishErr
		}
	}
	return user, prepared, err
}

func (s *Service) compareLogin(ctx context.Context, nickname, candidate string) (model.User, string, error) {
	user, err := s.users.GetByNickname(
		ctx,
		nickname,
	)
	if err != nil {
		if errors.Is(err, autherrors.ErrUserNotFound) {
			if _, err := s.passwords.Compare(candidate, dummyLoginHash); err != nil {
				return model.User{}, "", passwordWorkError("compare synthetic password", err)
			}
			return model.User{}, "", ErrInvalidCredentials
		}

		return model.User{}, "", fmt.Errorf(
			"get user by nickname: %w",
			err,
		)
	}

	prepared := password.VerificationInput(candidate, user.PasswordNFC)
	match, err := s.passwords.Compare(prepared, user.PasswordHash)
	if err != nil {
		return model.User{}, "", passwordWorkError("compare password", err)
	}

	if !match {
		return model.User{}, "", ErrInvalidCredentials
	}

	if user.Status == model.UserStatusBlocked {
		return model.User{}, "", ErrUserBlocked
	}
	return user, prepared, nil
}

func (s *Service) createLoginSession(ctx context.Context, user model.User, prepared string, input LoginInput) (AuthResult, error) {
	if s.managed != nil {
		result, err := s.issueManagedSession(ctx, s.managed.store, user, input.UserAgent, input.IPAddress)
		if err == nil {
			if s.passwordChange != nil && !user.PasswordNFC {
				_, policyErr := password.PrepareNew(input.Password)
				result.PasswordUpdateRecommended = policyErr != nil
			}
			s.rehashVerifiedPassword(ctx, user, prepared)
			s.Publish(ctx, analytics.New(analytics.UserLoggedIn, user.ID))
		}
		return result, err
	}

	now := time.Now().UTC()
	sessionID := uuid.New()

	accessToken, err := s.tokens.CreateAccessToken(
		ctx,
		user.ID,
		sessionID,
		now,
	)
	if err != nil {
		return AuthResult{}, fmt.Errorf(
			"create access token: %w",
			err,
		)
	}

	refreshToken, err := s.tokens.CreateRefreshToken(ctx)
	if err != nil {
		return AuthResult{}, fmt.Errorf(
			"create refresh token: %w",
			err,
		)
	}

	_, err = s.sessions.Create(
		ctx,
		repository.CreateSessionParams{
			VerifiedCredentialEpoch: user.CredentialEpoch,
			ID:                      sessionID,
			UserID:                  user.ID,
			RefreshTokenHash:        refreshToken.Hash,
			UserAgent:               input.UserAgent,
			IPAddress:               input.IPAddress,
			CreatedAt:               now,
			ExpiresAt:               now.Add(s.refreshTTL),
			LastUsedAt:              now,
		},
	)
	if err != nil {
		return AuthResult{}, fmt.Errorf(
			"create auth session: %w",
			err,
		)
	}

	s.rehashVerifiedPassword(ctx, user, prepared)
	s.Publish(ctx, analytics.New(analytics.UserLoggedIn, user.ID))
	return AuthResult{
		User:             user,
		AccessToken:      accessToken.Value,
		RefreshToken:     refreshToken.Value,
		ExpiresAt:        accessToken.ExpiresAt,
		RefreshExpiresAt: now.Add(s.refreshTTL),
	}, nil
}

type passwordHashUpdater interface {
	ReplaceVerifiedPasswordHash(context.Context, uuid.UUID, int64, string, string) (bool, error)
}

func (s *Service) rehashVerifiedPassword(ctx context.Context, user model.User, value string) {
	policy, hasPolicy := s.passwords.(interface{ NeedsRehash(string) bool })
	writer, hasWriter := s.users.(passwordHashUpdater)
	if !hasPolicy || !hasWriter || !policy.NeedsRehash(user.PasswordHash) || ctx.Err() != nil {
		return
	}
	updated, err := s.passwords.Hash(value)
	if err != nil {
		return
	}
	// The verified login already has a session. A busy rehash can be retried
	// on a future login and must never overwrite a concurrently changed hash.
	_, _ = writer.ReplaceVerifiedPasswordHash(ctx, user.ID, user.CredentialEpoch, user.PasswordHash, updated)
}

func passwordWorkError(action string, err error) error {
	if errors.Is(err, password.ErrHashBusy) {
		return errors.Join(autherrors.ErrIdentityUnavailable, err)
	}
	return fmt.Errorf("%s: %w", action, err)
}
