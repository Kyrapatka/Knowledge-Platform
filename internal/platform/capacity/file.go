package capacity

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"sync"
	"time"
)

const maxSampleBytes = 4096

// WatchFile reads local, atomically replaced samples. Re-reading a snapshot
// never extends its validity. Stop waits for the sole reader to finish.
func (g *Gate) WatchFile(path string) (stop func()) {
	read := func() {
		if snapshot, ok := readSnapshot(path); ok {
			g.Observe(snapshot)
		}
	}
	read()
	quit, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(SamplePeriod)
		defer ticker.Stop()
		for {
			select {
			case <-quit:
				return
			case <-ticker.C:
				read()
			}
		}
	}()
	return sync.OnceFunc(func() { close(quit); <-done })
}

func readSnapshot(path string) (Snapshot, bool) {
	var sample Snapshot
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxSampleBytes {
		return sample, false
	}
	file, err := os.Open(path)
	if err != nil {
		return sample, false
	}
	defer file.Close()
	contents, err := io.ReadAll(io.LimitReader(file, maxSampleBytes+1))
	if err != nil || len(contents) > maxSampleBytes {
		return sample, false
	}
	decoder := json.NewDecoder(bytes.NewReader(contents))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&sample) != nil || decoder.Decode(new(any)) != io.EOF {
		return Snapshot{}, false
	}
	return sample, true
}
