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

func (s *Service) Register(
	ctx context.Context,
	input RegisterInput,
) (AuthResult, error) {
	nickname := NormalizeNickname(input.Nickname)

	if err := validateNickname(nickname); err != nil {
		return AuthResult{}, err
	}

	prepared, err := prepareNewPassword(input.Password)
	if err != nil {
		return AuthResult{}, err
	}
	// Expand before writing normalized credentials. The older schema still
	// applies the new selection policy and verifies passwords byte for byte.
	schema, supported := s.users.(interface{ SupportsNormalizedPasswords() bool })
	normalized := supported && schema.SupportsNormalizedPasswords()
	if !normalized {
		prepared = input.Password
	}
	passwordHash, err := s.passwords.Hash(prepared)
	if err != nil {
		return AuthResult{}, passwordWorkError("hash password", err)
	}

	params := repository.CreateUserParams{
		ID: uuid.New(), Nickname: nickname, NicknameNormalized: nickname,
		PasswordHash: passwordHash, PasswordNFC: normalized,
	}
	var result AuthResult
	write := func(ctx context.Context, users repository.UserRepository, sessions repository.SessionRepository) error {
		user, err := users.Create(ctx, params)
		if err != nil {
			return fmt.Errorf("create user: %w", err)
		}
		if s.managed != nil {
			store, ok := sessions.(managedSessionStore)
			if !ok {
				return autherrors.ErrIdentityUnavailable
			}
			result, err = s.issueManagedSession(ctx, store, user, input.UserAgent, input.IPAddress)
		} else {
			result, err = s.issueRegistrationSession(ctx, sessions, user, input)
		}
		return err
	}
	if writer, ok := s.users.(registrationTransactor); ok {
		err = writer.TransactRegistration(ctx, s.sessions, write)
	} else {
		err = write(ctx, s.users, s.sessions)
	}
	if err != nil {
		if errors.Is(err, autherrors.ErrNicknameTaken) {
			return AuthResult{}, ErrNicknameTaken
		}
		return AuthResult{}, err
	}
	s.Publish(ctx, analytics.New(analytics.UserRegistered, result.User.ID))
	return result, nil
}

type registrationTransactor interface {
	TransactRegistration(context.Context, repository.SessionRepository, func(context.Context, repository.UserRepository, repository.SessionRepository) error) error
}

func (s *Service) issueRegistrationSession(ctx context.Context, sessions repository.SessionRepository, user model.User, input RegisterInput) (AuthResult, error) {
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

	refreshToken, err := s.tokens.CreateRefreshToken(
		ctx,
	)
	if err != nil {
		return AuthResult{}, fmt.Errorf(
			"create refresh token: %w",
			err,
		)
	}

	_, err = sessions.Create(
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

	return AuthResult{
		User:             user,
		AccessToken:      accessToken.Value,
		RefreshToken:     refreshToken.Value,
		ExpiresAt:        accessToken.ExpiresAt,
		RefreshExpiresAt: now.Add(s.refreshTTL),
	}, nil
}

func prepareNewPassword(value string) (string, error) {
	prepared, err := password.PrepareNew(value)
	if errors.Is(err, password.ErrBlocklisted) {
		return "", ErrPasswordBlocklisted
	}
	if err != nil {
		return "", ErrInvalidPassword
	}
	return prepared, nil
}

func validateNickname(
	nickname string,
) error {
	if len(nickname) < 3 || len(nickname) > 16 {
		return ErrInvalidNickname
	}

	return nil
}
