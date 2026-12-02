package token

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
)

const (
	RecoveryCodeCount = 8
	recoveryCodeBytes = 16
	recoveryPrefix    = "rc1."
)

type RecoveryCodec struct{ key []byte }

func NewRecoveryCodec(key []byte) (*RecoveryCodec, error) {
	if len(key) < minimumSecretLength {
		return nil, errors.New("recovery HMAC key must contain at least 32 bytes")
	}
	return &RecoveryCodec{key: append([]byte(nil), key...)}, nil
}

func (c *RecoveryCodec) Issue() (string, [sha256.Size]byte, error) {
	var raw [recoveryCodeBytes]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", [sha256.Size]byte{}, err
	}
	return recoveryPrefix + base64.RawURLEncoding.EncodeToString(raw[:]), c.digest(raw), nil
}

func (c *RecoveryCodec) Digest(value string) ([sha256.Size]byte, bool) {
	var raw [recoveryCodeBytes]byte
	encoded, ok := strings.CutPrefix(value, recoveryPrefix)
	if !ok || len(encoded) != base64.RawURLEncoding.EncodedLen(len(raw)) {
		return [sha256.Size]byte{}, false
	}
	n, err := base64.RawURLEncoding.Strict().Decode(raw[:], []byte(encoded))
	if err != nil || n != len(raw) {
		return [sha256.Size]byte{}, false
	}
	return c.digest(raw), true
}

func (c *RecoveryCodec) digest(raw [recoveryCodeBytes]byte) [sha256.Size]byte {
	mac := hmac.New(sha256.New, c.key)
	_, _ = mac.Write([]byte(recoveryPrefix))
	_, _ = mac.Write(raw[:])
	var digest [sha256.Size]byte
	copy(digest[:], mac.Sum(nil))
	return digest
}
