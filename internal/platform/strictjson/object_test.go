package strictjson

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestValidJSONObjectBounds(t *testing.T) {
	target := reflect.TypeFor[struct {
		Payload json.RawMessage `json:"payload"`
	}]()
	data := func(n int) []byte {
		return []byte(`{"payload":` + strings.Repeat("[", n) + "null" + strings.Repeat("]", n) + "}")
	}
	if !validJSONObject(data(31), target, 32, false) || validJSONObject(data(32), target, 32, false) ||
		!validJSONObject(data(63), target, 64, false) || validJSONObject(data(64), target, 64, false) {
		t.Fatal("object and array nesting did not respect exact depth limits")
	}
	tokens := func(n int) []byte {
		return []byte(`{"payload":[` + strings.Repeat("0,", n-1) + "0]}")
	}
	if !validJSONObject(tokens(maxJSONTokens-5), target, 64, false) || validJSONObject(tokens(maxJSONTokens-4), target, 64, false) {
		t.Fatal("JSON token count did not respect the exact limit")
	}
}
