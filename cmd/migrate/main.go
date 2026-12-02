// migrate runs atomic migrations; smoke uses a disposable schema in a test database.
package main

import (
	"context"
	"errors"
	"fmt"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	_ = godotenv.Load()
	action := "up"
	if len(os.Args) > 1 {
		action = os.Args[1]
	}
	const usage = "usage: migrate [up|down|status|verify|smoke|baseline|resource-preflight|resource-rehearsal|resource-switch]"
	if len(os.Args) > 2 {
		return errors.New(usage)
	}
	switch action {
	case "up", "down", "status", "verify", "smoke", "baseline", "resource-preflight", "resource-rehearsal", "resource-switch":
	default:
		return errors.New(usage)
	}
	key := "DATABASE_URL"
	if action == "smoke" || action == "resource-rehearsal" || action == "resource-switch" {
		key = "TRAINING_TEST_DATABASE_URL"
	}
	dsn := os.Getenv(key)
	if dsn == "" {
		return fmt.Errorf("%s is required", key)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		return fmt.Errorf("connect to database: %w", database.SafeConnectionError(err))
	}
	defer conn.Close(ctx)
	if action == "smoke" {
		if err := smoke(ctx, conn, "migrations"); err != nil {
			return err
		}
		fmt.Println("Migration smoke passed in an isolated empty schema.")
		return nil
	}
	return migrate(ctx, conn, "migrations", action)
}

func smoke(ctx context.Context, conn *pgx.Conn, directory string) (result error) {
	// Only the fresh, random schema created here is ever removed.
	schema := "migration_smoke_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		return err
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := conn.Exec(cleanup, "DROP SCHEMA "+quoted+" CASCADE"); err != nil {
			result = errors.Join(result, fmt.Errorf("migration smoke schema cleanup failed: %w", err))
		}
	}()
	if _, err := conn.Exec(ctx, "SET search_path TO "+quoted); err != nil {
		return err
	}
	if err := migrate(ctx, conn, directory, "up"); err != nil {
		return err
	}
	// These latest migrations are conditionally reversible in an empty schema.
	// Review this allowlist when adding a migration instead of assuming every down is safe.
	var version int64
	if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&version); err != nil {
		return err
	}
	if version == 26 || version == 27 {
		if err := migrate(ctx, conn, directory, "down"); err != nil {
			return err
		}
		if err := migrate(ctx, conn, directory, "up"); err != nil {
			return err
		}
	}
	if version == resourceSwitchVersion-1 {
		if err := migrate(ctx, conn, directory, "resource-switch"); err != nil {
			return err
		}
		if err := migrate(ctx, conn, directory, "up"); err != nil {
			return err
		}
		return migrate(ctx, conn, directory, "verify")
	}
	return nil
}

func migrationFiles(directory string) ([]string, error) {
	files, err := filepath.Glob(filepath.Join(directory, "*.up.sql"))
	if err != nil || len(files) == 0 {
		return nil, fmt.Errorf("no migrations found; run from repository root")
	}
	switchFile := filepath.Join(directory, "maintenance", resourceSwitchFile)
	if _, err := os.Stat(switchFile); err == nil {
		files = append(files, switchFile)
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	sort.Slice(files, func(i, j int) bool { return filepath.Base(files[i]) < filepath.Base(files[j]) })
	for i, file := range files {
		n, err := strconv.Atoi(strings.Split(filepath.Base(file), "_")[0])
		if err != nil || n != i+1 {
			return nil, fmt.Errorf("non-contiguous migration sequence at %s", file)
		}
		if _, err := os.Stat(strings.TrimSuffix(file, ".up.sql") + ".down.sql"); err != nil {
			return nil, fmt.Errorf("missing down pair: %s", file)
		}
	}
	return files, nil
}

func migrate(ctx context.Context, conn *pgx.Conn, directory, action string) error {
	migrations, err := loadMigrationScripts(directory)
	if err != nil {
		return err
	}
	// Keep the session lock across all migration transactions.
	var locked bool
	if err = conn.QueryRow(ctx, "SELECT pg_try_advisory_lock(734291065)").Scan(&locked); err != nil {
		return err
	}
	if !locked {
		return fmt.Errorf("another migration runner holds the database lock")
	}
	defer conn.Exec(context.Background(), "SELECT pg_advisory_unlock(734291065)")
	version, hasLedger, err := migrationState(ctx, conn, migrations)
	if err != nil {
		return err
	}
	switchAvailable := len(migrations) >= resourceSwitchVersion && migrations[resourceSwitchVersion-1].up.name == resourceSwitchFile
	switchPending := switchAvailable && version < resourceSwitchVersion
	target := len(migrations)
	if switchPending {
		target = resourceSwitchVersion - 1
	}
	if action == "baseline" {
		if hasLedger || version == 0 || version > legacyMigrationCount {
			return fmt.Errorf("baseline requires an existing version 1–%d without a checksum ledger", legacyMigrationCount)
		}
		return baselineLegacyMigrations(ctx, conn, migrations[:version])
	}
	if version > 0 && !hasLedger {
		return fmt.Errorf("legacy migration version %d has no checksum ledger; verify its schema against a trusted baseline before running migrate baseline", version)
	}
	if action == "verify" {
		if !hasLedger || version != target {
			return fmt.Errorf("build requires migration %d; database is at %d", target, version)
		}
		fmt.Printf("Verified migration %d and recorded checksums.\n", version)
		return nil
	}
	switch action {
	case "resource-preflight", "resource-rehearsal", "resource-switch":
		if action == "resource-switch" && switchAvailable && version >= resourceSwitchVersion {
			fmt.Printf("Resource authority already switched at migration %d.\n", resourceSwitchVersion)
			return nil
		}
		if version != resourceSwitchVersion-1 {
			return fmt.Errorf("%s requires the foundation expand at migration %d", action, resourceSwitchVersion-1)
		}
		if action == "resource-preflight" {
			return resourcePreflight(ctx, conn)
		}
		if !switchAvailable {
			return fmt.Errorf("the versioned resource switch migration is missing")
		}
		migration := migrations[resourceSwitchVersion-1]
		if action == "resource-rehearsal" {
			return rehearseResourceBackfill(ctx, conn, migration.up)
		}
		return apply(ctx, conn, migration, true, false)
	}
	if action == "status" {
		fmt.Printf("Database migration: %d; available: %d; dirty: false.\n", version, len(migrations))
		return nil
	}
	if action == "down" {
		if version == 0 {
			return fmt.Errorf("database has no migration to roll back")
		}
		return apply(ctx, conn, migrations[version-1], false, false)
	}
	for i := version; i < target; i++ {
		if err := apply(ctx, conn, migrations[i], true, !hasLedger); err != nil {
			return err
		}
		hasLedger = true
	}
	fmt.Printf("Database is ready at migration %d.\n", target)
	return nil
}
func apply(ctx context.Context, conn *pgx.Conn, migration migrationScript, up, initialize bool) error {
	part, version := migration.up, migration.version
	if !up {
		part, version = migration.down, version-1
	}
	tx, err := beginMigration(ctx, conn)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if initialize {
		if _, err := tx.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version bigint NOT NULL PRIMARY KEY, dirty boolean NOT NULL)`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, createChecksumLedger); err != nil {
			return err
		}
	}
	if up && part.name == resourceSwitchFile {
		err = runResourceSwitch(ctx, tx, part)
	} else {
		_, err = tx.Exec(ctx, string(part.sql))
	}
	if err != nil {
		return fmt.Errorf("migration %s rolled back: %w", part.name, err)
	}
	if err := recordMigration(ctx, tx, migration, up); err != nil {
		return fmt.Errorf("migration %s rolled back: %w", part.name, err)
	}
	if _, err := tx.Exec(ctx, "DELETE FROM schema_migrations"); err != nil {
		return err
	}
	if version > 0 {
		if _, err := tx.Exec(ctx, "INSERT INTO schema_migrations(version,dirty) VALUES($1,false)", version); err != nil {
			return err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("Applied %s\n", part.name)
	return nil
}
