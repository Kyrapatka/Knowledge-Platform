package handler

import (
	"context"
	"net/http"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/service"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type AuthService interface {
	Register(
		ctx context.Context,
		input service.RegisterInput,
	) (service.AuthResult, error)

	Login(
		ctx context.Context,
		input service.LoginInput,
	) (service.AuthResult, error)

	Refresh(
		ctx context.Context,
		input service.RefreshInput,
	) (service.AuthResult, error)

	Logout(
		ctx context.Context,
		input service.LogoutInput,
	) error

	LogoutAll(
		ctx context.Context,
		userID uuid.UUID,
	) error
}

type Handler struct {
	service              AuthService
	browser              *BrowserSecurity
	passkeys             passkeyService
	passkeyLimits        gin.HandlerFunc
	recovery             passwordRecoveryService
	recoveryLimits       gin.HandlerFunc
	passwordChange       passwordChangeService
	passwordChangeLimits gin.HandlerFunc
}

func (h *Handler) UseBrowserSecurity(browser *BrowserSecurity) { h.browser = browser }

func (h *Handler) UsePasskeys(service passkeyService, limit gin.HandlerFunc) {
	h.passkeys, h.passkeyLimits = service, limit
}

func New(service AuthService) *Handler {
	if service == nil {
		panic("auth handler: service is nil")
	}

	return &Handler{
		service: service,
	}
}

func (h *Handler) RegisterPublicRoutes(
	router *gin.RouterGroup,
) {
	if h.browser == nil {
		router.GET("/csrf", func(c *gin.Context) {
			browserNoStore(c)
			c.JSON(http.StatusOK, gin.H{"transport": "bearer"})
		})
		router.POST("/register", h.Register)
		router.POST("/login", h.Login)
		router.POST("/refresh", h.Refresh)
		router.POST("/logout", h.Logout)
	} else {
		router.GET("/csrf", h.browser.csrf)
	}
	h.registerBrowserRoutes(router)
	if h.recovery != nil {
		router.POST("/browser/password-reset", h.resetPassword)
	}
}

func (h *Handler) RegisterProtectedRoutes(
	router *gin.RouterGroup,
) {
	router.POST("/logout-all", h.LogoutAll)
	router.GET("/browser/session", h.BrowserSession)
	router.GET("/capabilities", h.Capabilities)
	if h.browser != nil && h.passkeys != nil {
		h.registerPasskeyRoutes(router.Group("/passkeys", h.passkeyLimits))
	}
	if h.recovery != nil {
		router.POST("/browser/recovery-codes", h.recoveryLimits, h.generateRecoveryCodes)
	}
	if h.passwordChange != nil {
		router.POST("/browser/password-change", h.passwordChangeLimits, h.changePassword)
	}
}
