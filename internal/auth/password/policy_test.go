package password

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"strings"
	"testing"
)

func TestNewPasswordPolicyUsesNormalizedCodePointsAndWholeValues(t *testing.T) {
	const decomposed = "e\u0301"
	const composed = "é"
	wide := strings.Repeat("🌊", MaxNewCodePoints)
	blocked := strings.Repeat("A", MinNewCodePoints)
	cases := []struct {
		name, input, want string
		err               error
	}{
		{name: "composed before checking length", input: strings.Repeat(decomposed, 15), want: strings.Repeat(composed, 15)},
		{name: "raw length is not the normalized minimum", input: strings.Repeat(decomposed, 14), err: ErrInvalidInput},
		{name: "128 supplementary Unicode points", input: wide, want: wide},
		{name: "129 Unicode points", input: wide + "x", err: ErrInvalidInput},
		{name: "bounded bytes", input: strings.Repeat("🌊", 257), err: ErrInvalidInput},
		{name: "invalid UTF-8", input: wide + "\xff", err: ErrInvalidInput},
		{name: "case variant of a known whole value", input: blocked, err: ErrBlocklisted},
		{name: "substring does not flag the whole value", input: "parcel " + blocked + " kiwi", want: "parcel " + blocked + " kiwi"},
		{name: "spaces are preserved", input: " quartz windy valley ", want: " quartz windy valley "},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := PrepareNew(tc.input)
			if err != tc.err || got != tc.want {
				t.Fatalf("unexpected preparation result: error=%v, matches expected value=%v", err, got == tc.want)
			}
		})
	}
	if VerificationInput(decomposed, false) != decomposed || VerificationInput(decomposed, true) != composed {
		t.Fatal("account's password convention was ignored")
	}
}

func TestBundledPasswordBlocklistIsPinnedAndSorted(t *testing.T) {
	const expectedSHA256 = "231f826648d36559a77c098e96790fa65fbb2bba56fadd3a9d277ff99db2d531"
	if got := fmt.Sprintf("%x", sha256.Sum256(blockedPasswords)); got != expectedSHA256 || len(blockedPasswords) != 329*sha256.Size {
		t.Fatalf("bundled password blocklist changed: %s, %d bytes", got, len(blockedPasswords))
	}
	for start := sha256.Size; start < len(blockedPasswords); start += sha256.Size {
		if bytes.Compare(blockedPasswords[start-sha256.Size:start], blockedPasswords[start:start+sha256.Size]) >= 0 {
			t.Fatalf("blocklist is not strictly sorted at entry %d", start/sha256.Size)
		}
	}
}
