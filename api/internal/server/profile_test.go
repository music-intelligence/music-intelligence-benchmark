package server

import (
	"encoding/json"
	"reflect"
	"testing"
)

// Languages are kept in the questionnaire's order; unknown codes are refused.
func TestCleanAnswersLanguages(t *testing.T) {
	raw := func(s string) map[string]json.RawMessage {
		var m map[string]json.RawMessage
		if err := json.Unmarshal([]byte(s), &m); err != nil {
			t.Fatal(err)
		}
		return m
	}
	got, ok := cleanAnswers(raw(`{"languages": ["sk", "en", "cs"], "creating": "hobbyist"}`))
	if !ok {
		t.Fatal("valid languages refused")
	}
	want := map[string]any{"languages": []string{"cs", "en", "sk"}, "creating": "hobbyist"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if _, ok := cleanAnswers(raw(`{"languages": ["en", "klingon"]}`)); ok {
		t.Fatal("unknown language accepted")
	}
	seen := map[string]bool{}
	for _, o := range languages {
		if seen[o.ID] {
			t.Fatalf("language %s listed twice", o.ID)
		}
		seen[o.ID] = true
	}
}
