package handler

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/gin-gonic/gin"
)

type passkeyService interface {
	Status(context.Context) (passkey.Status, error)
	BeginEnrollment(context.Context, string) (json.RawMessage, error)
	CompleteEnrollment(context.Context, []byte) ([]byte, error)
	BeginElevation(context.Context) (json.RawMessage, error)
	CompleteElevation(context.Context, []byte) (time.Time, error)
	RevokeCredential(context.Context, []byte) error
}

func (h *Handler) registerPasskeyRoutes(router *gin.RouterGroup) {
	router.Use(func(c *gin.Context) {
		if c.Request.URL.RawQuery != "" || c.Request.URL.ForceQuery {
			browserDeny(c, http.StatusBadRequest, "invalid_request")
			return
		}
		c.Next()
	})
	router.GET("", h.passkeyStatus)
	router.POST("/enrollment/options", h.passkeyEnrollmentOptions)
	router.POST("/enrollment/verify", h.verifyPasskeyEnrollment)
	router.POST("/elevation/options", h.passkeyElevationOptions)
	router.POST("/elevation/verify", h.verifyPasskeyElevation)
	router.DELETE("/credentials/:credential", h.revokePasskey)
}

func (h *Handler) passkeyStatus(c *gin.Context) {
	status, err := h.passkeys.Status(c.Request.Context())
	if err != nil {
		writePasskeyError(c, err)
		return
	}
	type key struct {
		ID             string     `json:"id"`
		CreatedAt      time.Time  `json:"created_at"`
		LastAssertedAt *time.Time `json:"last_asserted_at,omitempty"`
		RequiresReview bool       `json:"requires_review"`
	}
	keys := make([]key, 0, len(status.Credentials))
	for _, value := range status.Credentials {
		keys = append(keys, key{base64.RawURLEncoding.EncodeToString(value.ID), value.CreatedAt,
			value.LastAssertedAt, value.RequiresReview})
	}
	c.JSON(http.StatusOK, gin.H{"session_id": status.SessionID, "required_keys": status.RequiredKeys, "credentials": keys})
}

func (h *Handler) passkeyEnrollmentOptions(c *gin.Context) {
	var request struct {
		Password string `json:"password"`
	}
	if !bindCredentials(c, &request) {
		return
	}
	if request.Password == "" {
		browserDeny(c, http.StatusBadRequest, "invalid_request")
		return
	}
	options, err := h.passkeys.BeginEnrollment(c.Request.Context(), request.Password)
	if err != nil {
		writePasskeyError(c, err)
		return
	}
	c.Data(http.StatusOK, "application/json", options)
}

func (h *Handler) verifyPasskeyEnrollment(c *gin.Context) {
	body, ok := readPasskeyBody(c)
	if !ok {
		return
	}
	id, err := h.passkeys.CompleteEnrollment(c.Request.Context(), body)
	if err != nil {
		writePasskeyError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"credential_id": base64.RawURLEncoding.EncodeToString(id)})
}

func (h *Handler) passkeyElevationOptions(c *gin.Context) {
	if !requireEmptyPasskeyBody(c) {
		return
	}
	options, err := h.passkeys.BeginElevation(c.Request.Context())
	if err != nil {
		writePasskeyError(c, err)
		return
	}
	c.Data(http.StatusOK, "application/json", options)
}

func (h *Handler) verifyPasskeyElevation(c *gin.Context) {
	body, ok := readPasskeyBody(c)
	if !ok {
		return
	}
	until, err := h.passkeys.CompleteElevation(c.Request.Context(), body)
	if err != nil {
		writePasskeyError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"expires_at": until})
}

func (h *Handler) revokePasskey(c *gin.Context) {
	if !requireEmptyPasskeyBody(c) {
		return
	}
	encoded := c.Param("credential")
	if len(encoded) > base64.RawURLEncoding.EncodedLen(1023) {
		browserDeny(c, http.StatusNotFound, "passkey_not_found")
		return
	}
	id, err := base64.RawURLEncoding.Strict().DecodeString(encoded)
	if err != nil || len(id) == 0 || encoded != base64.RawURLEncoding.EncodeToString(id) {
		browserDeny(c, http.StatusNotFound, "passkey_not_found")
		return
	}
	if err := h.passkeys.RevokeCredential(c.Request.Context(), id); err != nil {
		writePasskeyError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func readPasskeyBody(c *gin.Context) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, passkey.MaxResponseBytes))
	var oversized *http.MaxBytesError
	switch {
	case errors.As(err, &oversized):
		browserDeny(c, http.StatusRequestEntityTooLarge, "request_too_large")
	case err != nil || len(body) == 0:
		browserDeny(c, http.StatusBadRequest, "invalid_request")
	default:
		return body, true
	}
	return nil, false
}

func requireEmptyPasskeyBody(c *gin.Context) bool {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 1))
	if err != nil || len(body) != 0 {
		browserDeny(c, http.StatusBadRequest, "invalid_request")
		return false
	}
	return true
}

func writePasskeyError(c *gin.Context, err error) {
	if WriteIdentityError(c, err) {
		return
	}
	switch {
	case errors.Is(err, passkey.ErrPassword):
		browserDeny(c, http.StatusForbidden, "password_verification_failed")
	case errors.Is(err, passkey.ErrUnavailable):
		browserDeny(c, http.StatusForbidden, "passkey_unavailable")
	case errors.Is(err, passkey.ErrInvalidProof):
		browserDeny(c, http.StatusForbidden, "invalid_passkey_proof")
	case errors.Is(err, passkey.ErrElevationRequired):
		browserDeny(c, http.StatusForbidden, "passkey_elevation_required")
	case errors.Is(err, passkey.ErrCounterReview):
		browserDeny(c, http.StatusForbidden, "passkey_review_required")
	case errors.Is(err, passkey.ErrCredentialConflict):
		browserDeny(c, http.StatusConflict, "passkey_conflict")
	case errors.Is(err, passkey.ErrCredentialNotFound):
		browserDeny(c, http.StatusNotFound, "passkey_not_found")
	case errors.Is(err, passkey.ErrChallengeLimit):
		c.Header("Retry-After", strconv.Itoa(int(passkey.ChallengeTTL/time.Second)))
		browserDeny(c, http.StatusTooManyRequests, "rate_limited")
	default:
		browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
	}
}
