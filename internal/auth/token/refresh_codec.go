package token

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
)

var ErrInvalidRefreshCredential = errors.New("invalid refresh credential")

type RefreshCodec struct{ key []byte }

func NewRefreshCodec(key []byte) (*RefreshCodec, error) {
	if len(key) < minimumSecretLength {
		return nil, errors.New("refresh HMAC key must contain at least 32 bytes")
	}
	return &RefreshCodec{key: append([]byte(nil), key...)}, nil
}

func (c *RefreshCodec) Issue() (string, [32]byte, error) {
	value, err := opaqueRefreshValue()
	if err != nil {
		return "", [32]byte{}, err
	}
	return value, c.digest(value), nil
}

func (c *RefreshCodec) Digest(value string) ([32]byte, error) {
	if len(value) != base64.RawURLEncoding.EncodedLen(refreshTokenLength) {
		return [32]byte{}, ErrInvalidRefreshCredential
	}
	var raw [refreshTokenLength]byte
	if n, err := base64.RawURLEncoding.Strict().Decode(raw[:], []byte(value)); err != nil || n != len(raw) {
		return [32]byte{}, ErrInvalidRefreshCredential
	}
	return c.digest(value), nil
}

func (c *RefreshCodec) digest(value string) [32]byte {
	mac := hmac.New(sha256.New, c.key)
	_, _ = mac.Write([]byte(value))
	var digest [32]byte
	copy(digest[:], mac.Sum(nil))
	return digest
}

func opaqueRefreshValue() (string, error) {
	var random [refreshTokenLength]byte
	if _, err := rand.Read(random[:]); err != nil {
		return "", fmt.Errorf("generate refresh token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(random[:]), nil
}
