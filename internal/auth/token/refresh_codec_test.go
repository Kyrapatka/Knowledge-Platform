package token

import (
	"bytes"
	"errors"
	"testing"
)

func TestRefreshCodecRequiresCanonicalOpaqueValueAndItsOwnKey(t *testing.T) {
	if _, err := NewRefreshCodec([]byte("too short")); err == nil {
		t.Fatal("short HMAC key was accepted")
	}
	firstKey := bytes.Repeat([]byte{1}, 32)
	first, err := NewRefreshCodec(firstKey)
	if err != nil {
		t.Fatal(err)
	}
	second, err := NewRefreshCodec(bytes.Repeat([]byte{2}, 32))
	if err != nil {
		t.Fatal(err)
	}
	value, issued, err := first.Issue()
	if err != nil {
		t.Fatal(err)
	}
	firstKey[0] = 3
	if parsed, err := first.Digest(value); err != nil || parsed != issued {
		t.Fatalf("failed to recover the keyed digest (%v)", err)
	}
	if parsed, err := second.Digest(value); err != nil || parsed == issued {
		t.Fatalf("independent key did not yield an independent digest (%v)", err)
	}
	for _, invalid := range []string{"", value + "=", value[:42] + "B", value[:10] + "\n" + value[11:]} {
		if _, err := first.Digest(invalid); !errors.Is(err, ErrInvalidRefreshCredential) {
			t.Fatal("noncanonical refresh value was accepted")
		}
	}
}
