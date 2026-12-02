package httpmiddleware

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/gin-gonic/gin"
)

const (
	maxRequestTargetBytes = 8 << 10
	MaxRequestHeaderBytes = 16 << 10
	PrivateNoStore        = "private, no-store"
)

// TransportBoundary checks the request before auth or routing to a domain
// service. ProxyPolicy must run first.
func TransportBoundary() gin.HandlerFunc {
	return func(c *gin.Context) {
		r := c.Request
		api := r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/")
		securityHeaders(c)
		if api {
			c.Header("Cache-Control", PrivateNoStore)
		}
		if !requestHeadersFit(r) {
			c.AbortWithStatusJSON(http.StatusRequestHeaderFieldsTooLarge, gin.H{"error": "request_headers_too_large"})
			return
		}
		if len(r.RequestURI) > maxRequestTargetBytes {
			c.AbortWithStatusJSON(http.StatusRequestURITooLong, gin.H{"error": "request_target_too_long"})
			return
		}
		if !validRequestTarget(r) {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
			return
		}
		scheme, host := ActualOrigin(c)
		public := c.GetString(publicOriginKey)
		origin := scheme + "://" + strings.ToLower(host)
		if !transportAuthorityAllowed(c, scheme, host, origin, public) {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "invalid_origin"})
			return
		}
		if scheme == "https" && public == origin {
			c.Header("Strict-Transport-Security", "max-age=31536000")
		}
		if api {
			origins := r.Header.Values("Origin")
			if len(origins) > 1 || (len(origins) == 1 && !strings.EqualFold(origins[0], origin)) {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "invalid_origin"})
				return
			}
			if !validAPIQuery(c) {
				c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
				return
			}
		}
		c.Next()
	}
}

func securityHeaders(c *gin.Context) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Referrer-Policy", "no-referrer")
	c.Header("X-Frame-Options", "DENY")
	c.Header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
}

func validRequestTarget(r *http.Request) bool {
	if !strings.HasPrefix(r.RequestURI, "/") || strings.HasPrefix(r.RequestURI, "//") || strings.HasPrefix(r.URL.Path, "//") ||
		r.URL.IsAbs() || r.URL.Host != "" || r.URL.User != nil || r.URL.Fragment != "" ||
		strings.ContainsRune(r.URL.Path, '\\') || strings.ContainsFunc(r.URL.Path, isControl) {
		return false
	}
	lengths := r.Header.Values("Content-Length")
	if len(lengths) == 0 {
		return true
	}
	if len(lengths) != 1 || len(r.TransferEncoding) != 0 {
		return false
	}
	_, err := strconv.ParseUint(lengths[0], 10, 63)
	return err == nil
}

func isControl(r rune) bool {
	return r < ' ' || r == 0x7f
}

func requestHeadersFit(r *http.Request) bool {
	size := len("Host: \r\n\r\n") + len(r.Host)
	for name, values := range r.Header {
		for _, value := range values {
			size += len(name) + len(": \r\n") + len(value)
		}
	}
	return size <= MaxRequestHeaderBytes
}

func transportAuthorityAllowed(c *gin.Context, scheme, host, origin, public string) bool {
	if scheme == "" || !validHost(host) {
		return false
	}
	if c.Request.Method == http.MethodGet {
		switch c.FullPath() {
		case "/metrics":
			// The separate metrics access profile belongs to R07.
			return true
		case "/health", "/live", "/ready":
			peer, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
			if loopbackHost(host) && isLoopbackIP(peer) {
				return true
			}
		}
	}
	if public != "" {
		return origin == public
	}
	return loopbackHost(host)
}

func validHost(host string) bool {
	u, err := url.Parse("http://" + host)
	return err == nil && u.Host == host && u.Hostname() != "" && !strings.ContainsAny(host, ",%")
}

func loopbackHost(host string) bool {
	u, _ := url.Parse("http://" + host)
	return strings.EqualFold(u.Hostname(), "localhost") || isLoopbackIP(u.Hostname())
}

func isLoopbackIP(host string) bool {
	addr, err := netip.ParseAddr(host)
	return err == nil && addr.Unmap().IsLoopback()
}

func validAPIQuery(c *gin.Context) bool {
	raw := c.Request.URL.RawQuery
	if raw == "" {
		return true
	}
	var fields []string
	switch c.Request.Method + " " + c.FullPath() {
	case "GET /api/v1/auth/csrf":
		fields = []string{"purpose"}
	case "GET /api/v1/library/folders/:folderID/materials":
		fields = []string{"topic", "q", "sort", "direction", "plan_id", "limit", "offset"}
	case "GET /api/v1/statistics":
		fields = []string{"days", "timezone"}
	case "GET /api/v1/training/plans",
		"GET /api/v1/training/plans/:planID/changes",
		"GET /api/v1/materials/:materialID/exercises":
		fields = []string{"limit", "offset"}
	case "DELETE /api/v1/materials/:materialID/exercises/:exerciseID":
		fields = []string{"expected_version"}
	default:
		return false
	}
	values, err := url.ParseQuery(raw)
	if err != nil {
		return false
	}
	for field, occurrences := range values {
		if !slices.Contains(fields, field) || len(occurrences) != 1 ||
			!utf8.ValidString(occurrences[0]) || strings.ContainsFunc(occurrences[0], isControl) {
			return false
		}
	}
	return true
}

// RequestDeadlines bounds socket I/O even when a later middleware rejects the
// request before its body has been read.
func RequestDeadlines(c *gin.Context) {
	r := c.Request
	requestBudget, readBudget := 5*time.Second, 5*time.Second
	switch c.FullPath() {
	case "/api/v1/folders/import", "/api/v1/folders/import/validate",
		"/api/v1/folders/:folderID/materials/import", "/api/v1/folders/:folderID/materials/import/validate":
		// Keep the existing dedicated import allowances.
		requestBudget, readBudget = 5*time.Minute, time.Minute
	case "/api/v1/interview/seed/import":
		// The input is a small selector, while the repository imports up to the full bank.
		requestBudget = resourceregistry.ImportDeadline
	}
	ctx, cancel := context.WithTimeout(r.Context(), requestBudget)
	defer cancel()
	deadline, _ := ctx.Deadline()
	readDeadline := time.Now().Add(readBudget)
	if deadline.Before(readDeadline) {
		readDeadline = deadline
	}
	control := http.NewResponseController(c.Writer)
	_ = control.SetReadDeadline(readDeadline)
	_ = control.SetWriteDeadline(deadline)
	c.Request = r.WithContext(ctx)
	defer func() { c.Request = r }()
	c.Next()
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		_ = c.Error(ctx.Err())
		if !c.Writer.Written() {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "service_unavailable"})
		}
	}
}
