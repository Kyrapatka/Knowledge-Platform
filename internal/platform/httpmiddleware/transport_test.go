package httpmiddleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

type deadlineRecorder struct {
	*httptest.ResponseRecorder
	read, write time.Time
}

func (r *deadlineRecorder) SetReadDeadline(deadline time.Time) error {
	r.read = deadline
	return nil
}

func (r *deadlineRecorder) SetWriteDeadline(deadline time.Time) error {
	r.write = deadline
	return nil
}

func TestRequestDeadlinesPreserveDedicatedImportProfile(t *testing.T) {
	for _, tt := range []struct {
		path        string
		read, total time.Duration
	}{
		{"/api/v1/folders", 5 * time.Second, 5 * time.Second},
		{"/api/v1/folders/import", 60 * time.Second, 5 * time.Minute},
		{"/api/v1/folders/id/materials/import/validate", 60 * time.Second, 5 * time.Minute},
	} {
		t.Run(tt.path, func(t *testing.T) {
			writer := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
			router := gin.New()
			router.Use(RequestDeadlines)
			for _, pattern := range []string{"/api/v1/folders", "/api/v1/folders/import", "/api/v1/folders/:folderID/materials/import/validate"} {
				router.POST(pattern, func(c *gin.Context) {
					deadline, ok := c.Request.Context().Deadline()
					if !ok || !deadline.Equal(writer.write) {
						t.Error("context and socket response deadlines diverged")
					}
					c.Status(http.StatusNoContent)
				})
			}
			start := time.Now()
			router.ServeHTTP(writer, httptest.NewRequest(http.MethodPost, tt.path, nil))
			end := time.Now()
			if writer.Code != 204 || writer.read.Before(start.Add(tt.read)) || writer.read.After(end.Add(tt.read)) ||
				writer.write.Before(start.Add(tt.total)) || writer.write.After(end.Add(tt.total)) {
				t.Fatalf("status %d with read deadline %v and response deadline %v", writer.Code, writer.read.Sub(start), writer.write.Sub(start))
			}
		})
	}
}

func TestRequestDeadlinesInheritEarlierDeadline(t *testing.T) {
	parentDeadline := time.Now().Add(time.Second)
	ctx, cancel := context.WithDeadline(context.Background(), parentDeadline)
	defer cancel()
	router := gin.New()
	router.Use(RequestDeadlines)
	router.GET("/", func(c *gin.Context) {
		cancel()
		<-c.Request.Context().Done()
		if !errors.Is(c.Request.Context().Err(), context.Canceled) {
			t.Error("client cancellation did not reach the handler")
		}
		c.Status(http.StatusNoContent)
	})
	writer := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	request := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(ctx)
	router.ServeHTTP(writer, request)
	if writer.Code != 204 || !writer.read.Equal(parentDeadline) || !writer.write.Equal(parentDeadline) {
		t.Fatal("an earlier parent deadline was extended")
	}
}

func TestTransportAcceptsCanonicalTLSOriginThroughLocalProxy(t *testing.T) {
	const publicHost = "knowledge.test"
	policy, err := ProxyPolicy([]string{"127.0.0.1"}, "https://"+publicHost)
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	router.Use(RequestDeadlines, policy, TransportBoundary())
	router.GET("/api/v1/auth/csrf", func(c *gin.Context) {
		scheme, host := ActualOrigin(c)
		if scheme != "https" || host != publicHost {
			t.Errorf("unexpected forwarded origin %s://%s", scheme, host)
		}
		c.Status(http.StatusNoContent)
	})
	api := httptest.NewServer(router)
	defer api.Close()
	destination, err := url.Parse(api.URL)
	if err != nil {
		t.Fatal(err)
	}
	edge := httptest.NewTLSServer(&httputil.ReverseProxy{Rewrite: func(r *httputil.ProxyRequest) {
		r.SetURL(destination)
		r.SetXForwarded()
	}})
	defer edge.Close()

	for _, tt := range []struct {
		host string
		want int
	}{{publicHost, 204}, {"other.test", 403}} {
		req, err := http.NewRequest(http.MethodGet, edge.URL+"/api/v1/auth/csrf", nil)
		if err != nil {
			t.Fatal(err)
		}
		req.Host = tt.host
		response, err := edge.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		response.Body.Close()
		if response.StatusCode != tt.want || response.Header.Get("Cache-Control") != PrivateNoStore {
			t.Fatalf("host %s returned %d and cache policy %q", tt.host, response.StatusCode, response.Header.Get("Cache-Control"))
		}
		if tt.want == 204 && response.Header.Get("Strict-Transport-Security") != "max-age=31536000" {
			t.Fatal("proxy response missed canonical HTTPS policy")
		}
	}
}
