package resourceid

import (
	"sync"
	"testing"

	"github.com/google/uuid"
)

func TestConcurrentResourceIDs(t *testing.T) {
	const count = 256
	ids := make(chan uuid.UUID, count)
	var workers sync.WaitGroup
	for range count {
		workers.Go(func() {
			id, err := New()
			if err != nil {
				t.Errorf("new resource ID: %v", err)
				return
			}
			ids <- id
		})
	}
	workers.Wait()
	close(ids)
	seen := make(map[uuid.UUID]bool, count)
	for id := range ids {
		if id.Version() != 7 || id.Variant() != uuid.RFC4122 || seen[id] {
			t.Errorf("unexpected resource ID %s", id)
		}
		seen[id] = true
	}
}
