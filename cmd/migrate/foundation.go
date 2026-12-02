package main

import (
	"context"
	"fmt"
	"strings"

	"github.com/Kyrapatka/knowledge-platform/internal/core/folder/template"
	"github.com/jackc/pgx/v5"
)

const (
	resourceSwitchVersion = 28
	resourceSwitchFile    = "000028_switch_resource_authority.up.sql"
)

// resourcePreflight audits a consistent snapshot without activating the registry.
func resourcePreflight(ctx context.Context, conn *pgx.Conn) error {
	tx, err := conn.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if _, err := tx.Exec(ctx, `SET LOCAL statement_timeout = '30s'`); err != nil {
		return err
	}
	if err := inspectResourceFoundation(ctx, tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func inspectResourceFoundation(ctx context.Context, tx pgx.Tx) error {
	templates := template.DefaultTemplates()
	keys := make([]string, 0, len(templates))
	for _, t := range templates {
		keys = append(keys, t.Key)
	}
	var users, folders, deletedFolders, materials, deletedMaterials, progress, bytes int64
	if err := tx.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM users), (SELECT count(*) FROM folders),
		(SELECT count(*) FROM folders WHERE deleted_at IS NOT NULL),
		(SELECT count(*) FROM materials),
		(SELECT count(*) FROM materials WHERE deleted_at IS NOT NULL),
		(SELECT count(*) FROM user_material_progress),
		pg_total_relation_size('users') + pg_total_relation_size('folders') +
		pg_total_relation_size('materials') + pg_total_relation_size('user_material_progress')`).Scan(
		&users, &folders, &deletedFolders, &materials, &deletedMaterials, &progress, &bytes); err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `SELECT issue, total FROM (VALUES
		('uuid_collisions', (SELECT count(*) FROM folders f JOIN materials m ON m.id=f.id)),
		('missing_folder_owners', (SELECT count(*) FROM folders f LEFT JOIN users u ON u.id=f.owner_id WHERE u.id IS NULL)),
		('missing_material_parents', (SELECT count(*) FROM materials m LEFT JOIN folders f ON f.id=m.folder_id WHERE f.id IS NULL)),
		('active_under_deleted_folder', (SELECT count(*) FROM materials m JOIN folders f ON f.id=m.folder_id WHERE f.deleted_at IS NOT NULL AND m.deleted_at IS NULL)),
		('invalid_folder_dates', (SELECT count(*) FROM folders WHERE deleted_at < created_at)),
		('invalid_material_dates', (SELECT count(*) FROM materials WHERE deleted_at < created_at)),
		('unknown_templates', (SELECT count(*) FROM folders WHERE template_key IS NULL OR NOT (template_key = ANY($1::text[])))),
		('orphan_progress', (SELECT count(*) FROM user_material_progress p
			LEFT JOIN users u ON u.id=p.user_id LEFT JOIN materials m ON m.id=p.material_id
			LEFT JOIN training_plans plan ON (plan.id,plan.user_id,plan.track)=(p.plan_id,p.user_id,p.track)
			WHERE u.id IS NULL OR m.id IS NULL OR (p.plan_id IS NOT NULL AND plan.id IS NULL))),
		('existing_resources', (SELECT count(*) FROM resources)),
		('existing_owner_guards', (SELECT count(*) FROM resource_owner_guards))
	) AS findings(issue, total) WHERE total > 0 ORDER BY issue`, keys)
	if err != nil {
		return err
	}
	var findings []string
	for rows.Next() {
		var issue string
		var count int64
		if err := rows.Scan(&issue, &count); err != nil {
			rows.Close()
			return err
		}
		findings = append(findings, fmt.Sprintf("%s=%d", issue, count))
	}
	if err := rows.Err(); err != nil {
		return err
	}
	fmt.Printf("Resource preflight: users=%d folders=%d deleted_folders=%d materials=%d deleted_materials=%d progress=%d source_bytes=%d\n",
		users, folders, deletedFolders, materials, deletedMaterials, progress, bytes)
	if len(findings) > 0 {
		return fmt.Errorf("resource preflight blocked: %s", strings.Join(findings, ", "))
	}
	return nil
}

// rehearseResourceBackfill exercises the exact copying rules while the fixture
// writers are frozen. Its only successful exit is after rollback.
func rehearseResourceBackfill(ctx context.Context, conn *pgx.Conn, script migrationPart) error {
	tx, err := beginMigration(ctx, conn)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if err := runResourceSwitch(ctx, tx, script); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "SET CONSTRAINTS ALL IMMEDIATE"); err != nil {
		return err
	}
	if err := tx.Rollback(ctx); err != nil {
		return err
	}
	fmt.Println("Resource rehearsal verified exact registry and legacy row parity, then rolled back.")
	return nil
}

func lockResourceSources(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `LOCK TABLE users, folders, materials, training_plans,
		user_material_progress, training_plan_sources, training_sessions, training_events,
		interview_question_profiles, resource_owner_guards, resources IN SHARE ROW EXCLUSIVE MODE`)
	return err
}

func runResourceSwitch(ctx context.Context, tx pgx.Tx, script migrationPart) error {
	if err := lockResourceSources(ctx, tx); err != nil {
		return err
	}
	if err := inspectResourceFoundation(ctx, tx); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, string(script.sql))
	return err
}
