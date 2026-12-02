package importer

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"strings"

	authhandler "github.com/Kyrapatka/knowledge-platform/internal/auth/handler"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type ImportService interface {
	Validate(data []byte) Preview
	Import(ctx context.Context, ownerID uuid.UUID, data []byte) (Result, error)
}

type Handler struct {
	service ImportService
}

func NewHandler(service ImportService) *Handler {
	return &Handler{service: service}
}

func (h *Handler) Validate(c *gin.Context) {
	if _, ok := authenticatedUser(c); !ok {
		return
	}
	data, ok := readUpload(c)
	if !ok {
		return
	}
	preview := h.service.Validate(data)
	if !preview.Valid {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_folder_import", "message": firstError(preview), "validation": preview, "errors": preview.Errors})
		return
	}
	c.JSON(http.StatusOK, preview)
}

func (h *Handler) Import(c *gin.Context) {
	ownerID, ok := authenticatedUser(c)
	if !ok {
		return
	}
	data, ok := readUpload(c)
	if !ok {
		return
	}
	result, err := h.service.Import(c.Request.Context(), ownerID, data)
	if err != nil {
		if authhandler.WriteIdentityError(c, err) {
			return
		}
		var invalid *InvalidImportError
		if errors.As(err, &invalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid_folder_import", "message": firstError(invalid.Preview), "validation": invalid.Preview, "errors": invalid.Preview.Errors})
			return
		}
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "folder_import_failed", "message": "The folder could not be imported. No data was saved."})
		return
	}
	c.JSON(http.StatusCreated, result)
}

func authenticatedUser(c *gin.Context) (uuid.UUID, bool) {
	ownerID, ok := authhandler.UserIDFromContext(c)
	if !ok || ownerID == uuid.Nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return uuid.Nil, false
	}
	return ownerID, true
}

func readUpload(c *gin.Context) ([]byte, bool) {
	const maxBody = MaxFileSize + 64*1024
	request := c.Request
	if request.ContentLength > maxBody {
		return rejectUploadRead(c, &http.MaxBytesError{Limit: maxBody})
	}
	mediaType, params, err := mime.ParseMediaType(request.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/form-data" || len(params) != 1 || params["boundary"] == "" ||
		len(request.Header.Values("Content-Type")) != 1 || len(request.Header.Values("Content-Encoding")) != 0 {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "unsupported_media_type"})
		return nil, false
	}
	request.Body = http.MaxBytesReader(c.Writer, request.Body, maxBody)
	reader := multipart.NewReader(request.Body, params["boundary"])
	part, err := reader.NextRawPart()
	if err != nil {
		return rejectUploadRead(c, err)
	}
	if len(part.Header.Values("Content-Disposition")) != 1 || part.FormName() != "file" || part.FileName() == "" {
		c.JSON(http.StatusBadRequest, uploadError("Choose one JSON file to import."))
		return nil, false
	}
	if !strings.EqualFold(filepath.Ext(part.FileName()), ".json") {
		c.JSON(http.StatusBadRequest, uploadError("Only .json files are supported."))
		return nil, false
	}
	if !validFileMediaType(part) {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "unsupported_media_type"})
		return nil, false
	}
	data, err := io.ReadAll(io.LimitReader(part, MaxFileSize+1))
	if err != nil {
		return rejectUploadRead(c, err)
	}
	if len(data) > MaxFileSize {
		return rejectUploadRead(c, &http.MaxBytesError{Limit: MaxFileSize})
	}
	if _, err = reader.NextRawPart(); err == nil {
		c.JSON(http.StatusBadRequest, uploadError("Choose one JSON file to import."))
		return nil, false
	}
	if err != io.EOF {
		return rejectUploadRead(c, err)
	}
	// The multipart reader stops at the closing boundary. Count any remaining
	// bytes toward the request cap even when Content-Length was unavailable.
	if _, err = io.Copy(io.Discard, request.Body); err != nil {
		return rejectUploadRead(c, err)
	}
	return data, true
}

func validFileMediaType(part *multipart.Part) bool {
	if len(part.Header.Values("Content-Encoding")) != 0 || len(part.Header.Values("Content-Transfer-Encoding")) != 0 {
		return false
	}
	values := part.Header.Values("Content-Type")
	if len(values) == 0 {
		return true
	}
	mediaType, params, err := mime.ParseMediaType(values[0])
	return len(values) == 1 && err == nil &&
		(mediaType == "application/octet-stream" && len(params) == 0 ||
			mediaType == "application/json" && (len(params) == 0 || len(params) == 1 && strings.EqualFold(params["charset"], "utf-8")))
}

func rejectUploadRead(c *gin.Context, err error) ([]byte, bool) {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) || errors.Is(err, multipart.ErrMessageTooLarge) {
		c.JSON(http.StatusRequestEntityTooLarge, uploadError("The upload exceeds the size limit (10 MiB per file)."))
	} else {
		c.JSON(http.StatusBadRequest, uploadError("The file could not be read. Choose one JSON file to import."))
	}
	return nil, false
}

func uploadError(message string) gin.H {
	return gin.H{"error": "invalid_folder_import", "message": message, "errors": []FieldError{{Field: "file", Message: message}}}
}

func firstError(preview Preview) string {
	if len(preview.Errors) == 0 {
		return "The file cannot be imported."
	}
	error := preview.Errors[0]
	if error.Item > 0 {
		return fmt.Sprintf("Item %d: %s", error.Item, error.Message)
	}
	return error.Message
}
