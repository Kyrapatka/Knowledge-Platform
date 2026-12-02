package resourceregistry

import (
	"context"
	"errors"
	"math/rand/v2"
	"time"

	"gorm.io/gorm"
)

type TransactionMode int

var ErrBusy = errors.New("database write temporarily unavailable")

const ImportDeadline = 90 * time.Second

const (
	ShortOnce TransactionMode = iota
	ShortRetry
	ImportOnce
	ImportRetry
)

const shortLimits = `SET LOCAL lock_timeout = '1s';
SET LOCAL statement_timeout = '4s';
SET LOCAL idle_in_transaction_session_timeout = '5s'`

const importLimits = `SET LOCAL lock_timeout = '1s';
SET LOCAL statement_timeout = '30s';
SET LOCAL idle_in_transaction_session_timeout = '15s'`

// Transact applies the write policy after the registry switch. Retry modes
// require work to rebuild its result on every attempt and defer external
// effects until success. A nested repository shares the caller's transaction
// and deadline through GORM's savepoint path.
func Transact(ctx context.Context, db *gorm.DB, mode TransactionMode, work func(*gorm.DB) error) error {
	if !Enabled(db) {
		return db.WithContext(ctx).Transaction(work)
	}
	if _, nested := db.Statement.ConnPool.(gorm.TxCommitter); nested {
		return db.Transaction(work)
	}

	deadline, limits := 5*time.Second, shortLimits
	if mode == ImportOnce || mode == ImportRetry {
		deadline, limits = ImportDeadline, importLimits
	}
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	txDB := db.WithContext(ctx)
	retries := mode == ShortRetry || mode == ImportRetry

	for attempt := 1; ; attempt++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		err := txDB.Transaction(func(tx *gorm.DB) error {
			if err := tx.Exec(limits).Error; err != nil {
				return err
			}
			return work(tx)
		})
		if err == nil {
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		state := sqlState(err)
		if !retries || attempt == 3 || (state != "40001" && state != "40P01") {
			switch state {
			case "55P03", "40001", "40P01":
				return errors.Join(ErrBusy, err)
			}
			return err
		}

		// PostgreSQL has aborted the attempt. The backoff holds no transaction.
		minDelay, spread := 25, 50
		if attempt == 2 {
			minDelay, spread = 75, 125
		}
		timer := time.NewTimer(time.Duration(minDelay+rand.IntN(spread+1)) * time.Millisecond)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
	}
}

func sqlState(err error) string {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) {
		return pgErr.SQLState()
	}
	return ""
}
