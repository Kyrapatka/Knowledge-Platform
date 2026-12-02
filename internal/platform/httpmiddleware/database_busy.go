package httpmiddleware

import (
	"errors"
	"net/http"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/gin-gonic/gin"
)

func WriteDatabaseBusy(c *gin.Context, err error) bool {
	if writeCapacityError(c, err) {
		return true
	}
	if !errors.Is(err, resourceregistry.ErrBusy) && !errors.Is(err, database.ErrPoolBusy) {
		return false
	}
	c.Header("Retry-After", "1")
	c.JSON(http.StatusServiceUnavailable, gin.H{"error": "service_unavailable"})
	return true
}
