package handler

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/service"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/gin-gonic/gin"
)

const browserRefreshCookie = "kp_refresh"
const browserCookiePathKey = "auth.browser.cookie_path"

type browserAuthResponse struct {
	User        userResponse `json:"user"`
	AccessToken string       `json:"access_token"`
	ExpiresAt   time.Time    `json:"expires_at"`
}

type browserRefresher interface {
	RefreshBrowser(context.Context, service.RefreshInput) (service.AuthResult, error)
}

func (h *Handler) registerBrowserRoutes(router *gin.RouterGroup) {
	group := router.Group("/browser")

	group.Use(func(c *gin.Context) {
		c.Header("Cache-Control", httpmiddleware.PrivateNoStore)
		c.Header("Pragma", "no-cache")
		if h.browser != nil {
			c.Next()
			return
		}

		origin, err := url.Parse(c.GetHeader("Origin"))

		scheme, host := httpmiddleware.ActualOrigin(c)

		if err != nil ||
			origin.Scheme != scheme ||
			!strings.EqualFold(origin.Host, host) ||
			origin.User != nil ||
			origin.Path != "" ||
			origin.RawQuery != "" ||
			origin.Fragment != "" {

			c.AbortWithStatusJSON(
				http.StatusForbidden,
				errorResponse{Error: "invalid_origin"},
			)

			return
		}

		c.Set(browserCookiePathKey, group.BasePath())

		c.Next()
	})

	group.POST("/login", h.BrowserLogin)
	group.POST("/register", h.BrowserRegister)
	group.POST("/refresh", h.BrowserRefresh)
	group.POST("/logout", h.BrowserLogout)
}

func (h *Handler) BrowserLogin(c *gin.Context) {
	var request loginRequest
	if h.browser != nil && !h.browser.authorizeAuthAction(c, purposeLogin) {
		return
	}

	if !bindCredentials(c, &request) {
		return
	}

	result, err := h.service.Login(
		c.Request.Context(),
		service.LoginInput{
			Nickname:  request.Nickname,
			Password:  request.Password,
			UserAgent: c.Request.UserAgent(),
			IPAddress: clientIPAddress(c),
		},
	)

	if err != nil {
		browserError(c, err)
		return
	}

	h.writeBrowserAuth(
		c,
		http.StatusOK,
		result,
	)
}

func (h *Handler) BrowserRegister(c *gin.Context) {
	var request registerRequest
	if h.browser != nil && !h.browser.authorizeAuthAction(c, purposeRegister) {
		return
	}

	if !bindCredentials(c, &request) {
		return
	}

	result, err := h.service.Register(
		c.Request.Context(),
		service.RegisterInput{
			Nickname:  request.Nickname,
			Password:  request.Password,
			UserAgent: c.Request.UserAgent(),
			IPAddress: clientIPAddress(c),
		},
	)

	if err != nil {
		browserError(c, err)
		return
	}

	h.writeBrowserAuth(
		c,
		http.StatusCreated,
		result,
	)
}

func (h *Handler) BrowserRefresh(c *gin.Context) {
	if h.browser != nil && !h.browser.authorizeAuthAction(c, purposeRefresh) {
		return
	}
	value, err := c.Cookie(h.refreshCookieName())

	if err != nil || value == "" {
		c.JSON(
			http.StatusUnauthorized,
			errorResponse{Error: "invalid_refresh_token"},
		)

		return
	}

	refresher, ok := h.service.(browserRefresher)

	if !ok {
		c.JSON(
			http.StatusServiceUnavailable,
			errorResponse{Error: "browser_auth_unavailable"},
		)

		return
	}

	result, err := refresher.RefreshBrowser(
		c.Request.Context(),
		service.RefreshInput{
			RefreshToken: value,
		},
	)

	if err != nil {
		browserError(c, err)
		return
	}

	h.writeBrowserAuth(
		c,
		http.StatusOK,
		result,
	)
}

func (h *Handler) BrowserLogout(c *gin.Context) {
	if h.browser != nil && !h.browser.authorizeAuthAction(c, purposeLogout) {
		return
	}
	value, err := c.Cookie(h.refreshCookieName())

	if err == nil && value != "" {
		err = h.service.Logout(
			c.Request.Context(),
			service.LogoutInput{
				RefreshToken: value,
			},
		)

		if err != nil &&
			!errors.Is(err, service.ErrInvalidRefreshToken) {

			browserError(c, err)
			return
		}
	}

	if h.browser != nil {
		h.browser.clearCookies(c)
		c.Status(http.StatusNoContent)
		return
	}
	http.SetCookie(
		c.Writer,
		&http.Cookie{
			Name:     browserRefreshCookie,
			Value:    "",
			Path:     c.GetString(browserCookiePathKey),
			MaxAge:   -1,
			Expires:  time.Unix(1, 0),
			HttpOnly: true,
			Secure:   requestIsHTTPS(c),
			SameSite: http.SameSiteLaxMode,
		},
	)

	c.Status(http.StatusNoContent)
}

func (h *Handler) refreshCookieName() string {
	if h.browser != nil {
		return h.browser.refreshCookie
	}
	return browserRefreshCookie
}

func (h *Handler) writeBrowserAuth(
	c *gin.Context,
	status int,
	result service.AuthResult,
) {
	if b := h.browser; b != nil {
		browserNoStore(c)
		b.setCookie(c, b.accessCookie, result.AccessToken, result.ExpiresAt)
		b.setCookie(c, b.refreshCookie, result.RefreshToken, result.RefreshExpiresAt)
		response := gin.H{
			"user":       userResponse{ID: result.User.ID, Nickname: result.User.Nickname, Status: string(result.User.Status)},
			"expires_at": result.ExpiresAt,
		}
		if result.PasswordUpdateRecommended {
			response["password_update_recommended"] = true
		}
		c.JSON(status, response)
		return
	}
	cookie := &http.Cookie{
		Name:     browserRefreshCookie,
		Value:    result.RefreshToken,
		Path:     c.GetString(browserCookiePathKey),
		HttpOnly: true,
		Secure:   requestIsHTTPS(c),
		SameSite: http.SameSiteLaxMode,
	}

	if !result.RefreshExpiresAt.IsZero() {
		cookie.Expires = result.RefreshExpiresAt

		cookie.MaxAge = max(
			1,
			int(time.Until(result.RefreshExpiresAt).Seconds()),
		)
	}

	http.SetCookie(
		c.Writer,
		cookie,
	)

	c.JSON(
		status,
		browserAuthResponse{
			User: userResponse{
				ID:       result.User.ID,
				Nickname: result.User.Nickname,
				Status:   string(result.User.Status),
			},
			AccessToken: result.AccessToken,
			ExpiresAt:   result.ExpiresAt,
		},
	)
}

func requestIsHTTPS(c *gin.Context) bool {
	scheme, _ := httpmiddleware.ActualOrigin(c)
	return scheme == "https"
}

func browserError(c *gin.Context, err error) {
	if WriteIdentityError(c, err) {
		return
	}
	status := http.StatusInternalServerError
	code := "internal_error"

	switch {
	case errors.Is(err, auth.ErrRefreshConflict):
		status = http.StatusConflict
		code = "refresh_conflict"
	case errors.Is(err, auth.ErrSessionLimit):
		status = http.StatusConflict
		code = "session_limit"

	case errors.Is(err, service.ErrInvalidCredentials):
		status = http.StatusUnauthorized
		code = "invalid_credentials"

	case errors.Is(err, service.ErrInvalidRefreshToken):
		status = http.StatusUnauthorized
		code = "invalid_refresh_token"

	case errors.Is(err, service.ErrSessionExpired):
		status = http.StatusUnauthorized
		code = "session_expired"

	case errors.Is(err, service.ErrUserBlocked):
		status = http.StatusForbidden
		code = "user_blocked"

	case errors.Is(err, service.ErrInvalidNickname):
		status = http.StatusBadRequest
		code = "invalid_nickname"

	case errors.Is(err, service.ErrInvalidPassword):
		status = http.StatusBadRequest
		code = "invalid_password"

	case errors.Is(err, service.ErrPasswordBlocklisted):
		status = http.StatusBadRequest
		code = "password_blocklisted"

	case errors.Is(err, service.ErrNicknameTaken):
		status = http.StatusConflict
		code = "nickname_taken"
	}

	c.JSON(
		status,
		errorResponse{
			Error: code,
		},
	)
}

// migrate -path migrations -database "hell" up
