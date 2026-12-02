package interview

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestReadRejectsMalformedImports(t *testing.T) {
	for _, tc := range []struct {
		body string
		want int
	}{
		{`{"domains":[],"unknown":true}`, http.StatusBadRequest},
		{`{"domains":[]} {}`, http.StatusBadRequest},
		{"{\"domains\":[\"\xff\"]}", http.StatusBadRequest},
		{strings.Repeat(" ", 512<<10) + `{"domains":[]}`, http.StatusRequestEntityTooLarge},
	} {
		r := gin.New()
		r.POST("/", func(c *gin.Context) {
			var value struct {
				Domains []string `json:"domains"`
			}
			if read(c, &value) {
				c.Status(204)
			}
		})
		w := httptest.NewRecorder()
		request := httptest.NewRequest("POST", "/", strings.NewReader(tc.body))
		request.Header.Set("Content-Type", "application/json")
		r.ServeHTTP(w, request)
		if w.Code != tc.want {
			t.Fatalf("invalid import: status %d, want %d", w.Code, tc.want)
		}
	}
}
