package config

import (
	"bytes"
	"testing"
)

func TestCookieOriginValidatesKeysAndLocalMode(t *testing.T) {
	cfg := Config{
		HTTPAddress:      "127.0.0.1:8080",
		HTTPPublicOrigin: "http://127.0.0.1:8080",
		JWTSecret:        string(bytes.Repeat([]byte{1}, 32)),
		BrowserAuth: BrowserAuth{
			Mode: "cookie-local", RefreshKey: bytes.Repeat([]byte{2}, 32), CSRFKey: bytes.Repeat([]byte{3}, 32),
		},
	}
	if origin, err := cfg.CookieOrigin(); err != nil || origin != cfg.HTTPPublicOrigin {
		t.Fatalf("isolated loopback config returned %q (%v)", origin, err)
	}
	for name, change := range map[string]func(*Config){
		"public HTTP":              func(c *Config) { c.HTTPPublicOrigin = "http://knowledge.test" },
		"public listener":          func(c *Config) { c.HTTPAddress = "0.0.0.0:8080" },
		"forwarded HTTP":           func(c *Config) { c.HTTPTrustedProxies = []string{"127.0.0.1"} },
		"same CSRF key":            func(c *Config) { c.BrowserAuth.CSRFKey = c.BrowserAuth.RefreshKey },
		"same signing key":         func(c *Config) { c.BrowserAuth.RefreshKey = []byte(c.JWTSecret) },
		"cookie HTTPS":             func(c *Config) { c.BrowserAuth.Mode = "cookie" },
		"passkeys over local HTTP": func(c *Config) { c.BrowserAuth.PasskeysEnabled = true },
		"recovery over public HTTP": func(c *Config) {
			c.BrowserAuth.RecoveryEnabled = true
			c.BrowserAuth.RecoveryKey = bytes.Repeat([]byte{4}, 32)
			c.HTTPPublicOrigin = "http://knowledge.test"
		},
	} {
		t.Run(name, func(t *testing.T) {
			check := cfg
			change(&check)
			if _, err := check.CookieOrigin(); err == nil {
				t.Fatal("unsafe cookie configuration was accepted")
			}
		})
	}
}

func TestPasswordRecoveryRequiresAnIndependentHTTPSKey(t *testing.T) {
	cfg := Config{HTTPPublicOrigin: "https://knowledge.test",
		JWTSecret: string(bytes.Repeat([]byte{1}, 32)),
		BrowserAuth: BrowserAuth{Mode: "cookie", RecoveryEnabled: true,
			RefreshKey: bytes.Repeat([]byte{2}, 32), CSRFKey: bytes.Repeat([]byte{3}, 32)}}
	for _, invalid := range [][]byte{nil, cfg.BrowserAuth.RefreshKey, cfg.BrowserAuth.CSRFKey, []byte(cfg.JWTSecret)} {
		cfg.BrowserAuth.RecoveryKey = invalid
		if _, err := cfg.CookieOrigin(); err == nil {
			t.Fatal("enabled recovery accepted an absent or reused key")
		}
	}
	cfg.BrowserAuth.RecoveryKey = bytes.Repeat([]byte{4}, 32)
	if _, err := cfg.CookieOrigin(); err != nil {
		t.Fatal(err)
	}
	cfg.BrowserAuth.Mode = "legacy"
	if _, err := cfg.CookieOrigin(); err == nil {
		t.Fatal("enabled recovery accepted the legacy transport")
	}
}

func TestPasswordChangeUsesTheExistingCookieBoundary(t *testing.T) {
	cfg := Config{HTTPAddress: "127.0.0.1:8080", HTTPPublicOrigin: "http://127.0.0.1:8080",
		JWTSecret: string(bytes.Repeat([]byte{1}, 32)),
		BrowserAuth: BrowserAuth{Mode: "cookie-local", PasswordChangeEnabled: true,
			RefreshKey: bytes.Repeat([]byte{2}, 32), CSRFKey: bytes.Repeat([]byte{3}, 32)}}
	if _, err := cfg.CookieOrigin(); err != nil {
		t.Fatal(err)
	}
	cfg.BrowserAuth.Mode = "legacy"
	if _, err := cfg.CookieOrigin(); err == nil {
		t.Fatal("password change accepted the legacy transport")
	}
}
