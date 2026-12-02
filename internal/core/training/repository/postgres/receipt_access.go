package postgres

import (
	"maps"
	"slices"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/access"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (t *runtimeTx) RequireReplayAccess(refs repository.ReplayReferences) error {
	visible, err := t.VisiblePrivateContent(slices.Collect(maps.Keys(refs.Folders)), slices.Collect(maps.Keys(refs.Materials)))
	if err != nil {
		return err
	}
	if len(visible.Folders) != len(refs.Folders) {
		return repository.ErrNotFound
	}
	if err := requireReceiptIDs(t.db.Table("training_plans").Where("user_id=?", t.user), "id", refs.Plans); err != nil {
		return err
	}
	if err := requireReceiptIDs(t.db.Table("training_sessions").Where("user_id=?", t.user), "id", refs.Sessions); err != nil {
		return err
	}
	for id, folder := range refs.Materials {
		current, ok := visible.Materials[id]
		if !ok || (folder != uuid.Nil && current != folder) {
			return repository.ErrNotFound
		}
	}
	for batch := range slices.Chunk(slices.Collect(maps.Keys(refs.Exercises)), access.PrivateBatchSize) {
		var exercises []struct{ ID, MaterialID uuid.UUID }
		if err := t.db.Table("formula_exercises").Select("id,material_id").Where("id IN ?", batch).Scan(&exercises).Error; err != nil {
			return err
		}
		if len(exercises) != len(batch) {
			return repository.ErrNotFound
		}
		for _, exercise := range exercises {
			if refs.Exercises[exercise.ID] != exercise.MaterialID || visible.Materials[exercise.MaterialID] == uuid.Nil {
				return repository.ErrNotFound
			}
		}
	}
	return nil
}

func (t *runtimeTx) VisiblePrivateContent(folders, materials []uuid.UUID) (repository.PrivateContent, error) {
	out := repository.PrivateContent{Folders: make(map[uuid.UUID]struct{}, len(folders))}
	query := access.PrivateFolders(t.db, t.user).Select("f.id").Session(&gorm.Session{})
	for batch := range slices.Chunk(folders, access.PrivateBatchSize) {
		var rows []struct{ ID uuid.UUID }
		if err := query.Where("f.id IN ?", batch).Scan(&rows).Error; err != nil {
			return out, err
		}
		for _, row := range rows {
			out.Folders[row.ID] = struct{}{}
		}
	}
	var err error
	out.Materials, err = access.VisibleMaterialFolders(t.db, t.user, uuid.Nil, materials)
	return out, err
}

func requireReceiptIDs(query *gorm.DB, column string, ids map[uuid.UUID]struct{}) error {
	query = query.Session(&gorm.Session{})
	for batch := range slices.Chunk(slices.Collect(maps.Keys(ids)), access.PrivateBatchSize) {
		var count int64
		if err := query.Where(column+" IN ?", batch).Select("COUNT(*)").Scan(&count).Error; err != nil {
			return err
		}
		if count != int64(len(batch)) {
			return repository.ErrNotFound
		}
	}
	return nil
}
