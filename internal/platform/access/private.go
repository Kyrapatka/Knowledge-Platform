package access

import (
	"slices"

	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const PrivateBatchSize = 200

// PrivateFolders is the SQL projection of the current private folder policy.
// The registry is authoritative once the identity constraints are enabled.
func PrivateFolders(db *gorm.DB, actor uuid.UUID) *gorm.DB {
	query := db.Table("folders AS f").Where("f.deleted_at IS NULL")
	owner := "f.owner_id"
	if resourceregistry.Enabled(db) {
		query = query.Joins(`JOIN resources fr ON fr.id=f.id AND fr.kind='folder'
			AND fr.deleted_at IS NULL AND fr.purged_at IS NULL`)
		owner = "fr.owner_id"
	}
	query = query.Select("f.*, " + owner + " AS private_owner_id")
	if actor == uuid.Nil {
		return query.Where("FALSE")
	}
	return query.Where(owner+" = ?", actor)
}

// PrivateMaterials limits material rows to a previously scoped folder query.
// That query exposes the canonical owner as private_owner_id.
func PrivateMaterials(db *gorm.DB, folders *gorm.DB) *gorm.DB {
	return ScopePrivateMaterials(db.Table("materials AS m").Select("m.*"), folders)
}

// ScopePrivateMaterials applies the same policy to queries with a material alias m.
func ScopePrivateMaterials(query, folders *gorm.DB) *gorm.DB {
	query = query.Joins("JOIN (?) AS f ON f.id=m.folder_id", folders).Where("m.deleted_at IS NULL")
	if resourceregistry.Enabled(query) {
		query = query.Joins(`JOIN resources mr ON mr.id=m.id AND mr.kind='material'
			AND mr.owner_id=f.private_owner_id AND mr.deleted_at IS NULL AND mr.purged_at IS NULL`)
	}
	return query
}

// VisibleMaterialFolders rechecks references in bounded batches without reading card content.
// An empty folder selects the actor's current private folders. The caller holds the read snapshot or write guards.
func VisibleMaterialFolders(db *gorm.DB, actor, folder uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	visible := make(map[uuid.UUID]uuid.UUID, len(ids))
	folders := PrivateFolders(db, actor)
	if folder != uuid.Nil {
		folders = folders.Where("f.id=?", folder)
	}
	for batch := range slices.Chunk(ids, PrivateBatchSize) {
		var rows []struct{ ID, FolderID uuid.UUID }
		if err := PrivateMaterials(db, folders).Select("m.id,m.folder_id").Where("m.id IN ?", batch).Scan(&rows).Error; err != nil {
			return nil, err
		}
		for _, row := range rows {
			visible[row.ID] = row.FolderID
		}
	}
	return visible, nil
}
