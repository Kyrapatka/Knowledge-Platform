package database

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/capacity"
	"gorm.io/gorm"
)

const poolAcquireDeadline = 200 * time.Millisecond

var ErrPoolBusy = errors.New("database connection capacity temporarily unavailable")

type connectionLane uint8

const (
	criticalLane connectionLane = iota + 1
	backgroundLane
)

type laneKey struct{}

func CriticalContext(ctx context.Context) context.Context {
	return context.WithValue(ctx, laneKey{}, criticalLane)
}

func BackgroundContext(ctx context.Context) context.Context {
	return context.WithValue(ctx, laneKey{}, backgroundLane)
}

type apiPools struct {
	ordinary   *sql.DB
	critical   *sql.DB
	background *sql.DB
	capacity   *capacity.Gate
}

// OpenAPIPostgres shares the application connection budget between three
// independent pools. The same GORM configuration applies to every lane.
func OpenAPIPostgres(dsn string) (*Postgres, error) {
	ordinary, err := OpenPostgres(dsn)
	if err != nil {
		return nil, err
	}
	critical, err := OpenPostgres(dsn)
	if err != nil {
		return nil, errors.Join(err, ordinary.Close())
	}
	background, err := OpenPostgres(dsn)
	if err != nil {
		return nil, errors.Join(err, ordinary.Close(), critical.Close())
	}
	for _, settings := range []struct {
		pool          *sql.DB
		maximum, idle int
	}{
		{ordinary.SQL, 14, 7}, {critical.SQL, 2, 2}, {background.SQL, 4, 2},
	} {
		settings.pool.SetMaxOpenConns(settings.maximum)
		settings.pool.SetMaxIdleConns(settings.idle)
		settings.pool.SetConnMaxIdleTime(5 * time.Minute)
	}
	pool := &apiPools{ordinary: ordinary.SQL, critical: critical.SQL, background: background.SQL}
	ordinary.api = pool
	ordinary.GORM.Config.ConnPool = pool
	ordinary.GORM.Statement.ConnPool = pool
	return ordinary, nil
}

// BindCapacity runs during application initialization before accepting requests.
func (p *Postgres) BindCapacity(gate *capacity.Gate) {
	p.api.capacity = gate
}

func (p *apiPools) checkWriteCapacity(ctx context.Context) error {
	if ctx.Value(laneKey{}) == criticalLane {
		return nil
	}
	return p.capacity.CheckGrowth()
}

func (p *apiPools) forRequest(ctx context.Context) *sql.DB {
	switch ctx.Value(laneKey{}) {
	case criticalLane:
		return p.critical
	case backgroundLane:
		return p.background
	default:
		return p.ordinary
	}
}

func (p *apiPools) GetDBConn() (*sql.DB, error) { return p.ordinary, nil }

func (p *apiPools) PrepareContext(ctx context.Context, query string) (*sql.Stmt, error) {
	return p.forRequest(ctx).PrepareContext(ctx, query)
}

func (p *apiPools) QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return p.forRequest(ctx).QueryContext(ctx, query, args...)
}

func (p *apiPools) QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row {
	return p.forRequest(ctx).QueryRowContext(ctx, query, args...)
}

func (p *apiPools) acquire(ctx context.Context) (*sql.Conn, error) {
	acquireCtx, cancel := context.WithTimeout(ctx, poolAcquireDeadline)
	defer cancel()
	conn, err := p.forRequest(ctx).Conn(acquireCtx)
	if errors.Is(err, context.DeadlineExceeded) {
		return nil, errors.Join(ErrPoolBusy, err)
	}
	return conn, err
}

func (p *apiPools) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	if err := p.checkWriteCapacity(ctx); err != nil {
		return nil, err
	}
	conn, err := p.acquire(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	if err := p.checkWriteCapacity(ctx); err != nil {
		return nil, err
	}
	return conn.ExecContext(ctx, query, args...)
}

func (p *apiPools) BeginTx(ctx context.Context, opts *sql.TxOptions) (gorm.ConnPool, error) {
	write := opts == nil || !opts.ReadOnly
	if write {
		if err := p.checkWriteCapacity(ctx); err != nil {
			return nil, err
		}
	}
	conn, err := p.acquire(ctx)
	if err != nil {
		return nil, err
	}
	if write {
		if err := p.checkWriteCapacity(ctx); err != nil {
			_ = conn.Close()
			return nil, err
		}
	}
	tx, err := conn.BeginTx(ctx, opts)
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	return &leasedTransaction{Tx: tx, conn: conn}, nil
}

// ReadOnConnection bounds acquisition for direct reads. The callback must
// consume its results before returning. Existing transactions keep their handle.
func ReadOnConnection(ctx context.Context, db *gorm.DB, read func(*gorm.DB) error) error {
	scoped := db.WithContext(ctx)
	pool, ok := scoped.Statement.ConnPool.(*apiPools)
	if !ok {
		return read(scoped)
	}
	conn, err := pool.acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	scoped.Statement.ConnPool = conn
	return read(scoped)
}

type leasedTransaction struct {
	*sql.Tx
	conn *sql.Conn
}

func (tx *leasedTransaction) Commit() error {
	defer tx.conn.Close()
	return tx.Tx.Commit()
}

func (tx *leasedTransaction) Rollback() error {
	defer tx.conn.Close()
	return tx.Tx.Rollback()
}
