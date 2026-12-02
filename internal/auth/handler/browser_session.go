package handler

import (
	"context"
	"errors"
	"net/http"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (h *Handler) Capabilities(c *gin.Context) {
	principal, ok := auth.RequestSessionFrom(c.Request.Context())
	if !ok || principal.UserID == uuid.Nil || principal.SessionID == uuid.Nil {
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"authz_revision": principal.AuthzRevision,
		"eligible":       principal.Roles.Capabilities(),
	})
}

func (h *Handler) BrowserSession(c *gin.Context) {
	id, ok := UserIDFromContext(c)
	if !ok {
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
		return
	}
	reader, ok := h.service.(interface {
		CurrentUser(context.Context, uuid.UUID) (model.User, error)
	})
	if !ok {
		browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
		return
	}
	user, err := reader.CurrentUser(c.Request.Context(), id)
	if errors.Is(err, auth.ErrUserNotFound) {
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
		return
	}
	if err != nil {
		browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
		return
	}
	if user.Status != model.UserStatusActive {
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": userResponse{ID: user.ID, Nickname: user.Nickname, Status: string(user.Status)}})
}
