package handler

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/httpmiddleware"
	"github.com/gin-gonic/gin"
)

const (
	purposeWrite         = "write"
	purposeLogin         = "login"
	purposeRegister      = "register"
	purposePasswordReset = "password_reset"
	purposeRefresh       = "refresh"
	purposeLogout        = "logout"
	preauthTTL           = 10 * time.Minute
	maxPreauth           = 10000
)

type refreshLookup interface {
	LookupManagedRefresh(context.Context, string) (repository.ManagedRefreshSession, error)
}

type preauthAttempt struct {
	purpose string
	expires time.Time
}

type BrowserSecurity struct {
	origin                                     string
	secure                                     bool
	key                                        []byte
	accessCookie, refreshCookie, preauthCookie string
	parser                                     AccessTokenParser
	refresh                                    refreshLookup
	passwordRecovery                           bool
	passwordChange                             bool
	mu                                         sync.Mutex
	preauth                                    map[string]preauthAttempt
	sweepAt                                    time.Time
}

func NewBrowserSecurity(origin string, key []byte, parser AccessTokenParser, refresh refreshLookup) *BrowserSecurity {
	b := &BrowserSecurity{origin: origin, secure: strings.HasPrefix(origin, "https://"), key: append([]byte(nil), key...),
		parser: parser, refresh: refresh, preauth: make(map[string]preauthAttempt)}
	prefix := "__Host-kp_"
	if !b.secure {
		prefix = "kp_local_"
	}
	b.accessCookie, b.refreshCookie, b.preauthCookie = prefix+"access", prefix+"refresh", prefix+"preauth"
	return b
}

func browserNoStore(c *gin.Context) { c.Header("Cache-Control", httpmiddleware.PrivateNoStore) }

func browserDeny(c *gin.Context, status int, code string) {
	c.AbortWithStatusJSON(status, errorResponse{Error: code})
}

func (b *BrowserSecurity) trustedOrigin(c *gin.Context, unsafe bool) bool {
	scheme, host := httpmiddleware.ActualOrigin(c)
	if scheme+"://"+strings.ToLower(host) != b.origin || len(c.Request.Header.Values("Origin")) > 1 ||
		len(c.Request.Header.Values("Referer")) > 1 || len(c.Request.Header.Values("Sec-Fetch-Site")) > 1 {
		return false
	}
	if site := c.GetHeader("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
		return false
	}
	if origins := c.Request.Header.Values("Origin"); len(origins) == 1 {
		return origins[0] == b.origin
	}
	if referer := c.GetHeader("Referer"); referer != "" {
		u, err := url.Parse(referer)
		return err == nil && u.User == nil && u.Scheme+"://"+strings.ToLower(u.Host) == b.origin && (!unsafe || b.secure)
	}
	return !unsafe
}

func exactCookie(r *http.Request, name string) string {
	value := ""
	count := 0
	for _, cookie := range r.Cookies() {
		if cookie.Name == name {
			value = cookie.Value
			count++
		}
	}
	if count != 1 {
		return ""
	}
	return value
}

func (b *BrowserSecurity) extractAccess(c *gin.Context) string {
	if len(c.Request.Header.Values("Authorization")) != 0 {
		return ""
	}
	return exactCookie(c.Request, b.accessCookie)
}

func (b *BrowserSecurity) setCookie(c *gin.Context, name, value string, expiry time.Time) {
	maxAge := int(time.Until(expiry).Seconds())
	if maxAge <= 0 {
		value, maxAge = "", -1
	}
	http.SetCookie(c.Writer, &http.Cookie{Name: name, Value: value, Path: "/", HttpOnly: true,
		Secure: b.secure, SameSite: http.SameSiteLaxMode, Expires: expiry, MaxAge: maxAge})
}

func (b *BrowserSecurity) clearCookies(c *gin.Context) {
	expired := time.Unix(1, 0)
	b.setCookie(c, b.accessCookie, "", expired)
	b.setCookie(c, b.refreshCookie, "", expired)
	b.setCookie(c, b.preauthCookie, "", expired)
}

func (b *BrowserSecurity) csrfMAC(nonce []byte, purpose, subject string) []byte {
	mac := hmac.New(sha256.New, b.key)
	_, _ = io.WriteString(mac, "kp-csrf-v1\x00"+purpose+"\x00"+subject+"\x00")
	_, _ = mac.Write(nonce)
	return mac.Sum(nil)
}

func (b *BrowserSecurity) issueCSRF(purpose, subject string) (string, error) {
	var nonce [32]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(append(nonce[:], b.csrfMAC(nonce[:], purpose, subject)...)), nil
}

func (b *BrowserSecurity) checkCSRF(c *gin.Context, purpose, subject string) bool {
	values := c.Request.Header.Values("X-CSRF-Token")
	if len(values) != 1 || len(values[0]) != base64.RawURLEncoding.EncodedLen(64) {
		return false
	}
	var token [64]byte
	n, err := base64.RawURLEncoding.Strict().Decode(token[:], []byte(values[0]))
	return err == nil && n == len(token) && hmac.Equal(token[32:], b.csrfMAC(token[:32], purpose, subject))
}

func sessionSubject(id string, epoch int64) string { return id + "/" + strconv.FormatInt(epoch, 10) }

func (b *BrowserSecurity) issuePreauth(purpose string, now time.Time) (string, time.Time, bool) {
	var nonce [32]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return "", time.Time{}, false
	}
	subject := base64.RawURLEncoding.EncodeToString(nonce[:])
	expiry := now.Add(preauthTTL)
	b.mu.Lock()
	defer b.mu.Unlock()
	if !now.Before(b.sweepAt) {
		for key, entry := range b.preauth {
			if !entry.expires.After(now) {
				delete(b.preauth, key)
			}
		}
		b.sweepAt = now.Add(time.Minute)
	}
	if len(b.preauth) >= maxPreauth {
		return "", time.Time{}, false
	}
	b.preauth[subject] = preauthAttempt{purpose: purpose, expires: expiry}
	return subject, expiry, true
}

func (b *BrowserSecurity) consumePreauth(subject, purpose string, now time.Time) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	entry, ok := b.preauth[subject]
	if !ok || entry.purpose != purpose || !entry.expires.After(now) {
		return false
	}
	delete(b.preauth, subject)
	return true
}

func (b *BrowserSecurity) csrf(c *gin.Context) {
	browserNoStore(c)
	if !b.trustedOrigin(c, false) || len(c.Request.Header.Values("Authorization")) != 0 {
		browserDeny(c, http.StatusForbidden, "invalid_origin")
		return
	}
	query, err := url.ParseQuery(c.Request.URL.RawQuery)
	if err != nil || len(query) > 1 || (len(query) == 1 && len(query["purpose"]) != 1) {
		browserDeny(c, http.StatusBadRequest, "invalid_request")
		return
	}
	if len(query) == 0 {
		response := gin.H{"transport": "cookie"}
		if b.passwordRecovery {
			response["password_recovery"] = true
		}
		if b.passwordChange {
			response["password_change"] = true
		}
		c.JSON(http.StatusOK, response)
		return
	}
	purpose := query.Get("purpose")
	var subject string
	response := gin.H{"transport": "cookie"}
	switch purpose {
	case purposeLogin, purposeRegister, purposePasswordReset:
		if purpose == purposePasswordReset && !b.passwordRecovery {
			browserDeny(c, http.StatusBadRequest, "invalid_request")
			return
		}
		key, expiry, ok := b.issuePreauth(purpose, time.Now())
		if !ok {
			browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
			return
		}
		subject = key
		b.setCookie(c, b.preauthCookie, key, expiry)
	case purposeWrite:
		value := b.extractAccess(c)
		if value == "" {
			denyAnonymous(c)
			return
		}
		claims, err := b.parser.ParseAccessToken(c.Request.Context(), value)
		if !writeAuthFailure(c, err) {
			return
		}
		subject = sessionSubject(claims.SessionID.String(), claims.CredentialEpoch)
		response["user_id"] = claims.UserID
	case purposeRefresh, purposeLogout:
		proof, err := b.refresh.LookupManagedRefresh(c.Request.Context(), exactCookie(c.Request, b.refreshCookie))
		if !writeAuthFailure(c, err) {
			return
		}
		if proof.Spent {
			browserDeny(c, http.StatusUnauthorized, "unauthorized")
			return
		}
		subject = sessionSubject(proof.ID.String(), proof.CredentialEpoch)
	default:
		browserDeny(c, http.StatusBadRequest, "invalid_request")
		return
	}
	value, err := b.issueCSRF(purpose, subject)
	if err != nil {
		browserDeny(c, http.StatusServiceUnavailable, "service_unavailable")
		return
	}
	response["csrf_token"] = value
	c.JSON(http.StatusOK, response)
}

func (b *BrowserSecurity) authorizeAuthAction(c *gin.Context, purpose string) bool {
	browserNoStore(c)
	if !b.trustedOrigin(c, true) || len(c.Request.Header.Values("Authorization")) != 0 {
		browserDeny(c, http.StatusForbidden, "invalid_origin")
		return false
	}
	if !browserCommandType(c, false) {
		return false
	}
	if purpose == purposeLogin || purpose == purposeRegister || purpose == purposePasswordReset {
		subject := exactCookie(c.Request, b.preauthCookie)
		if subject == "" || !b.checkCSRF(c, purpose, subject) || !b.consumePreauth(subject, purpose, time.Now()) {
			browserDeny(c, http.StatusForbidden, "invalid_csrf")
			return false
		}
		b.setCookie(c, b.preauthCookie, "", time.Unix(1, 0))
		return true
	}
	proof, err := b.refresh.LookupManagedRefresh(c.Request.Context(), exactCookie(c.Request, b.refreshCookie))
	if !writeAuthFailure(c, err) {
		return false
	}
	if !b.checkCSRF(c, purpose, sessionSubject(proof.ID.String(), proof.CredentialEpoch)) {
		browserDeny(c, http.StatusForbidden, "invalid_csrf")
		return false
	}
	return true
}

func browserCommandType(c *gin.Context, allowMultipart bool) bool {
	contentType, parameters, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if len(c.Request.Header.Values("Content-Type")) > 1 ||
		len(c.Request.Header.Values("Content-Encoding")) != 0 ||
		(c.Request.ContentLength != 0 && (err != nil ||
			(contentType != "application/json" && !(allowMultipart && contentType == "multipart/form-data")) ||
			(parameters["charset"] != "" && !strings.EqualFold(parameters["charset"], "utf-8")))) {
		browserDeny(c, http.StatusUnsupportedMediaType, "unsupported_media_type")
		return false
	}
	return true
}
