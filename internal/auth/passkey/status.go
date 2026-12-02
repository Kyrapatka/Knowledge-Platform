package passkey

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

var (
	ErrUnavailable        = errors.New("passkey operation unavailable for this account")
	ErrChallengeLimit     = errors.New("too many outstanding passkey challenges")
	ErrCounterReview      = errors.New("passkey counter requires review")
	ErrElevationRequired  = errors.New("fresh passkey elevation is required")
	ErrPassword           = errors.New("current password verification failed")
	ErrCredentialConflict = errors.New("passkey already registered or required for this account")
	ErrCredentialNotFound = errors.New("passkey not found")
)

type CredentialSummary struct {
	ID             []byte
	CreatedAt      time.Time
	LastAssertedAt *time.Time
	RequiresReview bool
}

type Status struct {
	SessionID    uuid.UUID
	RequiredKeys int
	Credentials  []CredentialSummary
}
