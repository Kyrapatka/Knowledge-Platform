package repository

import (
	"net/netip"
	"time"

	"github.com/google/uuid"
)

type CreateManagedSessionParams struct {
	ID              uuid.UUID
	UserID          uuid.UUID
	CredentialEpoch int64
	Digest          [32]byte
	UserAgent       string
	IPAddress       *netip.Addr
}

type ManagedSession struct {
	ID                uuid.UUID
	UserID            uuid.UUID
	CredentialEpoch   int64
	IdleExpiresAt     time.Time
	AbsoluteExpiresAt time.Time
}

type ManagedRefreshSession struct {
	ManagedSession
	Spent bool
}
