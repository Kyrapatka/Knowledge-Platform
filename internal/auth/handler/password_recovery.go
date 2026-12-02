package handler

import (
	"context"
	"errors"
	"net/http"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/service"
	"github.com/gin-gonic/gin"
)

type passwordRecoveryService interface {
	GenerateRecoveryCodes(context.Context, string) ([]string, error)
	ResetPassword(context.Context, string, string) error
}

type passwordChangeService interface {
	ChangePassword(context.Context, string, string) error
}

func (h *Handler) UsePasswordChange(change passwordChangeService, limit gin.HandlerFunc) {
	h.passwordChange, h.passwordChangeLimits = change, limit
	h.browser.passwordChange = true
}

func (h *Handler) changePassword(c *gin.Context) {
	var input struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if !bindCredentials(c, &input) {
		return
	}
	err := h.passwordChange.ChangePassword(c.Request.Context(), input.CurrentPassword, input.NewPassword)
	switch {
	case errors.Is(err, passkey.ErrElevationRequired):
		browserDeny(c, http.StatusForbidden, "password_change_requires_passkey")
		return
	case errors.Is(err, repository.ErrPasswordChangeConflict):
		browserDeny(c, http.StatusConflict, "password_change_conflict")
		return
	case err != nil:
		browserError(c, err)
		return
	}
	h.browser.clearCookies(c)
	c.Status(http.StatusNoContent)
}

func (h *Handler) UsePasswordRecovery(recovery passwordRecoveryService, limit gin.HandlerFunc) {
	h.recovery, h.recoveryLimits = recovery, limit
	h.browser.passwordRecovery = true
}

func (h *Handler) generateRecoveryCodes(c *gin.Context) {
	browserNoStore(c)
	var input struct {
		Password string `json:"password"`
	}
	if !bindCredentials(c, &input) {
		return
	}
	codes, err := h.recovery.GenerateRecoveryCodes(c.Request.Context(), input.Password)
	if errors.Is(err, repository.ErrRecoveryUnavailable) {
		browserDeny(c, http.StatusForbidden, "recovery_unavailable")
		return
	}
	if err != nil {
		browserError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"codes": codes})
}

func (h *Handler) resetPassword(c *gin.Context) {
	if !h.browser.authorizeAuthAction(c, purposePasswordReset) {
		return
	}
	var input struct {
		Code        string `json:"code"`
		NewPassword string `json:"new_password"`
	}
	if !bindCredentials(c, &input) {
		return
	}
	err := h.recovery.ResetPassword(c.Request.Context(), input.Code, input.NewPassword)
	if errors.Is(err, repository.ErrInvalidRecoveryCode) {
		browserDeny(c, http.StatusUnauthorized, "invalid_recovery_code")
		return
	}
	if err != nil {
		browserError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

var _ passwordRecoveryService = (*service.Service)(nil)
var _ passwordChangeService = (*service.Service)(nil)
