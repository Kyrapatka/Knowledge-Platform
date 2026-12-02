package repository

import (
	"context"
	"net/netip"
)

// LoginAdmission reserves a password check before looking up the account. The
// callback records a known result. An unconfirmed reservation counts as a failure
// after its lease expires.
type LoginAdmission interface {
	ReserveLogin(context.Context, string, *netip.Addr) (finish func(context.Context, bool) error, err error)
}
