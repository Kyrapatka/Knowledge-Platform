package resourceregistry

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Kind string

const (
	Folder   Kind = "folder"
	Material Kind = "material"
)

type Entry struct {
	ID        uuid.UUID
	Kind      Kind
	OwnerID   uuid.UUID
	CreatedAt time.Time
}

type enabledSchema struct{}

const schemaPlugin = "knowledge-platform-resource-registry"

func (enabledSchema) Name() string              { return schemaPlugin }
func (enabledSchema) Initialize(*gorm.DB) error { return nil }

// BindSchema is called before serving requests. Changing the schema requires
// stopped writers and a fresh startup. GORM sessions, including nested
// transactions and request contexts, share the database's plugin configuration.
func BindSchema(ctx context.Context, db *gorm.DB) error {
	var state struct {
		Present         int
		Ready           int
		Triggers        int
		EnabledTriggers int
	}
	if err := db.WithContext(ctx).Raw(`
		WITH identity AS (
			SELECT count(*) AS present,
				count(*) FILTER (WHERE convalidated AND contype='f' AND confrelid=to_regclass('resources')) AS ready
			FROM pg_constraint
			WHERE (conrelid=to_regclass('folders') AND conname='folders_resource_identity_fk')
			   OR (conrelid=to_regclass('materials') AND conname='materials_resource_identity_fk')
		), guards AS (
			SELECT count(*) AS triggers, count(*) FILTER (WHERE tgenabled IN ('O','A')) AS enabled_triggers
			FROM pg_trigger
			WHERE (tgrelid=to_regclass('resources') AND tgname IN ('resource_identity_immutable','resources_domain_consistency'))
			   OR (tgrelid=to_regclass('folders') AND tgname='folders_domain_consistency')
			   OR (tgrelid=to_regclass('materials') AND tgname='materials_domain_consistency')
			   OR (tgrelid=to_regclass('users') AND tgname='account_resource_guard')
		)
		SELECT * FROM identity CROSS JOIN guards
	`).Scan(&state).Error; err != nil {
		return fmt.Errorf("inspect resource registry schema: %w", err)
	}
	switch {
	case state.Present == 0 && state.Triggers == 0:
		return nil
	case state.Ready == 2 && state.EnabledTriggers == 5:
		return db.Use(enabledSchema{})
	default:
		return fmt.Errorf("incomplete resource registry schema: %d/2 identity constraints validated, %d/5 guards enabled", state.Ready, state.EnabledTriggers)
	}
}

func Enabled(db *gorm.DB) bool {
	_, enabled := db.Config.Plugins[schemaPlugin]
	return enabled
}

// CreateGuard is used after inserting a new account inside the same transaction.
func CreateGuard(tx *gorm.DB, owner uuid.UUID) error {
	return tx.Exec("INSERT INTO resource_owner_guards(owner_id) VALUES (?)", owner).Error
}

// LockOwner acquires the account row (R11) before the owner guard (R40).
// Use UPDATE on the account when the operation also serializes with the legacy learner path.
func LockOwner(tx *gorm.DB, owner uuid.UUID, account string) error {
	return LockOwners(tx, []uuid.UUID{owner}, account)
}

// LockOwners takes each rank for the whole set before moving to the next rank.
// The caller supplies unique owners prepared from the operation's inputs.
func LockOwners(tx *gorm.DB, owners []uuid.UUID, account string) error {
	var accounts []uuid.UUID
	if err := tx.Table("users").Where("id IN ?", owners).Order("id").
		Clauses(clause.Locking{Strength: account}).Pluck("id", &accounts).Error; err != nil {
		return err
	}
	if len(accounts) != len(owners) {
		return fmt.Errorf("resource account set changed")
	}
	var guards []uuid.UUID
	if err := tx.Table("resource_owner_guards").Where("owner_id IN ?", owners).Order("owner_id").
		Clauses(clause.Locking{Strength: "UPDATE"}).Pluck("owner_id", &guards).Error; err != nil {
		return err
	}
	if len(guards) != len(owners) {
		return fmt.Errorf("resource owner guard missing")
	}
	return nil
}

// ActiveOwner reads the advisory owner before acquiring the owner lock set.
func ActiveOwner(tx *gorm.DB, kind Kind, id uuid.UUID) (uuid.UUID, error) {
	var key struct{ OwnerID uuid.UUID }
	query := tx.Table("resources").Select("owner_id").
		Where("id = ? AND kind = ? AND deleted_at IS NULL AND purged_at IS NULL", id, kind)
	err := query.Take(&key).Error
	return key.OwnerID, err
}

// LockActive acquires an R50 row after the caller has locked the expected owner.
func LockActive(tx *gorm.DB, kind Kind, id, owner uuid.UUID) error {
	return LockActiveSet(tx, kind, []uuid.UUID{id}, owner)
}

// LockActiveSet locks a set of distinct resources of the same kind in ID order.
func LockActiveSet(tx *gorm.DB, kind Kind, ids []uuid.UUID, owner uuid.UUID) error {
	var locked []uuid.UUID
	if err := tx.Table("resources").Where("id IN ? AND kind=? AND owner_id=? AND deleted_at IS NULL AND purged_at IS NULL", ids, kind, owner).
		Order("id").Clauses(clause.Locking{Strength: "UPDATE"}).Pluck("id", &locked).Error; err != nil {
		return err
	}
	if len(locked) != len(ids) {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func Insert(tx *gorm.DB, entries []Entry) error {
	return tx.Table("resources").CreateInBatches(&entries, 250).Error
}

func MarkDeleted(tx *gorm.DB, ids []uuid.UUID, now time.Time) error {
	return tx.Table("resources").Where("id IN ?", ids).Update("deleted_at", now).Error
}
