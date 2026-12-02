package materialimport

import (
	"context"
	"errors"
	auth "github.com/Kyrapatka/knowledge-platform/internal/auth/handler"
	folder "github.com/Kyrapatka/knowledge-platform/internal/core/folder"
	material "github.com/Kyrapatka/knowledge-platform/internal/core/material"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ImportService interface {
	Validate(context.Context, uuid.UUID, uuid.UUID, Request) (Result, error)
	Import(context.Context, uuid.UUID, uuid.UUID, Request) (Result, error)
}
type Handler struct{ service ImportService }

func NewHandler(s ImportService) *Handler { return &Handler{s} }
func (h *Handler) RegisterRoutes(api *gin.RouterGroup) {
	api.POST("/folders/:folderID/materials/import/validate", h.validate)
	api.POST("/folders/:folderID/materials/import", h.commit)
}
func (h *Handler) validate(c *gin.Context) { h.handle(c, false) }
func (h *Handler) commit(c *gin.Context)   { h.handle(c, true) }

func (h *Handler) handle(c *gin.Context, commit bool) {
	user, ok := auth.UserIDFromContext(c)
	if !ok {
		c.JSON(401, gin.H{"error": "unauthorized"})
		return
	}
	folderID, err := uuid.Parse(c.Param("folderID"))
	if err != nil || folderID == uuid.Nil {
		c.JSON(400, gin.H{"error": "invalid_folder_id"})
		return
	}
	var req Request
	if !httpmiddleware.BindImportJSON(c, &req, MaxBody) {
		return
	}
	var result Result
	if commit {
		result, err = h.service.Import(c.Request.Context(), user, folderID, req)
	} else {
		result, err = h.service.Validate(c.Request.Context(), user, folderID, req)
	}
	if auth.WriteIdentityError(c, err) {
		return
	}
	var invalid *ValidationError
	switch {
	case err == nil:
		c.JSON(200, result)
	case errors.As(err, &invalid):
		c.JSON(422, gin.H{"error": "invalid_material_import", "message": err.Error(), "result": invalid.Result})
	case errors.Is(err, ErrConflict):
		c.JSON(409, gin.H{"error": "import_command_conflict", "message": err.Error()})
	case errors.Is(err, ErrInvalid):
		c.JSON(400, gin.H{"error": "invalid_material_import", "message": err.Error()})
	case errors.Is(err, gorm.ErrRecordNotFound) || errors.Is(err, folder.ErrNotFound) || errors.Is(err, material.ErrFolderNotFound):
		c.JSON(404, gin.H{"error": "folder_not_found"})
	default:
		c.Error(err)
		c.JSON(500, gin.H{"error": "internal_error"})
	}
}
