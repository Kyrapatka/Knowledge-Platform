package auth

import "errors"

var (
	ErrUserNotFound        = errors.New("user not found")
	ErrNicknameTaken       = errors.New("nickname already taken")
	ErrSessionNotFound     = errors.New("auth session not found")
	ErrSessionInactive     = errors.New("request session is inactive")
	ErrIdentityUnavailable = errors.New("identity authority temporarily unavailable")
	ErrSessionLimit        = errors.New("active session limit reached")
	ErrRefreshConflict     = errors.New("refresh credential was just rotated")
)
