package httpmiddleware

import (
	"errors"
	"net/http"
	"strings"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/capacity"
	"github.com/gin-gonic/gin"
)

// PhysicalCapacity rejects known growth requests before identity lookup.
// Mutation transactions recheck, including routes that may write during a read.
func PhysicalCapacity(gate *capacity.Gate) gin.HandlerFunc {
	return func(c *gin.Context) {
		path, method := c.FullPath(), c.Request.Method
		if gate != nil && strings.HasPrefix(path, "/api/v1/") && growthRoute(method, path) &&
			writeCapacityError(c, gate.CheckGrowth()) {
			return
		}
		c.Next()
	}
}

func growthRoute(method, path string) bool {
	if method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions || signedReliefRoute(method, path) {
		return false
	}
	if method == http.MethodPost {
		switch path {
		case "/api/v1/auth/logout", "/api/v1/auth/browser/logout", "/api/v1/training/mock-interviews/preview",
			"/api/v1/folders/import/validate", "/api/v1/folders/:folderID/materials/import/validate":
			return false
		}
	}
	return true
}

func writeCapacityError(c *gin.Context, err error) bool {
	if !errors.Is(err, capacity.ErrUnavailable) {
		return false
	}
	c.Header("Retry-After", "5")
	c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "capacity_unavailable"})
	return true
}
