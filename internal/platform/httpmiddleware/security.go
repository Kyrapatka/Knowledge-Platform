package httpmiddleware

import (
	"fmt"
	"math"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/gin-gonic/gin"
)

const (
	trustedProxyKey = "http.trusted_proxy"
	publicOriginKey = "http.public_origin"
)

// ProxyPolicy trusts forwarded origin headers only from explicitly configured peers.
// Configure Gin with the same list so ClientIP and browser origin agree.
func ProxyPolicy(peers []string, publicOrigins ...string) (gin.HandlerFunc, error) {
	publicOrigin := ""
	if len(publicOrigins) > 0 && publicOrigins[0] != "" {
		u, err := url.Parse(publicOrigins[0])
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || !validHost(u.Host) || u.User != nil ||
			(u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
			return nil, fmt.Errorf("HTTP_PUBLIC_ORIGIN must be an http(s) origin without credentials, query or path")
		}
		if u.Scheme == "http" && !loopbackHost(u.Host) {
			return nil, fmt.Errorf("HTTP_PUBLIC_ORIGIN must use HTTPS outside loopback")
		}
		publicOrigin = u.Scheme + "://" + strings.ToLower(u.Host)
	}

	prefixes := make([]netip.Prefix, 0, len(peers))
	for _, peer := range peers {
		prefix, err := netip.ParsePrefix(peer)
		if err != nil {
			addr, e := netip.ParseAddr(peer)
			if e != nil {
				return nil, fmt.Errorf("HTTP_TRUSTED_PROXIES must contain IP addresses or CIDRs")
			}
			prefix = netip.PrefixFrom(addr, addr.BitLen())
		}
		if prefix.Bits() == 0 {
			return nil, fmt.Errorf("HTTP_TRUSTED_PROXIES cannot trust all addresses")
		}
		prefixes = append(prefixes, prefix)
	}
	return func(c *gin.Context) {
		c.Set(publicOriginKey, publicOrigin)
		host, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
		addr, _ := netip.ParseAddr(host)
		for _, prefix := range prefixes {
			if prefix.Contains(addr) || prefix.Contains(addr.Unmap()) {
				c.Set(trustedProxyKey, true)
				break
			}
		}
		c.Next()
	}, nil
}

// ActualOrigin derives the origin from the listener and trusted proxy only.
func ActualOrigin(c *gin.Context) (scheme, host string) {
	scheme, host = "http", c.Request.Host
	if c.Request.TLS != nil {
		scheme = "https"
	}
	if c.GetBool(trustedProxyKey) {
		headers := c.Request.Header
		protos, hosts, clients := headers.Values("X-Forwarded-Proto"), headers.Values("X-Forwarded-Host"), headers.Values("X-Forwarded-For")
		if len(protos) > 1 || len(hosts) > 1 || len(clients) > 1 {
			return "", ""
		}
		if len(clients) == 1 {
			if ip, err := netip.ParseAddr(clients[0]); err != nil || ip.Zone() != "" {
				return "", ""
			}
		}
		if len(protos) == 1 {
			if protos[0] != "https" && protos[0] != "http" {
				return "", ""
			}
			scheme = protos[0]
		}
		if len(hosts) == 1 {
			host = hosts[0]
		}
	}
	return
}

type AuthLimits struct {
	Login, Register, Refresh, MaxKeys int
	Window                            time.Duration
}

func DefaultAuthLimits() AuthLimits {
	return AuthLimits{Login: 10, Register: 5, Refresh: 60, MaxKeys: 10000, Window: time.Minute}
}

type authBucket struct {
	count   int
	expires time.Time
}
type authLimiter struct {
	mu          sync.Mutex
	buckets     map[string]authBucket
	nextCleanup time.Time
	options     AuthLimits
}

func (l *authLimiter) allow(key string, limit int, now time.Time) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !now.Before(l.nextCleanup) {
		for k, b := range l.buckets {
			if !now.Before(b.expires) {
				delete(l.buckets, k)
			}
		}
		l.nextCleanup = now.Add(l.options.Window)
	}
	b, exists := l.buckets[key]
	if !exists || !now.Before(b.expires) {
		// Saturation rejects new keys instead of evicting an active brute-force limit.
		if !exists && len(l.buckets) >= l.options.MaxKeys {
			return false, l.nextCleanup.Sub(now)
		}
		b = authBucket{expires: now.Add(l.options.Window)}
	}
	if b.count >= limit {
		return false, b.expires.Sub(now)
	}
	b.count++
	l.buckets[key] = b
	return true, 0
}

func newAuthLimiter(options AuthLimits) *authLimiter {
	defaults := DefaultAuthLimits()
	if options.Login <= 0 {
		options.Login = defaults.Login
	}
	if options.Register <= 0 {
		options.Register = defaults.Register
	}
	if options.Refresh <= 0 {
		options.Refresh = defaults.Refresh
	}
	if options.MaxKeys <= 0 {
		options.MaxKeys = defaults.MaxKeys
	}
	if options.Window <= 0 {
		options.Window = defaults.Window
	}
	return &authLimiter{buckets: make(map[string]authBucket), options: options}
}

func (l *authLimiter) admit(c *gin.Context, key string, limit int) bool {
	if ok, retry := l.allow(key, limit, time.Now()); !ok {
		c.Header("Retry-After", strconv.Itoa(max(1, int(math.Ceil(retry.Seconds())))))
		c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "rate_limited"})
		return false
	}
	return true
}

func AuthRateLimit(options AuthLimits) gin.HandlerFunc {
	l := newAuthLimiter(options)
	options = l.options
	return func(c *gin.Context) {
		path := strings.TrimPrefix(c.FullPath(), "/api/v1/auth/")
		path = strings.TrimPrefix(path, "browser/")
		if c.Request.Method == http.MethodGet && path == "csrf" &&
			(c.Query("purpose") == "login" || c.Query("purpose") == "register" || c.Query("purpose") == "password_reset") {
			path = "preauth"
		} else if c.Request.Method != http.MethodPost {
			c.Next()
			return
		}
		limit := 0
		switch path {
		case "login", "password-reset":
			limit = options.Login
		case "register":
			limit = options.Register
		case "refresh":
			limit = options.Refresh
		case "preauth":
			limit = options.Login + options.Register
		}
		if limit > 0 && !l.admit(c, path+":"+c.ClientIP(), limit) {
			return
		}
		c.Next()
	}
}

// PasskeyRateLimit runs after browser authentication. POST routes are limited
// by operation and account as well as operation and source IP.
func PasskeyRateLimit(options AuthLimits) gin.HandlerFunc {
	l := newAuthLimiter(options)
	return func(c *gin.Context) {
		principal, ok := auth.RequestSessionFrom(c.Request.Context())
		if !ok || principal.CredentialEpoch <= 0 {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
			return
		}
		limit := l.options.Login
		if c.Request.Method == http.MethodGet {
			limit = l.options.Refresh
		}
		path := c.Request.Method + ":" + c.FullPath()
		if l.admit(c, path+":ip:"+c.ClientIP(), limit) && l.admit(c, path+":actor:"+principal.UserID.String(), limit) {
			c.Next()
		}
	}
}
