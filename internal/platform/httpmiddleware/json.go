package httpmiddleware

import (
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/strictjson"
	"github.com/gin-gonic/gin"
)

const (
	MetadataJSONBytes = 64 << 10
	CommandJSONBytes  = 512 << 10
)

// BindJSON reads a single object into a pointer to a DTO with explicit JSON tags.
func BindJSON(c *gin.Context, target any, maxBytes int64) bool {
	return bindJSON(c, target, maxBytes, 64)
}

func BindImportJSON(c *gin.Context, target any, maxBytes int64) bool {
	return bindJSON(c, target, maxBytes, 32)
}

func bindJSON(c *gin.Context, target any, maxBytes int64, maxDepth int) bool {
	if c.Request.ContentLength > maxBytes {
		c.AbortWithStatusJSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request_too_large"})
		return false
	}
	headers := c.Request.Header
	contentType, params, typeErr := mime.ParseMediaType(headers.Get("Content-Type"))
	if len(headers.Values("Content-Type")) > 1 || len(headers.Values("Content-Encoding")) != 0 ||
		(c.Request.ContentLength != 0 && (typeErr != nil || contentType != "application/json" ||
			(len(params) != 0 && (len(params) != 1 || !strings.EqualFold(params["charset"], "utf-8"))))) {
		c.AbortWithStatusJSON(http.StatusUnsupportedMediaType, gin.H{"error": "unsupported_media_type"})
		return false
	}

	body := http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
	data, err := io.ReadAll(body)
	var oversized *http.MaxBytesError
	if errors.As(err, &oversized) {
		c.AbortWithStatusJSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request_too_large"})
		return false
	}
	if err != nil || !strictjson.DecodeObject(data, target, maxDepth) {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "invalid_request"})
		return false
	}
	return true
}
