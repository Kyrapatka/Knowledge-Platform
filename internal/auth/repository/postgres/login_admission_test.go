package postgres

import (
	"testing"
	"time"
)

func TestLoginFailureDelayGrowsToOneMinute(t *testing.T) {
	var window loginWindow
	at := time.Unix(1, 0).UTC()
	for i, seconds := range []int{0, 0, 0, 0, 1, 2, 4, 8, 16, 32, 60, 60} {
		generation := int64(i + 1)
		window.failed(at, generation)
		if window.LastFailed != generation {
			t.Fatalf("failure %d recorded generation %d", generation, window.LastFailed)
		}
		if seconds == 0 {
			if window.BlockedUntil != nil {
				t.Fatalf("failure %d started cooldown early", generation)
			}
			continue
		}
		if window.BlockedUntil == nil || window.BlockedUntil.Sub(at) != time.Duration(seconds)*time.Second {
			t.Fatalf("failure %d cooldown ends at %v, want %d seconds", generation, window.BlockedUntil, seconds)
		}
		at = window.BlockedUntil.Add(time.Second)
	}
}
