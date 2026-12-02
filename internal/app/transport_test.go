package app

import (
	"crypto/tls"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/config"
)

func appRequest(method, target string, body io.Reader) *http.Request {
	r := httptest.NewRequest(method, target, body)
	if !r.URL.IsAbs() {
		r.Host = "localhost"
		return r
	}
	r.RequestURI = r.URL.RequestURI()
	r.URL.Scheme = ""
	r.URL.Host = ""
	return r
}

func TestTransportBoundariesOnRegisteredRoutes(t *testing.T) {
	const origin = "https://knowledge.test"
	ctx, _, application, _ := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = origin
		cfg.HTTPTrustedProxies = []string{"192.0.2.10"}
	})
	type testCase struct {
		name   string
		method string
		path   string
		change func(*http.Request)
		want   int
	}
	const path = "/api/v1/auth/csrf"
	const query = "/api/v1/training/plans"
	tests := []testCase{
		{"canonical discovery", http.MethodGet, path, nil, 200},
		{"valid query then authentication", http.MethodGet, query + "?limit=10&offset=0", nil, 401},
		{"unknown parameter", http.MethodGet, query + "?unused=fixture", nil, 400},
		{"duplicate scalar", http.MethodGet, query + "?limit=10&limit=10", nil, 400},
		{"percent encoded duplicate", http.MethodGet, query + "?limit=10&%6cimit=10", nil, 400},
		{"invalid encoding", http.MethodGet, query + "?limit=%zz", nil, 400},
		{"invalid UTF-8", http.MethodGet, query + "?limit=%FF", nil, 400},
		{"control in query", http.MethodGet, query + "?limit=%00", nil, 400},
		{"no query on mutations", http.MethodPost, "/api/v1/folders?unused=fixture", nil, 400},
		{"bounded URL", http.MethodGet, query + "?limit=" + strings.Repeat("x", 8192), nil, 414},
		{"bounded headers", http.MethodGet, path, func(r *http.Request) {
			r.Header.Set("X-Test", strings.Repeat("x", 16384))
		}, 431},
		{"foreign preflight", http.MethodOptions, "/api/v1/folders", func(r *http.Request) {
			r.Header.Set("Origin", "https://other.test")
			r.Header.Set("Access-Control-Request-Method", http.MethodPost)
		}, 403},
		{"unexpected host", http.MethodGet, path, func(r *http.Request) {
			r.Host = "other.test"
			r.Header.Set("Origin", origin)
		}, 403},
		{"absolute target", http.MethodGet, path, func(r *http.Request) {
			r.RequestURI = origin + path
		}, 400},
		{"unregistered trailing slash", http.MethodGet, path + "/", nil, 404},
		{"forwarded values from an untrusted peer", http.MethodGet, path, func(r *http.Request) {
			r.TLS = nil
			r.Host = "internal.test"
			r.Header.Set("X-Forwarded-Host", "knowledge.test")
			r.Header.Set("X-Forwarded-Proto", "https")
		}, 403},
		{"trusted immediate proxy", http.MethodGet, path, func(r *http.Request) {
			r.TLS = nil
			r.Host = "internal.test"
			r.RemoteAddr = "192.0.2.10:12345"
			r.Header.Set("X-Forwarded-Host", "knowledge.test")
			r.Header.Set("X-Forwarded-Proto", "https")
			r.Header.Set("X-Forwarded-For", "192.0.2.35")
		}, 200},
		{"ambiguous trusted proxy metadata", http.MethodGet, path, func(r *http.Request) {
			r.RemoteAddr = "192.0.2.10:12345"
			r.Header.Set("X-Forwarded-Host", "knowledge.test, internal.test")
		}, 403},
		{"loopback readiness", http.MethodGet, "/ready", func(r *http.Request) {
			r.TLS = nil
			r.Host = "127.0.0.1:8080"
			r.RemoteAddr = "127.0.0.1:12345"
		}, 200},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := appRequest(tc.method, origin+tc.path, nil).WithContext(ctx)
			if tc.change != nil {
				tc.change(r)
			}
			w := httptest.NewRecorder()
			application.server.Handler.ServeHTTP(w, r)
			if w.Code != tc.want {
				t.Fatalf("status %d, want %d", w.Code, tc.want)
			}
			if w.Header().Get("Referrer-Policy") != "no-referrer" || w.Header().Get("X-Content-Type-Options") != "nosniff" ||
				w.Header().Get("X-Frame-Options") != "DENY" || w.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Fatalf("missing response protection: %v", w.Header())
			}
			if strings.HasPrefix(tc.path, "/api/") && w.Header().Get("Cache-Control") != "private, no-store" {
				t.Fatalf("API response cache policy was %q", w.Header().Get("Cache-Control"))
			}
			if (tc.name == "canonical discovery" || tc.name == "trusted immediate proxy") &&
				w.Header().Get("Strict-Transport-Security") != "max-age=31536000" {
				t.Fatal("canonical HTTPS response missed HSTS")
			}
			if strings.Contains(w.Body.String(), "fixture") || strings.Contains(w.Body.String(), origin) {
				t.Fatal("response contained raw request data")
			}
		})
	}

	if application.server.MaxHeaderBytes != 16<<10 || application.server.WriteTimeout != 0 ||
		application.server.TLSConfig == nil || application.server.TLSConfig.MinVersion != tls.VersionTLS12 {
		t.Fatal("unexpected server transport configuration")
	}
}
