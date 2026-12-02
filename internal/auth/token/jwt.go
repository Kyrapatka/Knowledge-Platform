package token

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

const (
	minimumSecretLength = 32
	refreshTokenLength  = 32
	tokenTypeAccess     = "kp-access"
	accessAudience      = "kp-api"
	accessKeyID         = "access-v1"
	maxAccessTokenBytes = 4 * 1024
	maxAccessTTL        = 15 * time.Minute
)

var (
	ErrInvalidAccessToken   = errors.New("invalid access token")
	ErrInvalidTokenConfig   = errors.New("invalid token configuration")
	ErrAuthorityUnavailable = errors.New("identity authority unavailable")
)

type JWTManager struct {
	accessSecret []byte
	issuer       string
	accessTTL    time.Duration
}

type accessTokenClaims struct {
	SessionID string `json:"sid"`

	jwt.RegisteredClaims
}

func NewJWTManager(
	accessSecret string,
	issuer string,
	accessTTL time.Duration,
) (*JWTManager, error) {
	if len(accessSecret) < minimumSecretLength {
		return nil, fmt.Errorf(
			"%w: access secret must contain at least %d bytes",
			ErrInvalidTokenConfig,
			minimumSecretLength,
		)
	}

	if issuer == "" {
		return nil, fmt.Errorf(
			"%w: issuer is required",
			ErrInvalidTokenConfig,
		)
	}

	if accessTTL < time.Second || accessTTL > maxAccessTTL {
		return nil, fmt.Errorf(
			"%w: access TTL must be between one second and fifteen minutes",
			ErrInvalidTokenConfig,
		)
	}

	return &JWTManager{
		accessSecret: []byte(accessSecret),
		issuer:       issuer,
		accessTTL:    accessTTL,
	}, nil
}

func (m *JWTManager) CreateAccessToken(
	_ context.Context,
	userID uuid.UUID,
	sessionID uuid.UUID,
	issuedAt time.Time,
) (AccessToken, error) {
	if userID == uuid.Nil || sessionID == uuid.Nil {
		return AccessToken{}, fmt.Errorf(
			"%w: user and session IDs are required",
			ErrInvalidAccessToken,
		)
	}

	issuedAt = issuedAt.UTC().Truncate(time.Second)
	expiresAt := issuedAt.Add(m.accessTTL).Truncate(time.Second)

	claims := accessTokenClaims{
		SessionID: sessionID.String(),
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Audience:  jwt.ClaimStrings{accessAudience},
			Subject:   userID.String(),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
			IssuedAt:  jwt.NewNumericDate(issuedAt),
			NotBefore: jwt.NewNumericDate(issuedAt),
			ID:        uuid.NewString(),
		},
	}

	jwtToken := jwt.NewWithClaims(
		jwt.SigningMethodHS256,
		claims,
	)
	jwtToken.Header["typ"] = tokenTypeAccess
	jwtToken.Header["kid"] = accessKeyID

	signedToken, err := jwtToken.SignedString(m.accessSecret)
	if err != nil {
		return AccessToken{}, fmt.Errorf(
			"sign access token: %w",
			err,
		)
	}

	return AccessToken{
		Value:     signedToken,
		ExpiresAt: expiresAt,
	}, nil
}

func (m *JWTManager) ParseAccessToken(
	_ context.Context,
	tokenValue string,
) (AccessTokenClaims, error) {
	if !validAccessEnvelope(tokenValue) {
		return AccessTokenClaims{}, ErrInvalidAccessToken
	}

	claims := &accessTokenClaims{}

	parsedToken, err := jwt.ParseWithClaims(
		tokenValue,
		claims,
		func(token *jwt.Token) (any, error) {
			if token.Method != jwt.SigningMethodHS256 || token.Header["typ"] != tokenTypeAccess ||
				token.Header["kid"] != accessKeyID {
				return nil, ErrInvalidAccessToken
			}

			return m.accessSecret, nil
		},
		jwt.WithValidMethods([]string{
			jwt.SigningMethodHS256.Alg(),
		}),
		jwt.WithIssuer(m.issuer),
		jwt.WithAudience(accessAudience),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithNotBeforeRequired(),
		jwt.WithStrictDecoding(),
		jwt.WithLeeway(30*time.Second),
	)
	if err != nil {
		return AccessTokenClaims{}, fmt.Errorf(
			"%w: %v",
			ErrInvalidAccessToken,
			err,
		)
	}

	if !parsedToken.Valid {
		return AccessTokenClaims{}, ErrInvalidAccessToken
	}

	if len(claims.Audience) != 1 || claims.IssuedAt == nil || claims.ExpiresAt == nil || claims.NotBefore == nil ||
		claims.NotBefore.Before(claims.IssuedAt.Time) || !claims.ExpiresAt.After(claims.NotBefore.Time) ||
		claims.ExpiresAt.Sub(claims.IssuedAt.Time) > maxAccessTTL {
		return AccessTokenClaims{}, ErrInvalidAccessToken
	}

	userID := canonicalUUID(claims.Subject)
	sessionID := canonicalUUID(claims.SessionID)
	if userID == uuid.Nil || sessionID == uuid.Nil || canonicalUUID(claims.ID) == uuid.Nil {
		return AccessTokenClaims{}, ErrInvalidAccessToken
	}

	return AccessTokenClaims{
		UserID:    userID,
		SessionID: sessionID,
	}, nil
}

func canonicalUUID(value string) uuid.UUID {
	id, err := uuid.Parse(value)
	if err != nil || id.String() != value {
		return uuid.Nil
	}
	return id
}

// Reject ambiguous JSON before the JWT library validates its signature and
// typed claims. Access tokens have a fixed envelope and flat claim schema.
func validAccessEnvelope(value string) bool {
	if len(value) == 0 || len(value) > maxAccessTokenBytes {
		return false
	}
	header, rest, ok := strings.Cut(value, ".")
	if !ok {
		return false
	}
	payload, _, ok := strings.Cut(rest, ".")
	if !ok || len(uniqueTokenObject(header)) != 3 {
		return false
	}
	claims := uniqueTokenObject(payload)
	if len(claims) != 8 {
		return false
	}
	for _, name := range []string{"iss", "sub", "aud", "jti", "sid"} {
		if claims[name] == nil {
			return false
		}
	}
	for _, name := range []string{"iat", "nbf", "exp"} {
		var seconds int64
		if err := json.Unmarshal(claims[name], &seconds); err != nil || seconds <= 0 {
			return false
		}
	}
	return true
}

func uniqueTokenObject(segment string) map[string]json.RawMessage {
	data, err := base64.RawURLEncoding.Strict().DecodeString(segment)
	if err != nil || !utf8.Valid(data) {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	start, err := dec.Token()
	if err != nil || start != json.Delim('{') {
		return nil
	}
	fields := make(map[string]json.RawMessage)
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return nil
		}
		name, ok := key.(string)
		if !ok || fields[name] != nil {
			return nil
		}
		var raw json.RawMessage
		if err := dec.Decode(&raw); err != nil {
			return nil
		}
		fields[name] = raw
	}
	if end, err := dec.Token(); err != nil || end != json.Delim('}') {
		return nil
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil
	}
	return fields
}

func (m *JWTManager) CreateRefreshToken(
	_ context.Context,
) (RefreshToken, error) {
	tokenValue, err := opaqueRefreshValue()
	if err != nil {
		return RefreshToken{}, err
	}

	return RefreshToken{
		Value: tokenValue,
		Hash:  m.HashRefreshToken(tokenValue),
	}, nil
}

func (m *JWTManager) HashRefreshToken(tokenValue string) string {
	hash := sha256.Sum256([]byte(tokenValue))

	return hex.EncodeToString(hash[:])
}

var _ Manager = (*JWTManager)(nil)
