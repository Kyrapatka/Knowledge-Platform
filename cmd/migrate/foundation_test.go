package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	authrepo "github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/core/dashboard"
	folderhandler "github.com/Kyrapatka/knowledge-platform/internal/core/folder/handler"
	folderimporter "github.com/Kyrapatka/knowledge-platform/internal/core/folder/importer"
	foldermodel "github.com/Kyrapatka/knowledge-platform/internal/core/folder/model"
	folderpg "github.com/Kyrapatka/knowledge-platform/internal/core/folder/repository/postgres"
	folderservice "github.com/Kyrapatka/knowledge-platform/internal/core/folder/service"
	foldertemplate "github.com/Kyrapatka/knowledge-platform/internal/core/folder/template"
	materialimport "github.com/Kyrapatka/knowledge-platform/internal/core/importing/material"
	"github.com/Kyrapatka/knowledge-platform/internal/core/interview"
	"github.com/Kyrapatka/knowledge-platform/internal/core/material"
	materialbulk "github.com/Kyrapatka/knowledge-platform/internal/core/material/bulk"
	materialmodel "github.com/Kyrapatka/knowledge-platform/internal/core/material/model"
	materialpg "github.com/Kyrapatka/knowledge-platform/internal/core/material/repository/postgres"
	materialservice "github.com/Kyrapatka/knowledge-platform/internal/core/material/service"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/algorithm"
	trainingmodel "github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	trainingrepo "github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	trainingpg "github.com/Kyrapatka/knowledge-platform/internal/core/training/repository/postgres"
	trainingservice "github.com/Kyrapatka/knowledge-platform/internal/core/training/service"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/analytics"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormlog "gorm.io/gorm/logger"
)

func TestFoundationExpandOnCleanPostgres(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	if err := migrate(ctx, conn, "../../migrations", "up"); err != nil {
		t.Fatal(err)
	}
	var rows int
	if err := conn.QueryRow(ctx, `SELECT (SELECT count(*) FROM resources) + (SELECT count(*) FROM resource_owner_guards)`).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("expand tables must exist and be empty: %d (%v)", rows, err)
	}
	if err := migrate(ctx, conn, "../../migrations", "down"); err != nil {
		t.Fatal(err)
	}
	var expanded bool
	if err := conn.QueryRow(ctx, `SELECT to_regclass('resources') IS NOT NULL OR to_regclass('resource_owner_guards') IS NOT NULL`).Scan(&expanded); err != nil || expanded {
		t.Fatalf("empty expand rollback must remove both tables: %v (%v)", expanded, err)
	}
}

func TestFoundationExpandKeepsLegacyOwnerAndProgress(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	if err := migrate(ctx, conn, copyLegacyMigrationFixtures(t), "up"); err != nil {
		t.Fatal(err)
	}
	owner, other, folder, material := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	for _, setup := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES ($1,'first','first','fixture'), ($2,'second','second','fixture')`, []any{owner, other}},
		{`INSERT INTO folders(id,owner_id,title,template_key) VALUES ($1,$2,'Folder','english_words')`, []any{folder, owner}},
		{`INSERT INTO materials(id,folder_id, "values") VALUES ($1,$2,'{"native":"example"}')`, []any{material, folder}},
		{`INSERT INTO user_material_progress(user_id,material_id,track,algorithm_key,algorithm_version,stage,version,learning_started_at,created_at,updated_at)
		  VALUES ($1,$2,'default','english_basic',1,2,3,now(),now(),now())`, []any{owner, material}},
	} {
		if _, err := conn.Exec(ctx, setup.sql, setup.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err := migrate(ctx, conn, "../../migrations", "up"); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `UPDATE materials SET difficulty='hard' WHERE id=$1`, material); err != nil {
		t.Fatal(err)
	}
	var actualOwner, actualMaterial uuid.UUID
	var payload, difficulty string
	var stage, version int
	err := conn.QueryRow(ctx, `SELECT f.owner_id, m.id, m.values->>'native', m.difficulty, p.stage, p.version
		FROM folders f JOIN materials m ON m.folder_id=f.id JOIN user_material_progress p ON p.material_id=m.id
		WHERE f.id=$1 AND p.user_id=$2`, folder, owner).Scan(&actualOwner, &actualMaterial, &payload, &difficulty, &stage, &version)
	if err != nil || actualOwner != owner || actualMaterial != material || payload != "example" || difficulty != "hard" || stage != 2 || version != 3 {
		t.Fatalf("expand touched existing identity, payload or progress: %v", err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO resource_owner_guards(owner_id) VALUES ($1)`, owner); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, "../../migrations", "down"), "resource foundation contains data")
	var current int
	if err := conn.QueryRow(ctx, "SELECT version FROM schema_migrations").Scan(&current); err != nil || current != 27 {
		t.Fatalf("failed down changed version: %d (%v)", current, err)
	}
}

func TestResourcePreflightRejectsAmbiguousLegacyData(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	dir := "../../migrations"
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "resource-preflight"); err != nil {
		t.Fatalf("empty foundation should pass preflight: %v", err)
	}
	owner, collision := uuid.New(), uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES($1,'owner','owner','fixture')`, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO folders(id,owner_id,title,template_key,deleted_at)
		VALUES($1,$2,'Private fixture','unknown-template',now())`, collision, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO materials(id,folder_id) VALUES($1,$1)`, collision); err != nil {
		t.Fatal(err)
	}
	err := migrate(ctx, conn, dir, "resource-preflight")
	for _, problem := range []string{"uuid_collisions=1", "active_under_deleted_folder=1", "unknown_templates=1"} {
		requireMigrationError(t, err, problem)
	}
	var folders, materials, resources, guards int
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM folders), (SELECT count(*) FROM materials),
		(SELECT count(*) FROM resources), (SELECT count(*) FROM resource_owner_guards)`).Scan(&folders, &materials, &resources, &guards); err != nil || folders != 1 || materials != 1 || resources != 0 || guards != 0 {
		t.Fatalf("preflight changed data: folders=%d materials=%d resources=%d guards=%d (%v)", folders, materials, resources, guards, err)
	}
}

func TestResourceRehearsalVerifiesParityAndRollsBack(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	dir := "../../migrations"
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	owner, other, folder, material := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash)
		VALUES($1,'owner','owner','fixture'),($2,'other','other','fixture')`, owner, other); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO folders(id,owner_id,title,template_key) VALUES($1,$2,'Draft','english_words')`, folder, owner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO materials(id,folder_id) VALUES($1,$2)`, material, folder); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `CREATE FUNCTION corrupt_owner() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN
		  IF NEW.kind = 'material' THEN
		    SELECT id INTO NEW.owner_id FROM users WHERE nickname_normalized='other';
		  END IF;
		  RETURN NEW;
		END $$;
		CREATE TRIGGER corrupt_owner BEFORE INSERT ON resources FOR EACH ROW EXECUTE FUNCTION corrupt_owner()`); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "resource-rehearsal"), "resource parity mismatch")
	if _, err := conn.Exec(ctx, "DROP TRIGGER corrupt_owner ON resources"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "resource-rehearsal"); err != nil {
		t.Fatal(err)
	}
	var guards, resources int
	if err := conn.QueryRow(ctx, `SELECT (SELECT count(*) FROM resource_owner_guards), (SELECT count(*) FROM resources)`).Scan(&guards, &resources); err != nil || guards != 0 || resources != 0 {
		t.Fatalf("rehearsal committed data: guards=%d resources=%d (%v)", guards, resources, err)
	}
}

func TestResourceConstraintsOnSyntheticBackfill(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	if err := migrate(ctx, conn, "../../migrations", "up"); err != nil {
		t.Fatal(err)
	}
	owner, otherOwner, folder := uuid.New(), uuid.New(), uuid.New()
	if _, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash)
		VALUES($1,'owner','owner','fixture'),($2,'other','other','fixture')`, owner, otherOwner); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO folders(id,owner_id,title,template_key) VALUES($1,$2,'Draft','english_words')`, folder, owner); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, "../../migrations", "resource-switch"); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, kind  string
		owner       uuid.UUID
		createChild bool
		wantError   string
	}{
		{name: "orphan", kind: "material", owner: owner, wantError: "resource domain row missing"},
		{name: "wrong kind", kind: "folder", owner: owner, createChild: true, wantError: "materials_resource_identity_fk"},
		{name: "wrong owner", kind: "material", owner: otherOwner, createChild: true, wantError: "resource owner or lifecycle mismatch"},
		{name: "valid material", kind: "material", owner: owner, createChild: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			id := uuid.New()
			err := pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
				if _, err := tx.Exec(ctx, `INSERT INTO resources(id,kind,owner_id) VALUES($1,$2,$3)`, id, test.kind, test.owner); err != nil {
					return err
				}
				if test.createChild {
					_, err := tx.Exec(ctx, `INSERT INTO materials(id,folder_id) VALUES($1,$2)`, id, folder)
					return err
				}
				return nil
			})
			if test.wantError != "" {
				requireMigrationError(t, err, test.wantError)
			} else if err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestVersionedResourceSwitchOnUpgrade(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	const dir = "../../migrations"
	if err := migrate(ctx, conn, copyLegacyMigrationFixtures(t), "up"); err != nil {
		t.Fatal(err)
	}
	owner, other, active, archived, materialID, deletedID := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	old := time.Date(2025, 1, 15, 8, 0, 0, 0, time.UTC)
	deleted := old.Add(time.Hour)
	for _, fixture := range []struct {
		query string
		args  []any
	}{
		{`INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES($1,'learner','learner','fixture'),($2,'other','other','fixture')`, []any{owner, other}},
		{`INSERT INTO folders(id,owner_id,title,template_key,training_config,created_at,updated_at,deleted_at)
		   VALUES($1,$2,'Words','english_words','{"pool_size":7}',$5,$5,NULL),
		         ($3,$4,'Archived','english_words','{}',$5,$6,$6)`, []any{active, owner, archived, other, old, deleted}},
		{`INSERT INTO materials(id,folder_id,values,metadata,created_at,updated_at,deleted_at)
		   VALUES($1,$2,'{"foreign":"word","native":"translation"}','{"topic":"test"}',$5,$5,NULL),
		         ($3,$4,'{"foreign":"original"}','{}',$5,$6,$6)`, []any{materialID, active, deletedID, archived, old, deleted}},
		{`INSERT INTO user_material_progress(user_id,material_id,track,algorithm_key,algorithm_version,stage,version,learning_started_at,created_at,updated_at)
		   VALUES($1,$2,'default','english_basic',1,2,3,$3,$3,$3)`, []any{owner, materialID, old}},
	} {
		if _, err := conn.Exec(ctx, fixture.query, fixture.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	assertState := func(wantVersion, wantRows int) {
		t.Helper()
		var version, entries, hashes int
		var title string
		if err := conn.QueryRow(ctx, `SELECT (SELECT version FROM schema_migrations), (SELECT count(*) FROM resources),
			(SELECT count(*) FROM schema_migration_checksums WHERE version=28 AND applied),
			(SELECT title FROM folders WHERE id=$1)`, active).Scan(&version, &entries, &hashes, &title); err != nil || version != wantVersion || entries != wantRows || hashes != wantVersion-27 || title != "Words" {
			t.Fatalf("unexpected migration state %d, registry=%d, checksum=%d, title=%q (%v)", version, entries, hashes, title, err)
		}
	}
	assertState(27, 0)
	if _, err := conn.Exec(ctx, `CREATE FUNCTION corrupt_legacy_title() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
	  IF NEW.kind='folder' THEN UPDATE folders SET title='changed' WHERE id=NEW.id; END IF;
	  RETURN NEW;
	END;
	$$;
	CREATE TRIGGER corrupt_legacy_title AFTER INSERT ON resources FOR EACH ROW EXECUTE FUNCTION corrupt_legacy_title()`); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "resource-switch"), "legacy row parity mismatch")
	assertState(27, 0)
	if _, err := conn.Exec(ctx, `DROP TRIGGER corrupt_legacy_title ON resources;
	CREATE FUNCTION fail_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
		RAISE EXCEPTION 'forced deferred commit failure';
	END;
	$$;
	CREATE CONSTRAINT TRIGGER fail_at_commit AFTER INSERT ON schema_migration_checksums DEFERRABLE INITIALLY DEFERRED
		FOR EACH ROW WHEN (NEW.version=28) EXECUTE FUNCTION fail_at_commit()`); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "resource-switch"), "forced deferred commit failure")
	assertState(27, 0)
	if _, err := conn.Exec(ctx, "DROP TRIGGER fail_at_commit ON schema_migration_checksums"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "resource-rehearsal"); err != nil {
		t.Fatal(err)
	}
	assertState(27, 0)
	for i := 0; i < 2; i++ {
		if err := migrate(ctx, conn, dir, "resource-switch"); err != nil {
			t.Fatal(err)
		}
		assertState(28, 4)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "down"), "no automatic down")
	_, err := conn.Exec(ctx, `INSERT INTO users(id,nickname,nickname_normalized,password_hash)
		VALUES($1,'old writer','old writer','fixture')`, uuid.New())
	requireMigrationError(t, err, "account resource guard missing")
	_, err = conn.Exec(ctx, `INSERT INTO folders(id,owner_id,title,template_key)
		VALUES($1,$2,'old writer','english_words')`, uuid.New(), owner)
	requireMigrationError(t, err, "folders_resource_identity_fk")
	assertState(28, 4)
	var payload, topic string
	var pool, stage, rowVersion int
	var actualDeleted time.Time
	var activeOwner, archivedOwner uuid.UUID
	err = conn.QueryRow(ctx, `SELECT m.values->>'native',m.metadata->>'topic',(f.training_config->>'pool_size')::int,
		p.stage,p.version,a.deleted_at,r.owner_id,a.owner_id FROM materials m JOIN folders f ON f.id=m.folder_id
		JOIN resources r ON r.id=m.id JOIN resources a ON a.id=$1
		JOIN user_material_progress p ON p.material_id=m.id AND p.user_id=$2 AND p.track='default' AND p.plan_id IS NULL
		WHERE m.id=$3 AND f.id=$4 AND r.deleted_at IS NULL`, deletedID, owner, materialID, active).
		Scan(&payload, &topic, &pool, &stage, &rowVersion, &actualDeleted, &activeOwner, &archivedOwner)
	if err != nil || payload != "translation" || topic != "test" || pool != 7 || stage != 2 || rowVersion != 3 ||
		!actualDeleted.Equal(deleted) || activeOwner != owner || archivedOwner != other {
		t.Fatalf("switch changed identity, lifecycle, attributes or progress: %v", err)
	}
}

func newEnforcedResourceTestDB(t *testing.T) (context.Context, *pgx.Conn, *gorm.DB) {
	t.Helper()
	ctx, conn := newMigrationTestSchema(t)
	if err := migrate(ctx, conn, "../../migrations", "up"); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, "../../migrations", "resource-switch"); err != nil {
		t.Fatal(err)
	}
	var schema string
	if err := conn.QueryRow(ctx, "SELECT current_schema()").Scan(&schema); err != nil {
		t.Fatal(err)
	}
	cfg := conn.Config()
	cfg.RuntimeParams["search_path"] = schema
	pool := sql.OpenDB(stdlib.GetConnector(*cfg))
	t.Cleanup(func() { _ = pool.Close() })
	db, err := gorm.Open(postgres.New(postgres.Config{Conn: pool}), &gorm.Config{Logger: gormlog.Discard})
	if err != nil {
		t.Fatal(err)
	}
	if err := resourceregistry.BindSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	return ctx, conn, db
}

func createResourceTestUser(t *testing.T, ctx context.Context, db *gorm.DB, name string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := authpg.NewUserRepository(db).Create(ctx, authrepo.CreateUserParams{
		ID: id, Nickname: name, NicknameNormalized: name, PasswordHash: "fixture",
	}); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestEnforcedResourceRepositoriesOnPostgres(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	folders := folderpg.NewRepository(db)
	materials := materialpg.NewRepository(db)
	owner := createResourceTestUser(t, ctx, db, "owner")
	other := createResourceTestUser(t, ctx, db, "other")
	now := time.Now().UTC().Truncate(time.Microsecond)
	f := foldermodel.Folder{ID: uuid.New(), OwnerID: owner, Title: "Draft", TemplateKey: "english_words", CreatedAt: now, UpdatedAt: now}
	if err := folders.Create(ctx, f); err != nil {
		t.Fatalf("folder and registry must commit together: %v", err)
	}
	actual, err := folders.GetByID(ctx, f.ID)
	if err != nil || actual.OwnerID != owner || actual.Title != f.Title {
		t.Fatalf("folder authority lookup did not preserve its contract: %+v (%v)", actual, err)
	}
	for _, account := range []uuid.UUID{owner, other} {
		list, err := folders.ListByOwner(ctx, account)
		if err != nil || (account == owner && len(list) != 1) || (account == other && len(list) != 0) {
			t.Fatalf("folder authority listing for %s returned %d rows (%v)", account, len(list), err)
		}
	}
	newMaterial := func(parent uuid.UUID) materialmodel.Material {
		return materialmodel.Material{ID: uuid.New(), FolderID: parent, Difficulty: "medium", CreatedAt: now, UpdatedAt: now}
	}
	single, batch1, batch2 := newMaterial(f.ID), newMaterial(f.ID), newMaterial(f.ID)
	if err := materials.Create(ctx, single); err != nil {
		t.Fatal(err)
	}
	if err := materials.CreateBatch(ctx, []materialmodel.Material{batch1, batch2}); err != nil {
		t.Fatal(err)
	}
	var guards, entries int
	if err := conn.QueryRow(ctx, `SELECT (SELECT count(*) FROM resource_owner_guards),
		(SELECT count(*) FROM resources WHERE owner_id=$1 AND purged_at IS NULL AND deleted_at IS NULL AND created_at=$2)`,
		owner, now).Scan(&guards, &entries); err != nil || guards != 2 || entries != 4 {
		t.Fatalf("guards=%d active resources=%d (%v)", guards, entries, err)
	}
	if err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		first := newMaterial(f.ID)
		if err := materialpg.NewRepository(tx).Create(ctx, first); err != nil {
			return err
		}
		// Deliberately corrupt the legacy owner projection at the outer commit.
		return tx.Exec("UPDATE folders SET owner_id=? WHERE id=?", other, f.ID).Error
	}); err == nil {
		t.Fatal("corrupted outer transaction committed")
	} else {
		requireMigrationError(t, err, "resource owner or lifecycle mismatch")
	}
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM resources").Scan(&entries); err != nil || entries != 4 {
		t.Fatalf("deferred failure left registry rows: %d (%v)", entries, err)
	}
	if err := materials.Delete(ctx, single.ID); err != nil {
		t.Fatal(err)
	}
	if err := folders.Delete(ctx, f.ID); err != nil {
		t.Fatal(err)
	}
	if err := conn.QueryRow(ctx, `SELECT count(*) FROM resources r JOIN (
		SELECT id,deleted_at FROM folders UNION ALL SELECT id,deleted_at FROM materials
		) d USING (id) WHERE r.deleted_at IS NOT NULL AND r.deleted_at=d.deleted_at`).Scan(&entries); err != nil || entries != 4 {
		t.Fatalf("matched soft-deleted identities=%d (%v)", entries, err)
	}
}

func TestEnforcedResourceImportsOnPostgres(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "importer")
	other := createResourceTestUser(t, ctx, db, "other")
	folders := folderpg.NewRepository(db)
	library := folderservice.NewService(folders, foldertemplate.NewRegistry(foldertemplate.DefaultTemplates()))
	words, err := library.Create(ctx, owner, "Quick Import", "", "english_words")
	if err != nil {
		t.Fatal(err)
	}
	quick := materialimport.NewService(db)
	foreign, native := "word", "translation"
	req := materialimport.Request{CommandID: uuid.New(), Items: []materialimport.Item{{
		ClientID: "first-word", Values: map[string]*string{"foreign": &foreign, "native": &native},
	}}}
	if _, err := quick.Import(ctx, other, words.ID, req); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("cross-account import must be denied: %v", err)
	}
	first, err := quick.Import(ctx, owner, words.ID, req)
	if err != nil || first.Created != 1 || first.Items[0].MaterialID.Version() != 7 {
		t.Fatalf("quick import failed (%+v): %v", first, err)
	}
	replay, err := quick.Import(ctx, owner, words.ID, req)
	if err != nil || len(replay.Items) != 1 || replay.Items[0].MaterialID != first.Items[0].MaterialID {
		t.Fatalf("receipt replay changed the result: %+v (%v)", replay, err)
	}
	var registeredOwner uuid.UUID
	if err := conn.QueryRow(ctx, "SELECT owner_id FROM resources WHERE id=$1 AND kind='material'", first.Items[0].MaterialID).
		Scan(&registeredOwner); err != nil || registeredOwner != owner {
		t.Fatalf("quick import owner=%s (%v)", registeredOwner, err)
	}
	legacy := folderimporter.NewService(db, foldertemplate.NewRegistry(foldertemplate.DefaultTemplates()))
	imported, err := legacy.Import(ctx, owner, []byte(`{
		"format_version":1,"folder":{"name":"Legacy import","template":"english_words"},
		"items":[{"word":"existing","translation":"existing translated"}]
	}`))
	if err != nil || imported.ItemsCreated != 1 || imported.FolderID.Version() != 7 {
		t.Fatalf("legacy import did not commit its folder and cards: %+v (%v)", imported, err)
	}
	bulk := materialbulk.NewService(db)
	copyRequest := materialbulk.Request{CommandID: uuid.New(), Action: "copy",
		MaterialIDs: []uuid.UUID{first.Items[0].MaterialID}, TargetFolderID: imported.FolderID}
	copied, err := bulk.Apply(ctx, owner, words.ID, copyRequest)
	if err != nil || len(copied.MaterialIDs) != 1 || copied.MaterialIDs[0] == first.Items[0].MaterialID || copied.MaterialIDs[0].Version() != 7 {
		t.Fatalf("bulk did not create a new identity: %+v (%v)", copied, err)
	}
	again, err := bulk.Apply(ctx, owner, words.ID, copyRequest)
	if err != nil || len(again.MaterialIDs) != 1 || again.MaterialIDs[0] != copied.MaterialIDs[0] {
		t.Fatalf("bulk replay changed identity: %+v (%v)", again, err)
	}
	_, err = bulk.Apply(ctx, owner, imported.FolderID, materialbulk.Request{
		CommandID: uuid.New(), Action: "delete", MaterialIDs: copied.MaterialIDs,
	})
	if err != nil {
		t.Fatal(err)
	}
	var bulkDeleted bool
	if err := conn.QueryRow(ctx, `SELECT m.deleted_at IS NOT NULL AND m.deleted_at=r.deleted_at AND r.owner_id=$2
		FROM materials m JOIN resources r USING (id) WHERE m.id=$1`, copied.MaterialIDs[0], owner).Scan(&bulkDeleted); err != nil || !bulkDeleted {
		t.Fatalf("bulk delete did not match resource lifecycle: %t (%v)", bulkDeleted, err)
	}

	questions := interview.NewService(interview.NewStore(db))
	seed, err := questions.ImportSeed(ctx, owner, []string{"algorithms"})
	if err != nil || len(seed.FolderIDs) != 1 || len(seed.CreatedMaterials) == 0 {
		t.Fatalf("seed import failed (%+v): %v", seed, err)
	}
	originalFolder, id := seed.FolderIDs[0], seed.CreatedMaterials[0].ID
	if originalFolder.Version() != 7 || id.Version() != 7 {
		t.Fatalf("new seed identities should be v7: %s, %s", originalFolder, id)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO user_material_progress(user_id,material_id,track,algorithm_key,algorithm_version,stage,version,learning_started_at,created_at,updated_at)
		VALUES($1,$2,'default','interview_v1',1,2,3,now(),now(),now())`, owner, id); err != nil {
		t.Fatal(err)
	}
	if err := folders.Delete(ctx, originalFolder); err != nil {
		t.Fatal(err)
	}
	restored, err := questions.ImportSeed(ctx, owner, []string{"algorithms"})
	if err != nil || len(restored.FolderIDs) != 1 || restored.FolderIDs[0] == originalFolder || len(restored.CreatedMaterials) != 0 {
		t.Fatalf("reimport must make a new folder and preserve material identities (%+v): %v", restored, err)
	}
	var folder uuid.UUID
	var stage, version int
	if err := conn.QueryRow(ctx, `SELECT m.folder_id, r.owner_id, p.stage, p.version
		FROM materials m JOIN resources r USING(id)
		JOIN user_material_progress p ON p.material_id=m.id AND p.user_id=$1
		WHERE m.id=$2 AND m.deleted_at IS NULL AND r.deleted_at IS NULL`, owner, id).Scan(&folder, &registeredOwner, &stage, &version); err != nil || folder != restored.FolderIDs[0] || registeredOwner != owner || stage != 2 || version != 3 {
		t.Fatalf("reimport lost owner, progress or the original ID: folder=%s owner=%s stage=%d version=%d (%v)", folder, registeredOwner, stage, version, err)
	}
	destination, err := library.Create(ctx, owner, "Interview copy", "", "interview_questions")
	if err != nil {
		t.Fatal(err)
	}
	questionCopy, err := questions.CopyQuestion(ctx, owner, folder, id, interview.CopyRequest{TargetFolderID: destination.ID})
	if err != nil || questionCopy.MaterialID == id || questionCopy.MaterialID.Version() != 7 {
		t.Fatalf("Interview copy failed: %+v (%v)", questionCopy, err)
	}
	var ownedProfile, progressCopied bool
	if err := conn.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM interview_question_profiles p JOIN resources r ON r.id=p.material_id
		WHERE p.material_id=$1 AND p.folder_id=$2 AND p.owner_id=$3 AND r.owner_id=$3 AND p.seed_key IS NULL),
		EXISTS(SELECT 1 FROM user_material_progress WHERE material_id=$1)`, questionCopy.MaterialID, destination.ID, owner).
		Scan(&ownedProfile, &progressCopied); err != nil || !ownedProfile || progressCopied {
		t.Fatalf("Interview copy profile/progress contract changed: %t/%t (%v)", ownedProfile, progressCopied, err)
	}
}

func TestEnforcedResourceCreateAndFolderDeleteBothOrders(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "author")
	for _, deleteFirst := range []bool{false, true} {
		name := "create-first"
		if deleteFirst {
			name = "delete-first"
		}
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
			defer cancel()
			f := foldermodel.Folder{ID: uuid.New(), OwnerID: owner, Title: name, TemplateKey: "english_words"}
			if err := folderpg.NewRepository(db).Create(ctx, f); err != nil {
				t.Fatal(err)
			}
			m := materialmodel.Material{ID: uuid.New(), FolderID: f.ID, Difficulty: "medium"}
			firstOperation := func(tx *gorm.DB) error { return materialpg.NewRepository(tx).Create(ctx, m) }
			secondOperation := func(tx *gorm.DB) error { return folderpg.NewRepository(tx).Delete(ctx, f.ID) }
			if deleteFirst {
				firstOperation, secondOperation = secondOperation, firstOperation
			}
			first := db.WithContext(ctx).Begin()
			if first.Error != nil {
				t.Fatal(first.Error)
			}
			defer first.Rollback()
			var firstPID int
			if err := first.Raw("SELECT pg_backend_pid()").Scan(&firstPID).Error; err != nil {
				t.Fatal(err)
			}
			if err := firstOperation(first); err != nil {
				t.Fatal(err)
			}
			secondPID := make(chan int, 1)
			done := make(chan error, 1)
			go func() {
				done <- db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
					var pid int
					if err := tx.Raw("SELECT pg_backend_pid()").Scan(&pid).Error; err != nil {
						return err
					}
					secondPID <- pid
					return secondOperation(tx)
				})
			}()
			var competingPID int
			select {
			case competingPID = <-secondPID:
			case err := <-done:
				t.Fatalf("competing session could not reach its operation: %v", err)
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}
			// Observe a real PostgreSQL wait before releasing the first operation.
			tick := time.NewTicker(20 * time.Millisecond)
			defer tick.Stop()
			for {
				var blocked bool
				if err := conn.QueryRow(ctx, "SELECT $1 = ANY(pg_blocking_pids($2))", firstPID, competingPID).Scan(&blocked); err != nil {
					t.Fatal(err)
				}
				if blocked {
					break
				}
				select {
				case err := <-done:
					t.Fatalf("competing operation completed before the first transaction: %v", err)
				case <-ctx.Done():
					t.Fatal(ctx.Err())
				case <-tick.C:
				}
			}
			if err := first.Commit().Error; err != nil {
				t.Fatal(err)
			}
			select {
			case err := <-done:
				if (deleteFirst && !errors.Is(err, material.ErrFolderNotFound)) || (!deleteFirst && err != nil) {
					t.Fatalf("unexpected order outcome: %v", err)
				}
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}
			var registered, domain, deletedTogether bool
			err := conn.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM resources WHERE id=$1),
				EXISTS(SELECT 1 FROM materials WHERE id=$1),
				EXISTS(SELECT 1 FROM materials m JOIN resources r USING(id)
					JOIN resources parent ON parent.id=m.folder_id WHERE m.id=$1 AND m.deleted_at=r.deleted_at AND r.deleted_at=parent.deleted_at)`, m.ID).
				Scan(&registered, &domain, &deletedTogether)
			if err != nil || registered != !deleteFirst || domain != !deleteFirst || deletedTogether != !deleteFirst {
				t.Fatalf("write left partial or active material: registry=%t domain=%t deletedTogether=%t (%v)", registered, domain, deletedTogether, err)
			}
		})
	}
}

func TestEnforcedResourceWriteStopsOnOwnerLock(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "writer")
	other := createResourceTestUser(t, ctx, db, "independent")
	hold, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer hold.Rollback(context.Background())
	if _, err := hold.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", owner); err != nil {
		t.Fatal(err)
	}
	if err := folderpg.NewRepository(db).Create(ctx, foldermodel.Folder{
		ID: uuid.New(), OwnerID: other, Title: "Independent fixture", TemplateKey: "english_words",
	}); err != nil {
		t.Fatalf("one account's lock blocked an independent owner: %v", err)
	}
	bounded, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	f := foldermodel.Folder{ID: uuid.New(), OwnerID: owner, Title: "Blocked fixture", TemplateKey: "english_words"}
	err = folderpg.NewRepository(db).Create(bounded, f)
	var sqlError interface{ SQLState() string }
	if !errors.As(err, &sqlError) || sqlError.SQLState() != "55P03" || bounded.Err() != nil {
		t.Fatalf("expected a PostgreSQL lock timeout before the request deadline, got %v", err)
	}
	folders := folderhandler.NewHandler(folderservice.NewService(folderpg.NewRepository(db),
		foldertemplate.NewRegistry(foldertemplate.DefaultTemplates())))
	router := gin.New()
	router.POST("/folders", func(c *gin.Context) {
		c.Set("user_id", owner)
		folders.Create(c)
	})
	request := httptest.NewRequest(http.MethodPost, "/folders",
		strings.NewReader(`{"title":"Held account","template_key":"english_words"}`)).WithContext(bounded)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusServiceUnavailable || response.Header().Get("Retry-After") != "1" ||
		response.Body.String() != `{"error":"service_unavailable"}` {
		t.Fatalf("lock timeout response: %d, %q, %s", response.Code, response.Header().Get("Retry-After"), response.Body)
	}
	if err := hold.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	var rows int
	if err := conn.QueryRow(ctx, `SELECT (SELECT count(*) FROM folders WHERE id=$1)
		+ (SELECT count(*) FROM resources WHERE id=$1)`, f.ID).Scan(&rows); err != nil || rows != 0 {
		t.Fatalf("lock timeout left partial records: %d (%v)", rows, err)
	}
	if err := folderpg.NewRepository(db).Create(ctx, f); err != nil {
		t.Fatalf("after the lock clears a new operation should complete: %v", err)
	}
}

func TestEnforcedResourceSchemaRejectsInactiveGuard(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	if _, err := conn.Exec(ctx, "ALTER TABLE users DISABLE TRIGGER account_resource_guard"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, resourceregistry.BindSchema(ctx, db), "4/5 guards enabled")
}

type resourceEventRecorder []analytics.Event

func (r *resourceEventRecorder) Publish(_ context.Context, event analytics.Event) {
	*r = append(*r, event)
}

func TestEnforcedResourceImportRetriesAbortedCommitAndPublishesOnce(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "importer")
	folders := folderservice.NewService(folderpg.NewRepository(db), foldertemplate.NewRegistry(foldertemplate.DefaultTemplates()))
	f, err := folders.Create(ctx, owner, "Words", "", "english_words")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `CREATE SEQUENCE import_attempt;
	CREATE FUNCTION abort_import_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
	  CASE nextval('import_attempt')
	    WHEN 1 THEN RAISE EXCEPTION 'serialization fixture' USING ERRCODE='40001';
	    WHEN 2 THEN RAISE EXCEPTION 'deadlock fixture' USING ERRCODE='40P01';
	    ELSE RETURN NULL;
	  END CASE;
	END;
	$$;
	CREATE CONSTRAINT TRIGGER abort_import_attempt AFTER INSERT ON material_import_commands
	  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION abort_import_attempt()`); err != nil {
		t.Fatal(err)
	}
	service := materialimport.NewService(db)
	var events resourceEventRecorder
	service.SetPublisher(&events)
	foreign, native := "word", "translation"
	req := materialimport.Request{CommandID: uuid.New(), Items: []materialimport.Item{{
		ClientID: "first", Values: map[string]*string{"foreign": &foreign, "native": &native},
	}}}
	result, err := service.Import(ctx, owner, f.ID, req)
	if err != nil || result.Created != 1 || len(result.Items) != 1 {
		t.Fatalf("retry did not return the committed import: %+v (%v)", result, err)
	}
	id := result.Items[0].MaterialID
	replay, err := service.Import(ctx, owner, f.ID, req)
	if err != nil || len(replay.Items) != 1 || replay.Items[0].MaterialID != id {
		t.Fatalf("retry did not preserve the receipt: %+v (%v)", replay, err)
	}
	var attempts, receipts, registryRows, domainRows int
	if err := conn.QueryRow(ctx, `SELECT (SELECT last_value FROM import_attempt),
		(SELECT count(*) FROM material_import_commands), (SELECT count(*) FROM resources WHERE kind='material'),
		(SELECT count(*) FROM materials WHERE folder_id=$1 AND id=$2)`, f.ID, id).
		Scan(&attempts, &receipts, &registryRows, &domainRows); err != nil ||
		attempts != 3 || receipts != 1 || registryRows != 1 || domainRows != 1 {
		t.Fatalf("commit/replay counts: attempts=%d receipts=%d registry=%d domain=%d (%v)", attempts, receipts, registryRows, domainRows, err)
	}
	if len(events) != 1 || events[0].EventName != analytics.MaterialCreated || events[0].MaterialID != id.String() {
		t.Fatalf("an aborted attempt or replay emitted an event: %+v", events)
	}
}

func TestEnforcedResourceRetryBudgetAndCancellation(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	if _, err := conn.Exec(ctx, "CREATE TABLE retry_probe(id integer PRIMARY KEY CHECK(id > 0))"); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name, statement, state string
		attempts               int
		busy                   bool
	}{
		{"transient", `DO $$ BEGIN RAISE EXCEPTION 'fixture' USING ERRCODE='40P01'; END $$`, "40P01", 3, true},
		{"constraint", "INSERT INTO retry_probe VALUES(0)", "23514", 1, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			attempts := 0
			err := resourceregistry.Transact(ctx, db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
				attempts++
				if err := tx.Exec("INSERT INTO retry_probe VALUES(1)").Error; err != nil {
					return err
				}
				return tx.Exec(test.statement).Error
			})
			var sqlError interface{ SQLState() string }
			if !errors.As(err, &sqlError) || sqlError.SQLState() != test.state || attempts != test.attempts ||
				errors.Is(err, resourceregistry.ErrBusy) != test.busy {
				t.Fatalf("attempts=%d, err=%v", attempts, err)
			}
			var rows int
			if err := conn.QueryRow(ctx, "SELECT count(*) FROM retry_probe").Scan(&rows); err != nil || rows != 0 {
				t.Fatalf("failed transaction left a row: %d (%v)", rows, err)
			}
		})
	}

	retryCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	attempts := 0
	err := resourceregistry.Transact(retryCtx, db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		attempts++
		cancel()
		return tx.Exec("SELECT 1").Error
	})
	if !errors.Is(err, context.Canceled) || attempts != 1 {
		t.Fatalf("cancellation was not honored: attempts=%d, err=%v", attempts, err)
	}
}

type privateSelectCounter struct {
	gormlog.Interface
	selects, statements int
}

func (l *privateSelectCounter) Trace(_ context.Context, _ time.Time, query func() (string, int64), _ error) {
	l.statements++
	sqlText, _ := query()
	if strings.HasPrefix(sqlText, "SELECT ") {
		l.selects++
	}
}

func TestEnforcedPrivateCardBatchUsesOneSelect(t *testing.T) {
	ctx, _, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "batch-owner")
	other := createResourceTestUser(t, ctx, db, "batch-visitor")
	folders := folderpg.NewRepository(db)
	f, err := folderservice.NewService(folders, foldertemplate.NewRegistry(foldertemplate.DefaultTemplates())).Create(ctx, owner, "Batch", "", "english_words")
	if err != nil {
		t.Fatal(err)
	}
	foreign, native := "word", "translation"
	inputs := make([]materialservice.CreateInput, 200)
	for i := range inputs {
		inputs[i] = materialservice.CreateInput{
			Values: map[string]*string{"foreign": &foreign, "native": &native}, Difficulty: materialmodel.DifficultyMedium,
		}
	}
	cards, err := materialservice.NewService(materialpg.NewRepository(db), folders).CreateMany(ctx, owner, f.ID, inputs)
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]uuid.UUID, len(cards))
	for i, card := range cards {
		ids[len(cards)-1-i] = card.ID
	}
	logger := &privateSelectCounter{Interface: gormlog.Discard}
	repo := materialpg.NewRepository(db.Session(&gorm.Session{Logger: logger}))
	for _, count := range []int{1, 10, 100, 200} {
		logger.selects = 0
		rows, err := repo.ListInOrderForOwner(ctx, ids[:count], owner)
		if err != nil || len(rows) != count || logger.selects != 1 {
			t.Fatalf("batch %d returned %d rows in %d SELECTs: %v", count, len(rows), logger.selects, err)
		}
		for i, row := range rows {
			if row.ID != ids[i] {
				t.Fatalf("batch %d reordered candidate at %d", count, i)
			}
		}
	}
	if rows, err := repo.ListInOrderForOwner(ctx, ids, other); !errors.Is(err, material.ErrNotFound) || len(rows) != 0 {
		t.Fatalf("foreign batch returned %d rows: %v", len(rows), err)
	}
}

func TestEnforcedResourceTrainingAndDashboardOnPostgres(t *testing.T) {
	ctx, conn, db := newEnforcedResourceTestDB(t)
	owner := createResourceTestUser(t, ctx, db, "learner")
	other := createResourceTestUser(t, ctx, db, "other")
	folders := folderpg.NewRepository(db)
	library := folderservice.NewService(folders, foldertemplate.NewRegistry(foldertemplate.DefaultTemplates()))
	f, err := library.Create(ctx, owner, "Words", "", "english_words")
	if err != nil {
		t.Fatal(err)
	}
	foreign, native := "word", "translation"
	cards := materialservice.NewService(materialpg.NewRepository(db), folders)
	card, err := cards.CreateWithDifficulty(ctx, owner, f.ID, map[string]*string{"foreign": &foreign, "native": &native}, nil, "medium")
	if err != nil {
		t.Fatal(err)
	}
	page := dashboard.MaterialsQuery{Limit: 10, Sort: "created_at", Direction: "asc"}
	probe := db.WithContext(ctx).Begin()
	if probe.Error != nil {
		t.Fatal(probe.Error)
	}
	defer probe.Rollback()
	// The deferred trigger forbids committing this inconsistent projection.
	// Reading inside the probe shows which column the services actually trust.
	if err := probe.Exec("UPDATE folders SET owner_id=? WHERE id=?", other, f.ID).Error; err != nil {
		t.Fatal(err)
	}
	training := trainingservice.NewService(trainingpg.NewRuntimeStore(probe))
	if _, err := training.FolderDefaults(ctx, owner, f.ID); err != nil {
		t.Fatalf("training must follow the registry owner: %v", err)
	}
	if _, err := training.FolderDefaults(ctx, other, f.ID); !errors.Is(err, trainingrepo.ErrNotFound) {
		t.Fatalf("training accepted legacy owner: %v", err)
	}
	if err := trainingpg.NewRuntimeStore(probe).Transact(ctx, owner, func(tx trainingrepo.Tx) error {
		m, err := tx.Material(card.ID)
		if err == nil && m.ID != card.ID {
			t.Fatalf("unexpected material: %s", m.ID)
		}
		return err
	}); err != nil {
		t.Fatalf("training material must follow the registry owner: %v", err)
	}
	projected := dashboard.NewStore(probe)
	overview, err := projected.Library(ctx, owner)
	if err != nil || overview.Totals.FolderCount != 1 || overview.Totals.MaterialCount != 1 || overview.Folders[0].OwnerID != owner {
		t.Fatalf("dashboard must follow the registry owner: %+v (%v)", overview, err)
	}
	overview, err = projected.Library(ctx, other)
	if err != nil || len(overview.Folders) != 0 {
		t.Fatalf("dashboard listed another user's folder: %+v (%v)", overview, err)
	}
	items, err := projected.FolderMaterials(ctx, owner, f.ID, page)
	if err != nil || len(items.Items) != 1 || items.Items[0].ID != card.ID || items.Items[0].Progress != nil {
		t.Fatalf("unexpected owner's material page: %+v (%v)", items, err)
	}
	if _, err := projected.FolderMaterials(ctx, other, f.ID, page); !errors.Is(err, dashboard.ErrNotFound) {
		t.Fatalf("dashboard exposed material page to legacy owner: %v", err)
	}
	if err := probe.Rollback().Error; err != nil {
		t.Fatal(err)
	}

	training = trainingservice.NewService(trainingpg.NewRuntimeStore(db))
	key := "english_basic"
	req := trainingservice.CreatePlanRequest{AlgorithmKey: &key, SourceFolderIDs: []uuid.UUID{f.ID}}
	if _, err := training.CreatePlan(ctx, other, req); !errors.Is(err, trainingrepo.ErrNotFound) {
		t.Fatalf("another user created a plan: %v", err)
	}
	plan, err := training.CreatePlan(ctx, owner, req)
	if err != nil {
		t.Fatal(err)
	}
	started, err := training.StartCombined(ctx, owner, trainingservice.CombinedRequest{
		Sources: []trainingservice.CombinedSource{{FolderID: f.ID, PlanID: &plan.ID}},
	})
	if err != nil || started.Current == nil || started.Current.Presentation.MaterialID != card.ID {
		t.Fatalf("unexpected first training card: %+v (%v)", started, err)
	}
	if err := trainingpg.NewRuntimeStore(db).Transact(ctx, other, func(tx trainingrepo.Tx) error {
		session := started.Current.SessionID
		if _, err := tx.Items(session); !errors.Is(err, trainingrepo.ErrNotFound) {
			t.Fatalf("another actor read training items: %v", err)
		}
		if _, err := tx.Summary(session); !errors.Is(err, trainingrepo.ErrNotFound) {
			t.Fatalf("another actor read the session summary: %v", err)
		}
		if err := tx.SaveItem(trainingmodel.SessionItem{SessionID: session, MaterialID: card.ID, State: "completed"}); !errors.Is(err, trainingrepo.ErrNotFound) {
			t.Fatalf("another actor changed a training item: %v", err)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `CREATE SEQUENCE grade_attempt;
	CREATE FUNCTION abort_first_grade() RETURNS trigger LANGUAGE plpgsql AS $$
	BEGIN
	  IF nextval('grade_attempt') = 1 THEN
	    RAISE EXCEPTION 'grade serialization fixture' USING ERRCODE='40001';
	  END IF;
	  RETURN NULL;
	END;
	$$;
	CREATE CONSTRAINT TRIGGER abort_first_grade AFTER INSERT ON training_commands
	  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION abort_first_grade()`); err != nil {
		t.Fatal(err)
	}
	var analyticsEvents resourceEventRecorder
	training.SetPublisher(&analyticsEvents)
	shown := started.Current.Presentation
	commandID := uuid.New()
	result, err := training.Act(ctx, owner, started.Current.SessionID, trainingservice.ActionRequest{
		CommandID: commandID, PresentationID: shown.ID, ExpectedVersion: shown.ProgressVersion, Action: algorithm.Correct,
	})
	if err != nil || result.Event.MaterialID != card.ID {
		t.Fatalf("grade did not use the existing card UUID: %+v (%v)", result.Event, err)
	}
	var gradeAttempts, gradeRows, receipts int
	if err := conn.QueryRow(ctx, `SELECT (SELECT last_value FROM grade_attempt),
		(SELECT count(*) FROM training_events WHERE command_id=$1),
		(SELECT count(*) FROM training_commands WHERE command_id=$1)`, commandID).Scan(&gradeAttempts, &gradeRows, &receipts); err != nil ||
		gradeAttempts != 2 || gradeRows != 1 || receipts != 1 {
		t.Fatalf("grade retry repeated an effect: attempts=%d grades=%d receipts=%d (%v)", gradeAttempts, gradeRows, receipts, err)
	}
	var answerEvents int
	for _, event := range analyticsEvents {
		if event.EventName == analytics.TrainingAnswered {
			answerEvents++
		}
	}
	if answerEvents != 1 {
		t.Fatalf("expected one analytics answer after grade commit, got %d", answerEvents)
	}
	undo, err := training.Undo(ctx, owner, trainingservice.UndoRequest{
		CommandID: uuid.New(), EventID: result.Event.ID, SessionIDs: []uuid.UUID{started.Current.SessionID},
	})
	if err != nil || undo.Current == nil || undo.Current.Presentation.MaterialID != card.ID || undo.Current.Presentation.ProgressVersion <= shown.ProgressVersion {
		t.Fatalf("Undo did not restore the same card with a newer progress version: %+v (%v)", undo, err)
	}
	var answered, undoneAt, exposesProgress bool
	if err := conn.QueryRow(ctx, `SELECT
		EXISTS(SELECT 1 FROM training_events WHERE id=$1 AND user_id=$2 AND material_id=$3),
		EXISTS(SELECT 1 FROM training_events WHERE id=$1 AND undone_at IS NOT NULL),
		EXISTS(SELECT 1 FROM user_material_progress WHERE user_id=$2 AND material_id=$3 AND track='default' AND plan_id IS NULL AND correct_count=0)`,
		result.Event.ID, owner, card.ID).Scan(&answered, &undoneAt, &exposesProgress); err != nil || !answered || !undoneAt || !exposesProgress {
		t.Fatalf("grade/Undo altered default progress identity or history (%t/%t/%t): %v", answered, undoneAt, exposesProgress, err)
	}

	counter := &privateSelectCounter{Interface: gormlog.Discard}
	instrumented := db.Session(&gorm.Session{Logger: counter})
	measuredTraining := trainingservice.NewService(trainingpg.NewRuntimeStore(instrumented))
	active := undo.Current.Presentation
	grade := trainingservice.ActionRequest{CommandID: uuid.New(), PresentationID: active.ID, ExpectedVersion: active.ProgressVersion, Action: algorithm.Correct}
	var measuredGradeID uuid.UUID
	for _, measure := range []struct {
		name string
		run  func() error
	}{
		{"normal grade", func() error {
			result, err := measuredTraining.Act(ctx, owner, started.Current.SessionID, grade)
			measuredGradeID = result.Event.ID
			return err
		}},
		{"grade receipt replay", func() error {
			result, err := measuredTraining.Act(ctx, owner, started.Current.SessionID, grade)
			if err == nil && (measuredGradeID == uuid.Nil || result.Event.ID != measuredGradeID) {
				t.Fatal("measured replay did not use the committed event")
			}
			return err
		}},
		{"owned folder materials", func() error {
			_, err := dashboard.NewStore(instrumented).FolderMaterials(ctx, owner, f.ID, page)
			return err
		}},
	} {
		counter.selects, counter.statements = 0, 0
		startedAt := time.Now()
		if err := measure.run(); err != nil {
			t.Fatalf("measure %s: %v", measure.name, err)
		}
		t.Logf("SQL evidence for %s: %d GORM statements, %d SELECT, elapsed %s", measure.name, counter.statements, counter.selects, time.Since(startedAt))
	}
}

func TestResourceRehearsalWriterFreezeBothOrders(t *testing.T) {
	ctx, conn := newMigrationTestSchema(t)
	dir := "../../migrations"
	if err := migrate(ctx, conn, dir, "up"); err != nil {
		t.Fatal(err)
	}
	var schema string
	if err := conn.QueryRow(ctx, `SELECT current_schema()`).Scan(&schema); err != nil {
		t.Fatal(err)
	}
	writer, err := pgx.Connect(ctx, os.Getenv("TRAINING_TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal("connect competing PostgreSQL session failed")
	}
	defer writer.Close(context.Background())
	if _, err := writer.Exec(ctx, `SET search_path TO `+pgx.Identifier{schema}.Sanitize()); err != nil {
		t.Fatal(err)
	}
	const insert = `INSERT INTO users(id,nickname,nickname_normalized,password_hash) VALUES($1,$2,$2,'fixture')`
	first, err := writer.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Rollback(context.Background())
	if _, err := first.Exec(ctx, insert, uuid.New(), "first"); err != nil {
		t.Fatal(err)
	}
	requireMigrationError(t, migrate(ctx, conn, dir, "resource-rehearsal"), "lock timeout")
	if err := first.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, conn, dir, "resource-rehearsal"); err != nil {
		t.Fatal(err)
	}

	freeze, err := beginMigration(ctx, conn)
	if err != nil {
		t.Fatal(err)
	}
	defer freeze.Rollback(context.Background())
	if err := lockResourceSources(ctx, freeze); err != nil {
		t.Fatal(err)
	}
	err = pgx.BeginFunc(ctx, writer, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout='250ms'`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, insert, uuid.New(), "second")
		return err
	})
	requireMigrationError(t, err, "lock timeout")
	if err := freeze.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := writer.Exec(ctx, insert, uuid.New(), "second"); err != nil {
		t.Fatal(err)
	}
}
