package capacity

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func sampleAt(at time.Time, dbFree, walFree, tempFree uint64) Snapshot {
	return Snapshot{ObservedAt: at,
		Database: Volume{100 * GiB, dbFree * GiB}, WAL: Volume{100 * GiB, walFree * GiB},
		Temporary: Volume{10 * GiB, tempFree * GiB}}
}

func TestCapacityUsesExactThresholdsAcrossVolumes(t *testing.T) {
	now := time.Date(2026, 12, 2, 8, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name                      string
		dbFree, walFree, tempFree uint64
		want                      Mode
	}{
		{"normal", 31, 31, 7, Normal},
		{"warning", 30, 31, 7, Warning},
		{"growth", 20, 31, 7, GrowthPaused},
		{"wal", 80, 10, 7, CriticalOnly},
		{"temp", 80, 80, 1, GrowthPaused},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gate := New(func() time.Time { return now }, nil)
			if !errors.Is(gate.CheckGrowth(), ErrUnavailable) {
				t.Fatal("an absent measurement admitted growth")
			}
			if !gate.Observe(sampleAt(now, tc.dbFree, tc.walFree, tc.tempFree)) || gate.Status() != tc.want {
				t.Fatalf("mode = %s, want %s", gate.Status(), tc.want)
			}
			if (gate.CheckGrowth() == nil) != (tc.want == Normal || tc.want == Warning) {
				t.Fatal("growth admission did not match pressure mode")
			}
		})
	}
}

func TestCapacityRecoveryRequiresContinuousSamplesAndAudit(t *testing.T) {
	now := time.Date(2026, 12, 2, 8, 0, 0, 0, time.UTC)
	hold := &Hold{Since: now, Mode: CriticalOnly}
	gate := New(func() time.Time { return now }, nil)
	first := sampleAt(now, 60, 60, 6)
	first.PendingHold = hold
	if !gate.Observe(first) || gate.Status() != CriticalOnly {
		t.Fatal("a restart did not honor the publisher's outstanding hold")
	}
	now = now.Add(SampleTTL + time.Second)
	if gate.Observe(first) || gate.Status() != Unknown {
		t.Fatal("a repeated snapshot extended its validity")
	}
	first = sampleAt(now, 60, 60, 6)
	gate.Observe(first)
	for range int(RecoveryHold / SamplePeriod) {
		now = now.Add(SamplePeriod)
		sample := sampleAt(now, 60, 60, 6)
		sample.Recovery = &Review{At: first.ObservedAt, AuditID: "old-review"}
		if !gate.Observe(sample) || gate.Status() != CriticalOnly {
			t.Fatal("old review or elapsed time alone reopened growth")
		}
	}
	now = now.Add(SamplePeriod)
	recovered := sampleAt(now, 60, 60, 6)
	recovered.Recovery = &Review{At: now, AuditID: "approved-fixture"}
	if !gate.Observe(recovered) || gate.CheckGrowth() != nil {
		t.Fatal("fresh data and a current audited review did not reopen growth")
	}
}

func TestCapacityFileRejectsInvalidAndOversizedSamples(t *testing.T) {
	file := filepath.Join(t.TempDir(), "capacity.json")
	now := time.Now().UTC()
	contents, err := json.Marshal(sampleAt(now, 60, 60, 6))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, contents, 0o600); err != nil {
		t.Fatal(err)
	}
	got, ok := readSnapshot(file)
	if !ok || !got.ObservedAt.Equal(now) || got.Database.AvailableBytes != 60*GiB {
		t.Fatalf("wrong local snapshot: %+v", got)
	}
	for _, contents := range [][]byte{append(contents, []byte(" {}")...), []byte(`{"unknown":true}`), make([]byte, maxSampleBytes+1)} {
		if err := os.WriteFile(file, contents, 0o600); err != nil {
			t.Fatal(err)
		}
		if _, ok := readSnapshot(file); ok {
			t.Fatal("an invalid sample was admitted")
		}
	}
}
