package database

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/capacity"
	"gorm.io/gorm"
)

func TestAPIPoolRechecksPhysicalCapacityBeforeWrite(t *testing.T) {
	dsn := os.Getenv("TRAINING_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TRAINING_TEST_DATABASE_URL")
	}
	postgres, err := OpenAPIPostgres(dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = postgres.Close() })
	now := time.Now()
	gate := capacity.New(func() time.Time { return now }, nil)
	volume := capacity.Volume{TotalBytes: 100 * capacity.GiB, AvailableBytes: 60 * capacity.GiB}
	gate.Observe(capacity.Snapshot{ObservedAt: now, Database: volume, WAL: volume, Temporary: volume})
	postgres.BindCapacity(gate)
	if err := gate.CheckGrowth(); err != nil {
		t.Fatalf("initial admission: %v", err)
	}
	// Admission succeeds at the request boundary. The observation expires before
	// the unit of work, which must reject before running any mutation.
	now = now.Add(capacity.SampleTTL + time.Second)
	ctx := t.Context()
	err = postgres.GORM.WithContext(ctx).Transaction(func(*gorm.DB) error {
		t.Fatal("an expired capacity authorization entered the write transaction")
		return nil
	})
	if !errors.Is(err, capacity.ErrUnavailable) {
		t.Fatalf("stale capacity did not produce the typed rejection: %v", err)
	}
	if err := postgres.GORM.WithContext(ctx).Exec("SELECT 1").Error; !errors.Is(err, capacity.ErrUnavailable) {
		t.Fatalf("a direct write execution path ignored capacity: %v", err)
	}
	read := func(tx *gorm.DB) error {
		var result int
		if err := tx.Raw("SELECT 1").Scan(&result).Error; err != nil || result != 1 {
			t.Fatalf("reserved operation failed: result=%d err=%v", result, err)
		}
		return nil
	}
	if err := postgres.GORM.WithContext(ctx).Transaction(read, &sql.TxOptions{ReadOnly: true}); err != nil {
		t.Fatalf("read-only transaction under pressure: %v", err)
	}
	if err := postgres.GORM.WithContext(CriticalContext(ctx)).Transaction(read); err != nil {
		t.Fatalf("critical transaction under pressure: %v", err)
	}
}

func TestAPIPoolReservesCriticalAndBackgroundConnections(t *testing.T) {
	dsn := os.Getenv("TRAINING_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TRAINING_TEST_DATABASE_URL")
	}
	postgres, err := OpenAPIPostgres(dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = postgres.Close() })
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	ordinary, critical, background := postgres.SQL, postgres.api.critical, postgres.api.background
	if ordinary.Stats().MaxOpenConnections != 14 || critical.Stats().MaxOpenConnections != 2 || background.Stats().MaxOpenConnections != 4 {
		t.Fatal("the application exceeds or misallocates its connection budget")
	}
	hold := func(pool *sql.DB, count int) {
		t.Helper()
		for range count {
			conn, err := pool.Conn(ctx)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = conn.Close() })
		}
	}
	assertBusy := func(ctx context.Context) {
		t.Helper()
		started := time.Now()
		err := postgres.GORM.WithContext(ctx).Transaction(func(*gorm.DB) error {
			return errors.New("transaction entered saturated pool")
		})
		if !errors.Is(err, ErrPoolBusy) || time.Since(started) > 2*time.Second {
			t.Fatalf("expected bounded pool rejection, got %v after %v", err, time.Since(started))
		}
	}
	probe := func(ctx context.Context, pool *sql.DB) {
		t.Helper()
		err := postgres.GORM.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			if pool.Stats().InUse != 1 {
				t.Fatal("transaction selected the wrong pool")
			}
			var value int
			if err := tx.Raw("SELECT 1").Scan(&value).Error; err != nil || value != 1 {
				t.Fatalf("reserved connection query failed: %v", err)
			}
			return nil
		})
		if err != nil || pool.Stats().InUse != 0 {
			t.Fatalf("reserved connection did not commit and return to the pool: %v", err)
		}
	}
	hold(ordinary, 14)
	assertBusy(ctx)
	if err := ReadOnConnection(ctx, postgres.GORM, func(*gorm.DB) error {
		return errors.New("read entered saturated pool")
	}); !errors.Is(err, ErrPoolBusy) {
		t.Fatalf("direct read did not use the acquisition budget: %v", err)
	}
	if err := ReadOnConnection(CriticalContext(ctx), postgres.GORM, func(db *gorm.DB) error {
		var value int
		return db.Raw("SELECT 1").Scan(&value).Error
	}); err != nil || critical.Stats().InUse != 0 {
		t.Fatalf("reserved read did not return its connection: %v", err)
	}
	probe(CriticalContext(ctx), critical)
	probe(BackgroundContext(ctx), background)
	hold(background, 4)
	assertBusy(BackgroundContext(ctx))
	probe(CriticalContext(ctx), critical)
	hold(critical, 2)
	assertBusy(CriticalContext(ctx))
}
