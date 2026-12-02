package auth

import "time"

type LoginRateLimit struct{ RetryAfter time.Duration }

func (LoginRateLimit) Error() string { return "login rate limit exceeded" }
