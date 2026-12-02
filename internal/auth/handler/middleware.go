package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const userIDContextKey = "user_id"

type AccessTokenParser interface {
	ParseAccessToken(
		ctx context.Context,
		token string,
	) (token.AccessTokenClaims, error)
}

func AuthMiddleware(
	parser AccessTokenParser,
) gin.HandlerFunc {
	if parser == nil {
		panic("auth middleware: token parser is nil")
	}

	return func(c *gin.Context) {
		c.Header("Cache-Control", httpmiddleware.PrivateNoStore)
		header := c.GetHeader("Authorization")

		if header == "" || len(c.Request.Header.Values("Authorization")) != 1 {
			denyAnonymous(c)
			return
		}

		const prefix = "Bearer "

		if !strings.HasPrefix(header, prefix) {
			denyAnonymous(c)
			return
		}

		tokenValue := strings.TrimSpace(
			strings.TrimPrefix(header, prefix),
		)

		if tokenValue == "" {
			denyAnonymous(c)
			return
		}

		claims, err := parser.ParseAccessToken(
			c.Request.Context(),
			tokenValue,
		)
		if writeAuthFailure(c, err) {
			setIdentity(c, claims)
			c.Next()
		}
	}
}

func UserIDFromContext(c *gin.Context) (uuid.UUID, bool) {
	value, exists := c.Get(userIDContextKey)
	if !exists {
		return uuid.Nil, false
	}

	userID, ok := value.(uuid.UUID)
	if !ok || userID == uuid.Nil {
		return uuid.Nil, false
	}

	return userID, true
}

func (b *BrowserSecurity) Authenticate(c *gin.Context) {
	browserNoStore(c)
	unsafe := c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead && c.Request.Method != http.MethodOptions
	if !b.trustedOrigin(c, unsafe) {
		browserDeny(c, http.StatusForbidden, "invalid_origin")
		return
	}
	value := b.extractAccess(c)
	if value == "" {
		denyAnonymous(c)
		return
	}
	claims, err := b.parser.ParseAccessToken(c.Request.Context(), value)
	if !writeAuthFailure(c, err) {
		return
	}
	if unsafe {
		if !b.checkCSRF(c, purposeWrite, sessionSubject(claims.SessionID.String(), claims.CredentialEpoch)) {
			browserDeny(c, http.StatusForbidden, "invalid_csrf")
			return
		}
		upload := c.FullPath() == "/api/v1/folders/import" || c.FullPath() == "/api/v1/folders/import/validate"
		if !browserCommandType(c, upload) {
			return
		}
	}
	setIdentity(c, claims)
	c.Next()
}

func denyAnonymous(c *gin.Context) {
	if !httpmiddleware.WriteRateLimit(c, auth.CheckActorAdmission(c.Request.Context(), uuid.Nil)) {
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
	}
}

func writeAuthFailure(c *gin.Context, err error) bool {
	if err == nil {
		return true
	}
	if WriteIdentityError(c, err) {
		return false
	}
	switch {
	case errors.Is(err, token.ErrAuthorityUnavailable):
		browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
	case errors.Is(err, token.ErrInvalidAccessToken):
		browserDeny(c, http.StatusUnauthorized, "unauthorized")
	default:
		browserDeny(c, http.StatusInternalServerError, "internal_error")
	}
	return false
}

func setIdentity(c *gin.Context, claims token.AccessTokenClaims) {
	c.Set(userIDContextKey, claims.UserID)
	if claims.SessionID != uuid.Nil {
		c.Request = c.Request.WithContext(auth.WithRequestSession(c.Request.Context(), auth.RequestSession{
			UserID: claims.UserID, SessionID: claims.SessionID, CredentialEpoch: claims.CredentialEpoch,
			AuthzRevision: claims.AuthzRevision, Roles: claims.Roles,
		}))
	}
}

// WriteIdentityError handles a transaction that could not verify current identity.
func WriteIdentityError(c *gin.Context, err error) bool {
	if httpmiddleware.WriteRateLimit(c, err) || httpmiddleware.WriteDatabaseBusy(c, err) {
		return true
	}
	switch {
	case errors.Is(err, auth.ErrSessionInactive):
		c.AbortWithStatusJSON(http.StatusUnauthorized, errorResponse{Error: "unauthorized"})
	case errors.Is(err, auth.ErrIdentityUnavailable):
		c.AbortWithStatusJSON(http.StatusServiceUnavailable, errorResponse{Error: "service_unavailable"})
	default:
		return false
	}
	return true
}
