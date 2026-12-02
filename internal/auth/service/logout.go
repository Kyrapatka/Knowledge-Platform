package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	autherrors "github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
)

func (s *Service) Logout(
	ctx context.Context,
	input LogoutInput,
) error {
	if input.RefreshToken == "" {
		return ErrInvalidRefreshToken
	}
	if s.managed != nil {
		return s.logoutManaged(ctx, input.RefreshToken)
	}

	tokenHash := s.tokens.HashRefreshToken(
		input.RefreshToken,
	)

	session, err := s.sessions.GetByTokenHash(
		ctx,
		tokenHash,
	)
	if err != nil {
		if errors.Is(err, autherrors.ErrSessionNotFound) {
			return nil
		}

		return fmt.Errorf(
			"get auth session: %w",
			err,
		)
	}

	if session.IsRevoked() {
		return nil
	}
	if err := autherrors.CheckActorAdmission(ctx, session.UserID); err != nil {
		return err
	}

	err = s.sessions.Revoke(
		database.CriticalContext(ctx),
		session.ID,
		time.Now().UTC(),
	)
	if err != nil {
		// A concurrent logout may already have revoked this session.
		if errors.Is(err, autherrors.ErrSessionNotFound) {
			return nil
		}

		return fmt.Errorf(
			"revoke auth session: %w",
			err,
		)
	}

	return nil
}

func (s *Service) LogoutAll(
	ctx context.Context,
	userID uuid.UUID,
) error {
	if userID == uuid.Nil {
		return ErrInvalidCredentials
	}

	err := s.sessions.RevokeAllByUserID(
		ctx,
		userID,
		time.Now().UTC(),
	)
	if err != nil {
		return fmt.Errorf(
			"revoke all auth sessions: %w",
			err,
		)
	}

	return nil
}
