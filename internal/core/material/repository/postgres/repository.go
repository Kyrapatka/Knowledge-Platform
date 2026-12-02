package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	material "github.com/Kyrapatka/knowledge-platform/internal/core/material"
	materialmodel "github.com/Kyrapatka/knowledge-platform/internal/core/material/model"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/access"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(
	db *gorm.DB,
) *Repository {
	return &Repository{
		db: db,
	}
}

func (r *Repository) Create(
	ctx context.Context,
	m materialmodel.Material,
) error {
	model, err := toModel(m)
	if err != nil {
		return err
	}

	return resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		if resourceregistry.Enabled(tx) {
			return createRegisteredMaterials(tx, []materialModel{model})
		}
		var owner struct{ ID uuid.UUID }
		if err := tx.Table("folders").Select("owner_id AS id").Where("id=? AND deleted_at IS NULL", m.FolderID).Take(&owner).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return material.ErrFolderNotFound
			}
			return err
		}
		if err := authpg.LockRequestAccount(tx, owner.ID); err != nil {
			return err
		}
		// Recheck after locking: folder deletion may have committed while we waited.
		var count int64
		if err := tx.Table("folders").Where("id=? AND deleted_at IS NULL", m.FolderID).Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return material.ErrFolderNotFound
		}
		return tx.Create(&model).Error
	})
}

func (r *Repository) CreateBatch(
	ctx context.Context,
	materials []materialmodel.Material,
) error {
	if len(materials) == 0 {
		return nil
	}
	models := make([]materialModel, 0, len(materials))
	for _, materialEntity := range materials {
		model, err := toModel(materialEntity)
		if err != nil {
			return err
		}
		models = append(models, model)
	}
	return resourceregistry.Transact(ctx, r.db, resourceregistry.ImportRetry, func(tx *gorm.DB) error {
		if resourceregistry.Enabled(tx) {
			return createRegisteredMaterials(tx, models)
		}
		var owner struct{ ID uuid.UUID }
		if err := tx.Table("folders").Select("owner_id AS id").Where("id=? AND deleted_at IS NULL", materials[0].FolderID).Take(&owner).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return material.ErrFolderNotFound
			}
			return err
		}
		if err := authpg.LockRequestAccount(tx, owner.ID); err != nil {
			return err
		}
		var count int64
		if err := tx.Table("folders").Where("id=? AND deleted_at IS NULL", materials[0].FolderID).Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return material.ErrFolderNotFound
		}
		return tx.CreateInBatches(&models, 250).Error
	})
}

func createRegisteredMaterials(tx *gorm.DB, models []materialModel) error {
	var parents []uuid.UUID
	parentSet := make(map[uuid.UUID]struct{})
	for _, model := range models {
		if _, exists := parentSet[model.FolderID]; !exists {
			parentSet[model.FolderID] = struct{}{}
			parents = append(parents, model.FolderID)
		}
	}
	type parentRow struct{ ID, OwnerID uuid.UUID }
	var planned []parentRow
	query := func() *gorm.DB {
		return tx.Table("resources").Select("id, owner_id").Order("id").
			Where("id IN ? AND kind='folder' AND deleted_at IS NULL AND purged_at IS NULL", parents)
	}
	if err := query().Find(&planned).Error; err != nil {
		return err
	}
	if len(planned) != len(parents) {
		return material.ErrFolderNotFound
	}
	var owners []uuid.UUID
	ownerSet := make(map[uuid.UUID]struct{})
	for _, parent := range planned {
		if _, exists := ownerSet[parent.OwnerID]; !exists {
			ownerSet[parent.OwnerID] = struct{}{}
			owners = append(owners, parent.OwnerID)
		}
	}
	if principal, present := auth.RequestSessionFrom(tx.Statement.Context); present {
		if len(owners) != 1 || owners[0] != principal.UserID {
			return material.ErrFolderNotFound
		}
		if err := authpg.LockRequestAccount(tx, principal.UserID); err != nil {
			return err
		}
	}
	if err := resourceregistry.LockOwners(tx, owners, "UPDATE"); err != nil {
		return err
	}
	var locked []parentRow
	if err := query().Clauses(clause.Locking{Strength: "UPDATE"}).Find(&locked).Error; err != nil {
		return err
	}
	if len(locked) != len(planned) {
		return material.ErrFolderNotFound
	}
	parentOwners := make(map[uuid.UUID]uuid.UUID, len(locked))
	for i, parent := range locked {
		if planned[i] != parent {
			return material.ErrFolderNotFound
		}
		parentOwners[parent.ID] = parent.OwnerID
	}
	entries := make([]resourceregistry.Entry, 0, len(models))
	now := tx.NowFunc()
	for i := range models {
		model := &models[i]
		if model.CreatedAt.IsZero() {
			model.CreatedAt = now
		}
		entries = append(entries, resourceregistry.Entry{
			ID: model.ID, Kind: resourceregistry.Material, OwnerID: parentOwners[model.FolderID], CreatedAt: model.CreatedAt,
		})
	}
	if err := resourceregistry.Insert(tx, entries); err != nil {
		return err
	}
	return tx.CreateInBatches(&models, 250).Error
}

func (r *Repository) GetByID(
	ctx context.Context,
	id uuid.UUID,
) (materialmodel.Material, error) {
	return readMaterial(r.db.WithContext(ctx).Where("id = ?", id))
}

func (r *Repository) GetByIDInFolder(ctx context.Context, id, folderID, owner uuid.UUID) (materialmodel.Material, error) {
	var result materialmodel.Material
	err := authpg.ReadRequest(ctx, r.db, owner, func(tx *gorm.DB) error {
		folders := access.PrivateFolders(tx, owner).Where("f.id = ?", folderID)
		var err error
		result, err = readMaterial(access.PrivateMaterials(tx, folders).Where("m.id = ?", id))
		return err
	})
	return result, err
}

func (r *Repository) GetByIDForOwner(ctx context.Context, id, owner uuid.UUID) (materialmodel.Material, error) {
	db := r.db.WithContext(ctx)
	return readMaterial(access.PrivateMaterials(db, access.PrivateFolders(db, owner)).Where("m.id = ?", id))
}

func readMaterial(query *gorm.DB) (materialmodel.Material, error) {
	var model materialModel
	err := query.Take(&model).Error

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return materialmodel.Material{}, material.ErrNotFound
		}

		return materialmodel.Material{}, fmt.Errorf(
			"get material by id: %w",
			err,
		)
	}

	m, err := toDomain(model)
	if err != nil {
		return materialmodel.Material{}, err
	}

	return m, nil
}

func (r *Repository) ListByFolder(
	ctx context.Context,
	folderID uuid.UUID,
) ([]materialmodel.Material, error) {
	return readMaterials(r.db.WithContext(ctx).Where("folder_id = ?", folderID).Order("created_at DESC"))
}

func (r *Repository) ListByFolderForOwner(ctx context.Context, folderID, owner uuid.UUID) ([]materialmodel.Material, error) {
	var result []materialmodel.Material
	err := authpg.ReadRequest(ctx, r.db, owner, func(tx *gorm.DB) error {
		folders := access.PrivateFolders(tx, owner).Where("f.id = ?", folderID)
		var err error
		result, err = readMaterials(access.PrivateMaterials(tx, folders).Order("m.created_at DESC"))
		return err
	})
	return result, err
}

// ListInOrderForOwner reads a previously ranked batch without additional queries per card.
func (r *Repository) ListInOrderForOwner(ctx context.Context, ids []uuid.UUID, owner uuid.UUID) ([]materialmodel.Material, error) {
	ordered := make([]materialmodel.Material, 0, len(ids))
	if len(ids) == 0 {
		return ordered, nil
	}
	db := r.db.WithContext(ctx)
	rows, err := readMaterials(access.PrivateMaterials(db, access.PrivateFolders(db, owner)).Where("m.id IN ?", ids))
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]materialmodel.Material, len(rows))
	for _, row := range rows {
		byID[row.ID] = row
	}
	for _, id := range ids {
		row, ok := byID[id]
		if !ok {
			return nil, material.ErrNotFound
		}
		ordered = append(ordered, row)
	}
	return ordered, nil
}

func readMaterials(query *gorm.DB) ([]materialmodel.Material, error) {
	var models []materialModel

	if err := query.Find(&models).Error; err != nil {

		return nil, fmt.Errorf(
			"list materials by folder: %w",
			err,
		)
	}

	materials := make(
		[]materialmodel.Material,
		0,
		len(models),
	)

	for _, model := range models {
		m, err := toDomain(model)
		if err != nil {
			return nil, err
		}

		materials = append(
			materials,
			m,
		)
	}

	return materials, nil
}

func (r *Repository) Update(
	ctx context.Context,
	m materialmodel.Material,
) error {
	valuesJSON, err := json.Marshal(m.Values)
	if err != nil {
		return fmt.Errorf(
			"marshal material values: %w",
			err,
		)
	}

	metadataJSON, err := json.Marshal(m.Metadata)
	if err != nil {
		return fmt.Errorf(
			"marshal material metadata: %w",
			err,
		)
	}

	return authpg.TransactRequest(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		query := tx.Model(&materialModel{}).Where("id = ?", m.ID)
		if principal, present := auth.RequestSessionFrom(tx.Statement.Context); present {
			folders := access.PrivateFolders(tx, principal.UserID).Where("f.id = ?", m.FolderID)
			visible := access.PrivateMaterials(tx, folders).Where("m.id = ?", m.ID).Select("m.id")
			query = query.Where("id IN (?)", visible)
		}
		result := query.Updates(map[string]any{
			"values":     valuesJSON,
			"metadata":   metadataJSON,
			"difficulty": m.Difficulty,
			"updated_at": m.UpdatedAt,
		})
		if result.Error != nil {
			return fmt.Errorf("update material: %w", result.Error)
		}
		if result.RowsAffected == 0 {
			return material.ErrNotFound
		}
		return nil
	})
}

func (r *Repository) Delete(
	ctx context.Context,
	id uuid.UUID,
) error {
	return resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		if resourceregistry.Enabled(tx) {
			return deleteRegisteredMaterial(tx, id)
		}
		var owner struct{ ID uuid.UUID }
		if err := tx.Table("folders f").Select("f.owner_id AS id").Joins("JOIN materials m ON m.folder_id=f.id").Where("m.id=? AND m.deleted_at IS NULL AND f.deleted_at IS NULL", id).Take(&owner).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return material.ErrNotFound
			}
			return err
		}
		// Use the same user lock as answer/plan commands. A deletion and an
		// answer therefore commit in a definite order without losing history.
		if err := authpg.LockRequestAccount(tx, owner.ID); err != nil {
			return err
		}
		result := tx.Delete(&materialModel{}, "id=?", id)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return material.ErrNotFound
		}
		return nil
	})
}

func deleteRegisteredMaterial(tx *gorm.DB, id uuid.UUID) error {
	owner, err := resourceregistry.ActiveOwner(tx, resourceregistry.Material, id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return material.ErrNotFound
	}
	if err != nil {
		return err
	}
	// Keep the same ordering against learner commands as the legacy path.
	if err := authpg.LockRequestAccountIfPresent(tx, owner); err != nil {
		return err
	}
	if err := resourceregistry.LockOwner(tx, owner, "UPDATE"); err != nil {
		return err
	}
	if err := resourceregistry.LockActive(tx, resourceregistry.Material, id, owner); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return material.ErrNotFound
		}
		return err
	}
	now := tx.NowFunc()
	if err := resourceregistry.MarkDeleted(tx, []uuid.UUID{id}, now); err != nil {
		return err
	}
	return tx.Table("materials").Where("id = ?", id).Update("deleted_at", now).Error
}

func toModel(
	m materialmodel.Material,
) (materialModel, error) {
	valuesJSON, err := json.Marshal(m.Values)
	if err != nil {
		return materialModel{}, fmt.Errorf(
			"marshal material values: %w",
			err,
		)
	}

	metadataJSON, err := json.Marshal(m.Metadata)
	if err != nil {
		return materialModel{}, fmt.Errorf(
			"marshal material metadata: %w",
			err,
		)
	}

	return materialModel{
		ID:         m.ID,
		FolderID:   m.FolderID,
		Values:     valuesJSON,
		Metadata:   metadataJSON,
		Difficulty: string(m.Difficulty),
		CreatedAt:  m.CreatedAt,
		UpdatedAt:  m.UpdatedAt,
	}, nil
}

func toDomain(
	model materialModel,
) (materialmodel.Material, error) {
	var values map[string]*string

	if err := json.Unmarshal(
		model.Values,
		&values,
	); err != nil {
		return materialmodel.Material{}, fmt.Errorf(
			"unmarshal material values: %w",
			err,
		)
	}

	var metadata map[string]*string

	if err := json.Unmarshal(
		model.Metadata,
		&metadata,
	); err != nil {
		return materialmodel.Material{}, fmt.Errorf(
			"unmarshal material metadata: %w",
			err,
		)
	}

	if values == nil {
		values = make(map[string]*string)
	}

	if metadata == nil {
		metadata = make(map[string]*string)
	}

	return materialmodel.Material{
		ID:         model.ID,
		FolderID:   model.FolderID,
		Values:     values,
		Metadata:   metadata,
		Difficulty: materialmodel.Difficulty(model.Difficulty),
		CreatedAt:  model.CreatedAt,
		UpdatedAt:  model.UpdatedAt,
	}, nil
}
