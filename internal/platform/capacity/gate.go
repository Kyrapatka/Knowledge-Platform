// Package capacity applies physical storage admission from a trusted monitor.
package capacity

import (
	"errors"
	"log/slog"
	"math/bits"
	"strings"
	"sync"
	"time"
)

const (
	GiB          = 1 << 30
	SamplePeriod = 5 * time.Second
	SampleTTL    = 30 * time.Second
	RecoveryHold = 2 * time.Minute
)

var ErrUnavailable = errors.New("physical write capacity unavailable")

type Mode string

const (
	Unknown      Mode = "unknown"
	Normal       Mode = "normal"
	Warning      Mode = "warning"
	GrowthPaused Mode = "growth_paused"
	CriticalOnly Mode = "critical_only"
)

type Volume struct {
	TotalBytes     uint64 `json:"total_bytes"`
	AvailableBytes uint64 `json:"available_bytes"`
}

type Hold struct {
	Since time.Time `json:"since"`
	Mode  Mode      `json:"mode"`
}

type Review struct {
	At      time.Time `json:"at"`
	AuditID string    `json:"audit_id"`
}

// The trusted publisher retains PendingHold across API restarts until the
// corresponding recovery is reviewed. Local observations also latch pressure.
type Snapshot struct {
	ObservedAt  time.Time `json:"observed_at"`
	Database    Volume    `json:"database"`
	WAL         Volume    `json:"wal"`
	Temporary   Volume    `json:"temporary"`
	PendingHold *Hold     `json:"pending_hold,omitempty"`
	Recovery    *Review   `json:"recovery,omitempty"`
}

type Gate struct {
	mu           sync.Mutex
	now          func() time.Time
	logger       *slog.Logger
	last         time.Time
	strict       Mode
	holdSince    time.Time
	healthySince time.Time
}

func New(now func() time.Time, logger *slog.Logger) *Gate {
	return &Gate{now: now, logger: logger, strict: Unknown}
}

func (g *Gate) Status() Mode {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.last.IsZero() || g.now().Sub(g.last) > SampleTTL {
		return Unknown
	}
	return g.strict
}

func (g *Gate) CheckGrowth() error {
	if g == nil {
		return nil
	}
	if mode := g.Status(); mode == Normal || mode == Warning {
		return nil
	}
	return ErrUnavailable
}

func (g *Gate) Observe(sample Snapshot) bool {
	g.mu.Lock()
	previous := g.strict
	var reviewed bool
	defer func() {
		current := g.strict
		g.mu.Unlock()
		if g.logger == nil {
			return
		}
		if reviewed {
			g.logger.Info("physical capacity recovery verified")
		}
		if current != previous {
			g.logger.Info("physical capacity state changed", slog.String("capacity_mode", string(current)))
		}
	}()
	now := g.now()
	if sample.ObservedAt.IsZero() || !sample.ObservedAt.After(g.last) || sample.ObservedAt.After(now) ||
		now.Sub(sample.ObservedAt) > SampleTTL || !sample.Database.valid() || !sample.WAL.valid() || !sample.Temporary.valid() {
		return false
	}
	if hold := sample.PendingHold; hold != nil && (hold.Since.IsZero() || hold.Since.After(sample.ObservedAt) || rank(hold.Mode) < rank(GrowthPaused)) {
		return false
	}
	if g.last.IsZero() || sample.ObservedAt.Sub(g.last) > 2*SamplePeriod {
		g.healthySince = time.Time{}
	}
	g.last = sample.ObservedAt
	if hold := sample.PendingHold; hold != nil && (g.holdSince.IsZero() || hold.Since.After(g.holdSince) || rank(hold.Mode) > rank(g.strict)) {
		g.holdSince = hold.Since
		g.strict = stricter(g.strict, hold.Mode)
		g.healthySince = time.Time{}
	}
	measured := sample.measure()
	if rank(measured) >= rank(GrowthPaused) {
		if rank(measured) > rank(g.strict) || g.holdSince.IsZero() {
			g.holdSince = sample.ObservedAt
		}
		g.strict = stricter(g.strict, measured)
		g.healthySince = time.Time{}
	} else if g.holdSince.IsZero() {
		g.strict = measured
	} else if !sample.belowRecoveryThreshold() {
		g.healthySince = time.Time{}
	} else {
		if g.healthySince.IsZero() {
			g.healthySince = sample.ObservedAt
		}
		recoverAt := g.healthySince.Add(RecoveryHold)
		if review := sample.Recovery; review != nil && strings.TrimSpace(review.AuditID) != "" && !review.At.Before(recoverAt) && !review.At.After(sample.ObservedAt) {
			g.strict = measured
			g.holdSince = time.Time{}
			g.healthySince = time.Time{}
			reviewed = true
		}
	}
	return true
}

func (s Snapshot) measure() Mode {
	mode := Normal
	for _, volume := range []Volume{s.Database, s.WAL} {
		switch {
		case volume.AvailableBytes < 10*GiB || volume.usedAtLeast(90):
			mode = stricter(mode, CriticalOnly)
		case volume.AvailableBytes < 20*GiB || volume.usedAtLeast(80):
			mode = stricter(mode, GrowthPaused)
		case volume.usedAtLeast(70):
			mode = stricter(mode, Warning)
		}
	}
	if s.Temporary.AvailableBytes < 2*GiB {
		mode = stricter(mode, GrowthPaused)
	} else if s.Temporary.usedAtLeast(70) {
		mode = stricter(mode, Warning)
	}
	return mode
}

func (s Snapshot) belowRecoveryThreshold() bool {
	return !s.Database.usedAtLeast(75) && s.Database.AvailableBytes >= 25*GiB &&
		!s.WAL.usedAtLeast(75) && s.WAL.AvailableBytes >= 25*GiB && s.Temporary.AvailableBytes >= 2*GiB
}

func (v Volume) valid() bool { return v.TotalBytes > 0 && v.AvailableBytes <= v.TotalBytes }

func (v Volume) usedAtLeast(percent uint64) bool {
	usedHigh, usedLow := bits.Mul64(v.TotalBytes-v.AvailableBytes, 100)
	thresholdHigh, thresholdLow := bits.Mul64(v.TotalBytes, percent)
	return usedHigh > thresholdHigh || (usedHigh == thresholdHigh && usedLow >= thresholdLow)
}

func rank(mode Mode) int {
	switch mode {
	case Warning:
		return 1
	case GrowthPaused:
		return 2
	case CriticalOnly:
		return 3
	default:
		return 0
	}
}

func stricter(current, next Mode) Mode {
	if rank(next) > rank(current) {
		return next
	}
	return current
}
