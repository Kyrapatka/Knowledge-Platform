package password

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"errors"
	"sort"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

const (
	MinNewCodePoints = 15
	MaxNewCodePoints = 128
	MaxInputBytes    = 1024
)

var (
	ErrInvalidInput = errors.New("invalid password input")
	ErrBlocklisted  = errors.New("password is on the local blocklist")
)

//go:embed common-passwords.sha256
var blockedPasswords []byte

// PrepareNew validates the original transport bound and the normalized value.
// The returned string is the credential input for newly normalized accounts.
func PrepareNew(value string) (string, error) {
	if !ValidVerificationInput(value) {
		return "", ErrInvalidInput
	}
	normalized := norm.NFC.String(value)
	length := utf8.RuneCountInString(normalized)
	if length < MinNewCodePoints || length > MaxNewCodePoints || len(normalized) > MaxInputBytes {
		return "", ErrInvalidInput
	}
	if blocked(normalized) {
		return "", ErrBlocklisted
	}
	return normalized, nil
}

// ValidVerificationInput limits work without applying new-password policy to
// previously accepted credentials.
func ValidVerificationInput(value string) bool {
	return value != "" && len(value) <= MaxInputBytes && utf8.ValidString(value)
}

func VerificationInput(value string, nfc bool) string {
	if nfc {
		return norm.NFC.String(value)
	}
	return value
}

func blocked(value string) bool {
	// The bundled hashes index whole values after Unicode lowercasing. This index
	// only screens passwords at creation; password storage still uses Argon2id.
	digest := sha256.Sum256([]byte(norm.NFC.String(strings.ToLower(value))))
	count := len(blockedPasswords) / sha256.Size
	index := sort.Search(count, func(i int) bool {
		start := i * sha256.Size
		return bytes.Compare(blockedPasswords[start:start+sha256.Size], digest[:]) >= 0
	})
	if index == count {
		return false
	}
	start := index * sha256.Size
	return bytes.Equal(blockedPasswords[start:start+sha256.Size], digest[:])
}
