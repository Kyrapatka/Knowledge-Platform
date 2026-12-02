package postgres

import (
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/google/uuid"
)

func (t *runtimeTx) CheckMaterialSelection(folder uuid.UUID, ids []uuid.UUID) error {
	var count int64
	err := activeTrainingMaterials(t.db.Table("materials m"), t.user).Where("f.id=? AND m.id IN ?", folder, ids).Count(&count).Error
	if err != nil {
		return err
	}
	if count != int64(len(ids)) {
		return repository.ErrNotFound
	}
	return nil
}
