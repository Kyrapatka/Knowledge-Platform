// Package resourceid generates server-side identities for new content resources.
package resourceid

import "github.com/google/uuid"

func New() (uuid.UUID, error) {
	return uuid.NewV7()
}
