package httpmiddleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestBindJSONPreservesTypesAndRejectsInvalidRequests(t *testing.T) {
	type VersionFields struct {
		Version int64  `json:"version"`
		Owner   string `json:"-"`
	}
	type input struct {
		VersionFields
		Title  string             `json:"title"`
		Fields map[string]*string `json:"fields"`
	}

	for _, tc := range []struct {
		name        string
		body        string
		contentType string
		encoding    string
		chunked     bool
		want        int
	}{
		{"valid", `{"title":"\ud83d\ude42","version":9007199254740993,"fields":{"a":null,"A":"\\udc00"}}`, "application/json; charset=UTF-8", "", false, 204},
		{"unknown authority", `{"owner_id":"private-fixture"}`, "application/json", "", false, 400},
		{"excluded embedded field", `{"Owner":"private-fixture"}`, "application/json", "", false, 400},
		{"case folded", `{"Title":"private-fixture"}`, "application/json", "", false, 400},
		{"null string", `{"title":null}`, "application/json", "", false, 400},
		{"number overflow", `{"version":9223372036854775808}`, "application/json", "", false, 400},
		{"number fraction", `{"version":1.5}`, "application/json", "", false, 400},
		{"wrong charset", `{}`, "application/json; charset=utf-16", "", false, 415},
		{"unknown parameter", `{}`, "application/json; profile=x", "", false, 415},
		{"missing type", `{}`, "", "", false, 415},
		{"compressed", `{}`, "application/json", "gzip", false, 415},
		{"known oversize", strings.Repeat(" ", 129), "application/json", "", false, 413},
		{"chunked oversize", strings.Repeat(" ", 129), "application/json", "", true, 413},
	} {
		t.Run(tc.name, func(t *testing.T) {
			router := gin.New()
			router.POST("/", func(c *gin.Context) {
				var value input
				if BindJSON(c, &value, 128) {
					if value.Title != "🙂" || value.Version != 9007199254740993 ||
						len(value.Fields) != 2 || value.Fields["a"] != nil || value.Fields["A"] == nil {
						t.Errorf("decoded values changed: %+v", value)
					}
					c.Status(http.StatusNoContent)
				}
			})
			request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(tc.body))
			if tc.contentType != "" {
				request.Header.Set("Content-Type", tc.contentType)
			}
			if tc.encoding != "" {
				request.Header.Set("Content-Encoding", tc.encoding)
			}
			if tc.chunked {
				request.ContentLength = -1
			}
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != tc.want || strings.Contains(response.Body.String(), "private-fixture") {
				t.Fatalf("response %d %q, want %d without request data", response.Code, response.Body, tc.want)
			}
		})
	}
}
