package service

import (
	"context"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
)

type passwordRecovery struct {
	store repository.PasswordRecoveryRepository
	codec *token.RecoveryCodec
}

func (s *Service) ConfigurePasswordRecovery(store repository.PasswordRecoveryRepository, codec *token.RecoveryCodec) error {
	if s.managed == nil || store == nil || codec == nil {
		return errors.New("password recovery requires managed sessions and a recovery store and codec")
	}
	s.recovery = &passwordRecovery{store, codec}
	return nil
}

func (s *Service) GenerateRecoveryCodes(ctx context.Context, currentPassword string) ([]string, error) {
	if s.recovery == nil {
		return nil, repository.ErrRecoveryUnavailable
	}
	principal, ok := auth.RequestSessionFrom(ctx)
	if !ok || principal.CredentialEpoch <= 0 {
		return nil, auth.ErrSessionInactive
	}
	if principal.Roles.RequiredPasskeys() != 0 {
		return nil, repository.ErrRecoveryUnavailable
	}
	user, err := s.verifySessionPassword(ctx, currentPassword)
	if err != nil {
		return nil, err
	}
	codes := make([]string, token.RecoveryCodeCount)
	digests := make([][32]byte, token.RecoveryCodeCount)
	for i := range codes {
		codes[i], digests[i], err = s.recovery.codec.Issue()
		if err != nil {
			return nil, err
		}
	}
	if err := s.recovery.store.ReplaceRecoveryCodes(ctx, user, digests); err != nil {
		return nil, err
	}
	return codes, nil
}

func (s *Service) ConfigurePasswordChange(store repository.PasswordChangeRepository) error {
	if s.managed == nil || store == nil {
		return errors.New("password change requires managed sessions and a change store")
	}
	s.passwordChange = store
	return nil
}

func (s *Service) ChangePassword(ctx context.Context, currentPassword, newPassword string) error {
	if s.passwordChange == nil {
		return auth.ErrIdentityUnavailable
	}
	prepared, err := prepareNewPassword(newPassword)
	if err != nil {
		return err
	}
	user, err := s.verifySessionPassword(ctx, currentPassword)
	if err != nil {
		return err
	}
	hash, err := s.passwords.Hash(prepared)
	if err != nil {
		return passwordWorkError("create replacement password", err)
	}
	return s.passwordChange.ChangePassword(ctx, user, hash)
}

func (s *Service) verifySessionPassword(ctx context.Context, value string) (model.User, error) {
	principal, ok := auth.RequestSessionFrom(ctx)
	if !ok || principal.CredentialEpoch <= 0 {
		return model.User{}, auth.ErrSessionInactive
	}
	if !password.ValidVerificationInput(value) {
		return model.User{}, ErrInvalidCredentials
	}
	readCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	user, err := s.users.GetByID(readCtx, principal.UserID)
	if errors.Is(err, auth.ErrUserNotFound) || (err == nil && (user.CredentialEpoch != principal.CredentialEpoch || user.Status != model.UserStatusActive)) {
		return model.User{}, auth.ErrSessionInactive
	}
	if err != nil {
		return model.User{}, errors.Join(auth.ErrIdentityUnavailable, err)
	}
	matches, err := s.passwords.Compare(password.VerificationInput(value, user.PasswordNFC), user.PasswordHash)
	if err != nil {
		return model.User{}, passwordWorkError("verify current password", err)
	}
	if !matches {
		return model.User{}, ErrInvalidCredentials
	}
	return user, nil
}

func (s *Service) ResetPassword(ctx context.Context, code, newPassword string) error {
	if s.recovery == nil {
		return repository.ErrRecoveryUnavailable
	}
	digest, ok := s.recovery.codec.Digest(code)
	if !ok {
		return repository.ErrInvalidRecoveryCode
	}
	prepared, err := prepareNewPassword(newPassword)
	if err != nil {
		return err
	}
	account, err := s.recovery.store.FindRecoveryAccount(ctx, digest)
	if err != nil {
		return err
	}
	hash, err := s.passwords.Hash(prepared)
	if err != nil {
		return passwordWorkError("create replacement password", err)
	}
	return s.recovery.store.ResetPasswordWithCode(ctx, account, digest, hash)
}
