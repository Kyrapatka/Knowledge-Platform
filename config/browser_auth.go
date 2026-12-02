package config

import (
	"bytes"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/netip"
	"net/url"
	"os"
	"strings"
)

type BrowserAuth struct {
	Mode                  string
	RefreshKey            []byte
	CSRFKey               []byte
	PasskeysEnabled       bool
	RecoveryEnabled       bool
	RecoveryKey           []byte
	PasswordChangeEnabled bool
}

func loadBrowserAuth() (BrowserAuth, error) {
	settings := BrowserAuth{Mode: os.Getenv("AUTH_TRANSPORT")}
	switch os.Getenv("AUTH_PASSKEYS_ENABLED") {
	case "", "false":
	case "true":
		settings.PasskeysEnabled = true
	default:
		return BrowserAuth{}, fmt.Errorf("AUTH_PASSKEYS_ENABLED must be true or false")
	}
	switch os.Getenv("AUTH_RECOVERY_CODES_ENABLED") {
	case "", "false":
	case "true":
		settings.RecoveryEnabled = true
	default:
		return BrowserAuth{}, fmt.Errorf("AUTH_RECOVERY_CODES_ENABLED must be true or false")
	}
	switch os.Getenv("AUTH_PASSWORD_CHANGE_ENABLED") {
	case "", "false":
	case "true":
		settings.PasswordChangeEnabled = true
	default:
		return BrowserAuth{}, fmt.Errorf("AUTH_PASSWORD_CHANGE_ENABLED must be true or false")
	}
	switch settings.Mode {
	case "", "legacy":
		return settings, nil
	case "cookie", "cookie-local":
		var err error
		settings.RefreshKey, err = readAuthKey("AUTH_REFRESH_KEY_FILE")
		if err != nil {
			return BrowserAuth{}, err
		}
		settings.CSRFKey, err = readAuthKey("AUTH_CSRF_KEY_FILE")
		if err != nil {
			return BrowserAuth{}, err
		}
		if settings.RecoveryEnabled {
			settings.RecoveryKey, err = readAuthKey("AUTH_RECOVERY_KEY_FILE")
		}
		return settings, err
	default:
		return BrowserAuth{}, fmt.Errorf("unsupported AUTH_TRANSPORT")
	}
}

func readAuthKey(variable string) ([]byte, error) {
	file, err := os.Open(os.Getenv(variable))
	if err != nil {
		return nil, fmt.Errorf("%s must point to a readable hex-encoded key file", variable)
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 513))
	if err != nil || len(data) > 512 {
		return nil, fmt.Errorf("could not read %s", variable)
	}
	key, err := hex.DecodeString(strings.TrimSpace(string(data)))
	if err != nil || len(key) < 32 {
		return nil, fmt.Errorf("%s must contain at least 32 bytes encoded as hex", variable)
	}
	return key, nil
}

func (cfg Config) CookieOrigin() (string, error) {
	if cfg.BrowserAuth.PasskeysEnabled && cfg.BrowserAuth.Mode != "cookie" {
		return "", fmt.Errorf("WebAuthn requires AUTH_TRANSPORT=cookie with HTTPS")
	}
	if cfg.BrowserAuth.RecoveryEnabled && cfg.BrowserAuth.Mode != "cookie" && cfg.BrowserAuth.Mode != "cookie-local" {
		return "", fmt.Errorf("password recovery requires cookie authentication")
	}
	if cfg.BrowserAuth.PasswordChangeEnabled && cfg.BrowserAuth.Mode != "cookie" && cfg.BrowserAuth.Mode != "cookie-local" {
		return "", fmt.Errorf("password change requires cookie authentication")
	}
	switch cfg.BrowserAuth.Mode {
	case "", "legacy":
		return "", nil
	case "cookie", "cookie-local":
	default:
		return "", fmt.Errorf("unsupported AUTH_TRANSPORT")
	}
	refresh, csrf := cfg.BrowserAuth.RefreshKey, cfg.BrowserAuth.CSRFKey
	if len(refresh) < 32 || len(csrf) < 32 || bytes.Equal(refresh, csrf) ||
		bytes.Equal(refresh, []byte(cfg.JWTSecret)) || bytes.Equal(csrf, []byte(cfg.JWTSecret)) {
		return "", fmt.Errorf("cookie authentication requires separate refresh, CSRF and JWT keys")
	}
	if cfg.BrowserAuth.RecoveryEnabled {
		key := cfg.BrowserAuth.RecoveryKey
		if len(key) < 32 || bytes.Equal(key, refresh) || bytes.Equal(key, csrf) || bytes.Equal(key, []byte(cfg.JWTSecret)) {
			return "", fmt.Errorf("password recovery requires a separate HMAC key")
		}
	}
	u, err := url.Parse(cfg.HTTPPublicOrigin)
	if err != nil || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return "", fmt.Errorf("cookie authentication requires HTTP_PUBLIC_ORIGIN")
	}
	if cfg.BrowserAuth.Mode == "cookie" && u.Scheme != "https" {
		return "", fmt.Errorf("cookie authentication requires an HTTPS public origin")
	}
	if cfg.BrowserAuth.Mode == "cookie-local" {
		listener, _, _ := net.SplitHostPort(cfg.HTTPAddress)
		if u.Scheme != "http" || !loopbackIP(u.Hostname()) || !loopbackIP(listener) || len(cfg.HTTPTrustedProxies) != 0 {
			return "", fmt.Errorf("cookie-local requires loopback HTTP, a loopback listener and direct requests")
		}
	}
	return u.Scheme + "://" + strings.ToLower(u.Host), nil
}

func loopbackIP(host string) bool {
	ip, err := netip.ParseAddr(host)
	return err == nil && ip.IsLoopback()
}
