package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	folder "github.com/Kyrapatka/knowledge-platform/internal/core/folder"
	folderconfig "github.com/Kyrapatka/knowledge-platform/internal/core/folder/config"
	foldermodel "github.com/Kyrapatka/knowledge-platform/internal/core/folder/model"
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
	f foldermodel.Folder,
) error {
	model, err := toModel(f)
	if err != nil {
		return err
	}

	db := r.db.WithContext(ctx)
	if resourceregistry.Enabled(db) {
		err = resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
			if err := authpg.LockRequestAccountIfPresent(tx, model.OwnerID); err != nil {
				return err
			}
			if err := resourceregistry.LockOwner(tx, model.OwnerID, "KEY SHARE"); err != nil {
				return err
			}
			if model.CreatedAt.IsZero() {
				model.CreatedAt = tx.NowFunc()
			}
			if err := resourceregistry.Insert(tx, []resourceregistry.Entry{{
				ID: model.ID, Kind: resourceregistry.Folder, OwnerID: model.OwnerID, CreatedAt: model.CreatedAt,
			}}); err != nil {
				return err
			}
			return tx.Create(&model).Error
		})
	} else {
		err = authpg.TransactRequest(ctx, r.db, resourceregistry.ShortOnce, func(tx *gorm.DB) error {
			return tx.Create(&model).Error
		})
	}
	if err != nil {

		return fmt.Errorf(
			"create folder: %w",
			err,
		)
	}

	return nil
}

type folderWithAuthority struct {
	Folder         folderModel `gorm:"embedded"`
	PrivateOwnerID uuid.UUID
}

func authoritativeFolders(db *gorm.DB) *gorm.DB {
	return db.Model(&folderModel{}).Select("folders.*, r.owner_id AS private_owner_id").
		Joins("JOIN resources r ON r.id=folders.id AND r.kind='folder' AND r.deleted_at IS NULL AND r.purged_at IS NULL")
}

func (r *Repository) GetByID(
	ctx context.Context,
	id uuid.UUID,
) (foldermodel.Folder, error) {
	return getByID(r.db.WithContext(ctx), id, nil)
}

func (r *Repository) GetByIDForOwner(ctx context.Context, id, owner uuid.UUID) (foldermodel.Folder, error) {
	var result foldermodel.Folder
	err := authpg.ReadRequest(ctx, r.db, owner, func(tx *gorm.DB) error {
		var err error
		result, err = getByID(tx, id, &owner)
		return err
	})
	return result, err
}

func getByID(db *gorm.DB, id uuid.UUID, owner *uuid.UUID) (foldermodel.Folder, error) {
	var model folderModel

	var err error
	switch {
	case owner != nil:
		var row folderWithAuthority
		err = access.PrivateFolders(db, *owner).Where("f.id = ?", id).Take(&row).Error
		model = row.Folder
		model.OwnerID = row.PrivateOwnerID
	case resourceregistry.Enabled(db):
		var row folderWithAuthority
		err = authoritativeFolders(db).Where("folders.id = ?", id).Take(&row).Error
		model = row.Folder
		model.OwnerID = row.PrivateOwnerID
	default:
		err = db.Where("id = ?", id).First(&model).Error
	}

	if err != nil {
		if errors.Is(
			err,
			gorm.ErrRecordNotFound,
		) {
			return foldermodel.Folder{},
				folder.ErrNotFound
		}

		return foldermodel.Folder{},
			fmt.Errorf(
				"get folder by id: %w",
				err,
			)
	}

	f, err := toDomain(model)
	if err != nil {
		return foldermodel.Folder{}, err
	}

	return f, nil
}

func (r *Repository) ListByOwner(
	ctx context.Context,
	ownerID uuid.UUID,
) ([]foldermodel.Folder, error) {
	var rows []folderWithAuthority
	err := authpg.ReadRequest(ctx, r.db, ownerID, func(tx *gorm.DB) error {
		return access.PrivateFolders(tx, ownerID).Order("f.created_at DESC").Find(&rows).Error
	})
	if err != nil {

		return nil, fmt.Errorf(
			"list folders by owner: %w",
			err,
		)
	}

	folders := make(
		[]foldermodel.Folder,
		0,
		len(rows),
	)

	for _, row := range rows {
		row.Folder.OwnerID = row.PrivateOwnerID
		f, err := toDomain(row.Folder)
		if err != nil {
			return nil, err
		}

		folders = append(
			folders,
			f,
		)
	}

	return folders, nil
}

func (r *Repository) Update(
	ctx context.Context,
	f foldermodel.Folder,
) error {
	return authpg.TransactRequest(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		result := folderWriteQuery(tx, f.ID).Updates(map[string]any{
			"title":       f.Title,
			"description": f.Description,
			"updated_at":  f.UpdatedAt,
		})
		if result.Error != nil {
			return fmt.Errorf("update folder: %w", result.Error)
		}
		if result.RowsAffected == 0 {
			return folder.ErrNotFound
		}
		return nil
	})
}

func (r *Repository) UpdateConfig(
	ctx context.Context,
	folderID uuid.UUID,
	config folderconfig.FolderConfig,
	expectedVersion int64,
) (int64, error) {
	configJSON, err := json.Marshal(
		config,
	)
	if err != nil {
		return 0, fmt.Errorf(
			"marshal folder config: %w",
			err,
		)
	}

	newVersion := expectedVersion + 1
	err = authpg.TransactRequest(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		return updateConfig(tx, folderID, configJSON, expectedVersion, newVersion)
	})
	if err != nil {
		return 0, err
	}
	return newVersion, nil
}

func updateConfig(tx *gorm.DB, folderID uuid.UUID, configJSON []byte, expectedVersion, newVersion int64) error {
	folderQuery := folderWriteQuery(tx, folderID).Session(&gorm.Session{})
	result := folderQuery.Where("config_version = ?", expectedVersion).
		Updates(map[string]any{
			"config":         configJSON,
			"config_version": newVersion,
			"updated_at":     gorm.Expr("NOW()"),
		})

	if result.Error != nil {
		return fmt.Errorf(
			"update folder config: %w",
			result.Error,
		)
	}

	if result.RowsAffected == 1 {
		return nil
	}

	// Distinguish a missing folder from an optimistic-lock conflict.
	var count int64

	if err := folderQuery.Count(&count).Error; err != nil {

		return fmt.Errorf(
			"check folder after config conflict: %w",
			err,
		)
	}

	if count == 0 {
		return folder.ErrNotFound
	}

	return folder.ErrConfigConflict
}

func folderWriteQuery(tx *gorm.DB, id uuid.UUID) *gorm.DB {
	query := tx.Model(&folderModel{}).Where("id = ?", id)
	if principal, present := auth.RequestSessionFrom(tx.Statement.Context); present {
		visible := access.PrivateFolders(tx, principal.UserID).Where("f.id = ?", id).Select("f.id")
		query = query.Where("id IN (?)", visible)
	}
	return query
}

func (r *Repository) Delete(
	ctx context.Context,
	id uuid.UUID,
) error {
	return resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		if resourceregistry.Enabled(tx) {
			return deleteRegisteredFolder(tx, id)
		}
		var f folderModel
		if err := tx.Where("id=?", id).Take(&f).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return folder.ErrNotFound
			}
			return err
		}
		if err := authpg.LockRequestAccount(tx, f.OwnerID); err != nil {
			return err
		}
		result := tx.Delete(&folderModel{}, "id=?", id)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return folder.ErrNotFound
		}
		now := time.Now().UTC()
		return tx.Table("materials").Where("folder_id=? AND deleted_at IS NULL", id).Updates(map[string]any{"deleted_at": now, "updated_at": now}).Error
	})
}

func deleteRegisteredFolder(tx *gorm.DB, id uuid.UUID) error {
	owner, err := resourceregistry.ActiveOwner(tx, resourceregistry.Folder, id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return folder.ErrNotFound
	}
	if err != nil {
		return err
	}
	if err := authpg.LockRequestAccountIfPresent(tx, owner); err != nil {
		return err
	}
	if err := resourceregistry.LockOwner(tx, owner, "UPDATE"); err != nil {
		return err
	}
	if err := resourceregistry.LockActive(tx, resourceregistry.Folder, id, owner); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return folder.ErrNotFound
		}
		return err
	}
	var children []uuid.UUID
	if err := tx.Table("resources r").Joins("JOIN materials m ON m.id=r.id").
		Where("m.folder_id=? AND r.kind='material' AND r.deleted_at IS NULL AND r.purged_at IS NULL", id).
		Order("r.id").Clauses(clause.Locking{Strength: "UPDATE", Table: clause.Table{Name: "r"}}).
		Pluck("r.id", &children).Error; err != nil {
		return err
	}
	now := tx.NowFunc()
	if err := resourceregistry.MarkDeleted(tx, append(children, id), now); err != nil {
		return err
	}
	if err := tx.Table("folders").Where("id = ?", id).Update("deleted_at", now).Error; err != nil {
		return err
	}
	return tx.Table("materials").Where("folder_id=? AND deleted_at IS NULL", id).
		Updates(map[string]any{"deleted_at": now, "updated_at": now}).Error
}

func toModel(
	f foldermodel.Folder,
) (folderModel, error) {
	configJSON, err := json.Marshal(
		f.Config,
	)
	if err != nil {
		return folderModel{}, fmt.Errorf(
			"marshal folder config: %w",
			err,
		)
	}

	trainingJSON, err := json.Marshal(f.TrainingConfig)
	if err != nil {
		return folderModel{}, err
	}
	return folderModel{
		ID:                    f.ID,
		OwnerID:               f.OwnerID,
		Title:                 f.Title,
		Description:           f.Description,
		TemplateKey:           f.TemplateKey,
		Config:                configJSON,
		ConfigVersion:         f.ConfigVersion,
		TrainingConfig:        trainingJSON,
		TrainingConfigVersion: f.TrainingConfigVersion,
		CreatedAt:             f.CreatedAt,
		UpdatedAt:             f.UpdatedAt,
	}, nil
}

func toDomain(
	model folderModel,
) (foldermodel.Folder, error) {
	var config folderconfig.FolderConfig

	if err := json.Unmarshal(
		model.Config,
		&config,
	); err != nil {
		return foldermodel.Folder{}, fmt.Errorf(
			"unmarshal folder config: %w",
			err,
		)
	}

	var training folderconfig.TrainingConfig
	if len(model.TrainingConfig) > 0 {
		if err := json.Unmarshal(model.TrainingConfig, &training); err != nil {
			return foldermodel.Folder{}, err
		}
	}
	return foldermodel.Folder{
		ID:                    model.ID,
		OwnerID:               model.OwnerID,
		Title:                 model.Title,
		Description:           model.Description,
		TemplateKey:           model.TemplateKey,
		Config:                config,
		ConfigVersion:         model.ConfigVersion,
		TrainingConfig:        training,
		TrainingConfigVersion: model.TrainingConfigVersion,
		CreatedAt:             model.CreatedAt,
		UpdatedAt:             model.UpdatedAt,
	}, nil
}
