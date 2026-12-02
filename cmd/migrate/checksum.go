package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
)

const legacyMigrationCount = 26

// Checksums of the exact R00 tree (668326d), normalized to LF on all hosts.
//
//go:embed legacy-v26.sha256
var legacyChecksums string

const createChecksumLedger = `CREATE TABLE schema_migration_checksums (
	version bigint PRIMARY KEY CHECK (version > 0),
	up_name text NOT NULL,
	up_sha256 text NOT NULL CHECK (up_sha256 ~ '^[0-9a-f]{64}$'),
	down_sha256 text NOT NULL CHECK (down_sha256 ~ '^[0-9a-f]{64}$'),
	applied boolean NOT NULL,
	applied_at timestamptz,
	recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
)`

type migrationPart struct {
	name string
	sql  []byte
	hash string
}

type migrationScript struct {
	version  int
	up, down migrationPart
}

func readMigrationPart(path string) (migrationPart, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return migrationPart{}, err
	}
	// The runner executes the same bytes it hashes. Checkout line endings may differ.
	data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
	sum := sha256.Sum256(data)
	return migrationPart{name: filepath.Base(path), sql: data, hash: hex.EncodeToString(sum[:])}, nil
}

func loadMigrationScripts(directory string) ([]migrationScript, error) {
	files, err := migrationFiles(directory)
	if err != nil {
		return nil, err
	}
	if len(files) < legacyMigrationCount {
		return nil, fmt.Errorf("checkout is missing migrations from the legacy checksum baseline")
	}
	fields := strings.Fields(legacyChecksums)
	if len(fields) != 4*legacyMigrationCount {
		return nil, fmt.Errorf("invalid embedded legacy migration checksum baseline")
	}
	pinned := make(map[string]string, 2*legacyMigrationCount)
	for i := 0; i < len(fields); i += 2 {
		pinned[fields[i+1]] = fields[i]
	}
	migrations := make([]migrationScript, 0, len(files))
	for i, path := range files {
		up, err := readMigrationPart(path)
		if err != nil {
			return nil, err
		}
		down, err := readMigrationPart(strings.TrimSuffix(path, ".up.sql") + ".down.sql")
		if err != nil {
			return nil, err
		}
		if i < legacyMigrationCount {
			for _, part := range []migrationPart{up, down} {
				if pinned[part.name] != part.hash {
					return nil, fmt.Errorf("migration checksum mismatch against legacy baseline: %s", part.name)
				}
			}
		}
		migrations = append(migrations, migrationScript{version: i + 1, up: up, down: down})
	}
	return migrations, nil
}

func migrationState(ctx context.Context, conn *pgx.Conn, migrations []migrationScript) (int, bool, error) {
	var hasVersion, hasLedger bool
	if err := conn.QueryRow(ctx, `SELECT
		to_regclass(format('%I.schema_migrations', current_schema())) IS NOT NULL,
		to_regclass(format('%I.schema_migration_checksums', current_schema())) IS NOT NULL`).Scan(&hasVersion, &hasLedger); err != nil {
		return 0, false, err
	}
	if !hasVersion {
		if hasLedger {
			return 0, false, fmt.Errorf("migration version table is missing but checksum ledger exists")
		}
		return 0, false, nil
	}
	var version, rowCount int
	var dirty bool
	if err := conn.QueryRow(ctx, `SELECT COALESCE(max(version),0), count(*), COALESCE(bool_or(dirty),false) FROM schema_migrations`).Scan(&version, &rowCount, &dirty); err != nil {
		return 0, false, err
	}
	if rowCount > 1 || (rowCount == 1 && version <= 0) || version > len(migrations) {
		return 0, false, fmt.Errorf("invalid database migration version state: version %d, rows %d", version, rowCount)
	}
	if dirty {
		return 0, false, fmt.Errorf("migration %d is dirty; inspect the database before continuing", version)
	}
	if hasLedger {
		if err := verifyMigrationLedger(ctx, conn, migrations, version); err != nil {
			return 0, false, err
		}
	}
	return version, hasLedger, nil
}

func verifyMigrationLedger(ctx context.Context, conn *pgx.Conn, migrations []migrationScript, version int) error {
	rows, err := conn.Query(ctx, `SELECT version, up_name, up_sha256, down_sha256, applied FROM schema_migration_checksums ORDER BY version`)
	if err != nil {
		return err
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var recordedVersion int
		var upName, upHash, downHash string
		var applied bool
		if err := rows.Scan(&recordedVersion, &upName, &upHash, &downHash, &applied); err != nil {
			return err
		}
		if recordedVersion != count+1 || recordedVersion > len(migrations) || applied != (recordedVersion <= version) {
			return fmt.Errorf("checksum ledger does not match migration version %d at record %d", version, recordedVersion)
		}
		file := migrations[count]
		if upName != file.up.name || upHash != file.up.hash || downHash != file.down.hash {
			return fmt.Errorf("migration checksum mismatch against database ledger: version %d (%s)", recordedVersion, file.up.name)
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if count < version {
		return fmt.Errorf("checksum ledger is missing applied migrations through version %d", version)
	}
	return nil
}

func beginMigration(ctx context.Context, conn *pgx.Conn) (pgx.Tx, error) {
	tx, err := conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout = '1s'; SET LOCAL statement_timeout = '30s'`); err != nil {
		_ = tx.Rollback(context.Background())
		return nil, err
	}
	return tx, nil
}

func baselineLegacyMigrations(ctx context.Context, conn *pgx.Conn, migrations []migrationScript) error {
	tx, err := beginMigration(ctx, conn)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if _, err := tx.Exec(ctx, createChecksumLedger); err != nil {
		return err
	}
	for _, file := range migrations {
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migration_checksums
			(version, up_name, up_sha256, down_sha256, applied)
			VALUES ($1,$2,$3,$4,true)`, file.version, file.up.name, file.up.hash, file.down.hash); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("Recorded legacy checksum baseline through migration %d (historical timestamps unknown).\n", len(migrations))
	return nil
}

func recordMigration(ctx context.Context, tx pgx.Tx, migration migrationScript, up bool) error {
	if up {
		result, err := tx.Exec(ctx, `INSERT INTO schema_migration_checksums AS ledger
			(version, up_name, up_sha256, down_sha256, applied, applied_at)
			VALUES ($1,$2,$3,$4,true,clock_timestamp())
			ON CONFLICT(version) DO UPDATE
			SET applied = true, applied_at = COALESCE(ledger.applied_at, EXCLUDED.applied_at)
			WHERE NOT ledger.applied AND ledger.up_name = EXCLUDED.up_name
			AND ledger.up_sha256 = EXCLUDED.up_sha256 AND ledger.down_sha256 = EXCLUDED.down_sha256`,
			migration.version, migration.up.name, migration.up.hash, migration.down.hash)
		if err != nil {
			return err
		}
		if result.RowsAffected() == 1 {
			return nil
		}
		return fmt.Errorf("checksum ledger rejected migration %d", migration.version)
	}
	result, err := tx.Exec(ctx, `UPDATE schema_migration_checksums SET applied=false WHERE version=$1 AND applied`, migration.version)
	if err != nil {
		return err
	}
	if result.RowsAffected() != 1 {
		return fmt.Errorf("checksum ledger rejected rollback of migration %d", migration.version)
	}
	return nil
}
