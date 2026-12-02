package app

import (
	"bytes"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/config"
	"github.com/gin-gonic/gin"
	"github.com/goccy/go-yaml"
)

// The contract covers the routes registered across supported configurations.
func TestOpenAPICoversRegisteredRoutes(t *testing.T) {
	_, _, defaults, _ := identityFixture(t)
	_, _, withHTTPSAuth, _ := identityFixtureWithConfig(t, func(cfg *config.Config) {
		cfg.HTTPPublicOrigin = "https://knowledge.test"
		cfg.BrowserAuth = config.BrowserAuth{Mode: "cookie", PasskeysEnabled: true, RecoveryEnabled: true,
			RefreshKey: bytes.Repeat([]byte{1}, 32), CSRFKey: bytes.Repeat([]byte{2}, 32), RecoveryKey: bytes.Repeat([]byte{3}, 32),
			PasswordChangeEnabled: true}
	})
	raw, err := os.ReadFile("../../docs/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err = yaml.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	actual := map[string]bool{}
	param := regexp.MustCompile(`/:([A-Za-z][A-Za-z0-9_]*)`)
	for _, app := range []*App{defaults, withHTTPSAuth} {
		for _, route := range app.server.Handler.(*gin.Engine).Routes() {
			path := param.ReplaceAllString(route.Path, `/{${1}}`)
			method := strings.ToLower(route.Method)
			actual[method+" "+path] = true
			if _, ok := spec.Paths[path][method]; !ok {
				t.Errorf("undocumented route: %s %s", method, path)
			}
			if app == defaults && (path == "/api/v1/auth/passkeys" || strings.HasPrefix(path, "/api/v1/auth/passkeys/")) {
				t.Errorf("passkey route active by default: %s %s", method, path)
			}
			if app == defaults && (path == "/api/v1/auth/browser/recovery-codes" || path == "/api/v1/auth/browser/password-reset") {
				t.Errorf("password recovery route active by default: %s %s", method, path)
			}
			if app == defaults && path == "/api/v1/auth/browser/password-change" {
				t.Errorf("password change route active by default: %s %s", method, path)
			}
		}
	}
	for path, item := range spec.Paths {
		for method := range item {
			// Path-item metadata (notably shared parameters) is not an operation.
			if !isOpenAPIOperation(method) {
				continue
			}
			if !actual[method+" "+path] {
				t.Errorf("documented route does not exist: %s %s", method, path)
			}
		}
	}
}

func isOpenAPIOperation(method string) bool {
	switch method {
	case "get", "post", "put", "patch", "delete", "head", "options", "trace":
		return true
	}
	return false
}

func TestOpenAPIPathMetadataIsNotAnOperation(t *testing.T) {
	for _, key := range []string{"parameters", "summary", "description", "$ref", "servers", "x-owner"} {
		if isOpenAPIOperation(key) {
			t.Fatalf("path metadata %s treated as method", key)
		}
	}
	for _, key := range []string{"get", "post", "put", "patch", "delete", "head", "options", "trace"} {
		if !isOpenAPIOperation(key) {
			t.Fatalf("operation %s omitted", key)
		}
	}
}
