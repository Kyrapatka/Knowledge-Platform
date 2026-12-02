package strictjson

import (
	"bytes"
	"encoding/json"
	"io"
	"reflect"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const maxJSONTokens = 200_000

// DecodeObject reads a single object into a DTO pointer with exact JSON field names.
func DecodeObject(data []byte, target any, maxDepth int) bool {
	dto := reflect.TypeOf(target)
	if dto == nil || dto.Kind() != reflect.Pointer || !validJSONObject(data, dto.Elem(), maxDepth, false) {
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	decoder.UseNumber()
	return decoder.Decode(target) == nil
}

// ValidateExtensibleObject permits unknown fields while requiring the exact JSON
// tags of the optional known struct. It leaves the original bytes intact.
func ValidateExtensibleObject(data []byte, known any, maxDepth int) bool {
	return validJSONObject(data, reflect.TypeOf(known), maxDepth, true)
}

type jsonObjectCheck struct {
	decoder    *json.Decoder
	maxDepth   int
	remaining  int
	extensible bool
}

var jsonUnmarshalerType = reflect.TypeFor[json.Unmarshaler]()

func validJSONObject(data []byte, target reflect.Type, maxDepth int, extensible bool) bool {
	if !utf8.Valid(data) || !validJSONEscapedUnicode(data) {
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	check := jsonObjectCheck{decoder: decoder, maxDepth: maxDepth, remaining: maxJSONTokens, extensible: extensible}
	first, ok := check.next()
	if !ok || first != json.Delim('{') || !check.value(first, target, 1) {
		return false
	}
	_, err := decoder.Token()
	return err == io.EOF
}

func (check *jsonObjectCheck) next() (json.Token, bool) {
	if check.remaining == 0 {
		return nil, false
	}
	check.remaining--
	token, err := check.decoder.Token()
	return token, err == nil
}

func (check *jsonObjectCheck) value(token json.Token, target reflect.Type, depth int) bool {
	delim, composite := token.(json.Delim)
	if !composite {
		if token != nil || target == nil {
			return true
		}
		// Known protocol booleans accept true or false. An omitted key is distinct from null.
		return target.Kind() != reflect.String && (!check.extensible || target.Kind() != reflect.Bool)
	}
	if depth > check.maxDepth {
		return false
	}
	if target != nil && target.Kind() == reflect.Pointer {
		target = target.Elem()
	}
	if target != nil && reflect.PointerTo(target).Implements(jsonUnmarshalerType) {
		target = nil
	}
	switch delim {
	case '{':
		return check.object(target, depth)
	case '[':
		return check.array(target, depth)
	default:
		return false
	}
}

func (check *jsonObjectCheck) object(target reflect.Type, depth int) bool {
	seen := make(map[string]struct{})
	for check.decoder.More() {
		token, ok := check.next()
		key, isString := token.(string)
		if !ok || !isString {
			return false
		}
		identity := key
		if check.extensible {
			identity = foldJSONName(key)
		}
		if _, duplicate := seen[identity]; duplicate {
			return false
		}
		seen[identity] = struct{}{}
		field, allowed := jsonFieldType(target, key, false)
		if !allowed && check.extensible {
			_, knownWithDifferentSpelling := jsonFieldType(target, key, true)
			allowed = !knownWithDifferentSpelling
		}
		value, ok := check.next()
		if !allowed || !ok || !check.value(value, field, depth+1) {
			return false
		}
	}
	token, ok := check.next()
	return ok && token == json.Delim('}')
}

func foldJSONName(name string) string {
	// Match encoding/json's case folding by selecting the smallest rune in each fold cycle.
	return strings.Map(func(r rune) rune {
		for next := unicode.SimpleFold(r); next > r; next = unicode.SimpleFold(r) {
			r = next
		}
		return unicode.SimpleFold(r)
	}, name)
}

func (check *jsonObjectCheck) array(target reflect.Type, depth int) bool {
	var element reflect.Type
	if target != nil && (target.Kind() == reflect.Slice || target.Kind() == reflect.Array) {
		element = target.Elem()
	}
	for check.decoder.More() {
		token, ok := check.next()
		if !ok || !check.value(token, element, depth+1) {
			return false
		}
	}
	token, ok := check.next()
	return ok && token == json.Delim(']')
}

func jsonFieldType(target reflect.Type, key string, fold bool) (reflect.Type, bool) {
	if target == nil {
		return nil, true
	}
	switch target.Kind() {
	case reflect.Map:
		return target.Elem(), true
	case reflect.Struct:
		var embedded reflect.Type
		for i := 0; i < target.NumField(); i++ {
			field := target.Field(i)
			if !field.IsExported() {
				continue
			}
			name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
			if name != "" && name != "-" && (name == key || (fold && strings.EqualFold(name, key))) {
				return field.Type, true
			}
			if field.Anonymous && name == "" && field.Type.Kind() == reflect.Struct {
				if nested, allowed := jsonFieldType(field.Type, key, fold); allowed {
					embedded = nested
				}
			}
		}
		return embedded, embedded != nil
	default:
		return nil, true
	}
}

// encoding/json substitutes U+FFFD for unpaired escapes even in valid UTF-8 input.
func validJSONEscapedUnicode(body []byte) bool {
	for i := 0; i+1 < len(body); i++ {
		if body[i] != '\\' {
			continue
		}
		if body[i+1] != 'u' {
			i++
			continue
		}
		unit, ok := unicodeEscape(body[i:])
		if !ok || (unit >= 0xdc00 && unit <= 0xdfff) {
			return false
		}
		i += 5
		if unit >= 0xd800 && unit <= 0xdbff {
			low, ok := unicodeEscape(body[i+1:])
			if !ok || low < 0xdc00 || low > 0xdfff {
				return false
			}
			i += 6
		}
	}
	return true
}

func unicodeEscape(value []byte) (uint64, bool) {
	if len(value) < 6 || value[0] != '\\' || value[1] != 'u' {
		return 0, false
	}
	code, err := strconv.ParseUint(string(value[2:6]), 16, 16)
	return code, err == nil
}
