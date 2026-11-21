// atlas-test-env provisions only a random local disposable database for UI migration QA.
// Credentials are read from the existing .env and never printed. No existing database is migrated.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Disposable Atlas database setup failed; check local PostgreSQL and schema/database permissions.")
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) > 2 || (len(os.Args) == 2 && os.Args[1] != "drop") {
		return fmt.Errorf("usage: atlas-test-env [drop]")
	}
	_ = godotenv.Load()
	cfg, err := pgx.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	if cfg.Host != "localhost" && cfg.Host != "127.0.0.1" && cfg.Host != "::1" {
		return fmt.Errorf("local database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return err
	}
	defer conn.Close(ctx)
	if len(os.Args) > 1 && os.Args[1] == "drop" {
		data, err := os.ReadFile(filepath.Join("tmp", "atlas-test-env.json"))
		if err != nil {
			return err
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			return err
		}
		name := values["ATLAS_TEST_DATABASE"]
		if !strings.HasPrefix(name, "atlas_qa_") || len(name) != 41 {
			return fmt.Errorf("invalid QA database")
		}
		if _, err := uuid.Parse(name[len("atlas_qa_"):]); err != nil {
			return err
		}
		if _, err := conn.Exec(ctx, "DROP DATABASE "+pgx.Identifier{name}.Sanitize()); err != nil {
			return err
		}
		fmt.Println("Dropped owned disposable QA database " + name)
		return os.Remove(filepath.Join("tmp", "atlas-test-env.json"))
	}
	if _, err := os.Stat(filepath.Join("tmp", "atlas-test-env.json")); err == nil {
		return fmt.Errorf("existing QA environment; reuse or drop first")
	}
	name := "atlas_qa_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := conn.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize()); err != nil {
		return err
	}
	values := map[string]string{
		"PGDATABASE":          name,
		"ATLAS_TEST_DATABASE": name,
		"HTTP_ADDRESS":        "127.0.0.1:8086",
		"ANALYTICS_ENABLED":   "false",
		"JWT_SECRET":          uuid.NewString() + uuid.NewString(),
	}
	// Convert the existing DSN to pgx config values instead of concatenating unescaped credentials.
	values["DATABASE_URL"] = fmt.Sprintf("host='%s' port=%d user='%s' password='%s' dbname='%s' sslmode=disable", quote(cfg.Host), cfg.Port, quote(cfg.User), quote(cfg.Password), name)
	values["TEST_DATABASE_URL"] = values["DATABASE_URL"]
	values["TRAINING_TEST_DATABASE_URL"] = values["DATABASE_URL"]
	if err := os.MkdirAll("tmp", 0700); err != nil {
		return err
	}
	data, _ := json.Marshal(values)
	if err := os.WriteFile(filepath.Join("tmp", "atlas-test-env.json"), data, 0600); err != nil {
		return err
	}
	fmt.Println("Created isolated local QA database " + name + "; private environment saved under ignored tmp/.")
	return nil
}

func quote(s string) string {
	return strings.ReplaceAll(strings.ReplaceAll(s, "\\", "\\\\"), "'", "\\'")
}
