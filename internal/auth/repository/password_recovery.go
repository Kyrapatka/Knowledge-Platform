package repository

import (
	"context"
	"errors"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/google/uuid"
)

var (
	ErrRecoveryUnavailable    = errors.New("password recovery is unavailable for this account")
	ErrInvalidRecoveryCode    = errors.New("invalid or used recovery code")
	ErrPasswordChangeConflict = errors.New("password changed during verification")
)

type PasswordChangeRepository interface {
	ChangePassword(context.Context, model.User, string) error
}

type PasswordRecoveryRepository interface {
	ReplaceRecoveryCodes(context.Context, model.User, [][32]byte) error
	FindRecoveryAccount(context.Context, [32]byte) (uuid.UUID, error)
	ResetPasswordWithCode(context.Context, uuid.UUID, [32]byte, string) error
}
