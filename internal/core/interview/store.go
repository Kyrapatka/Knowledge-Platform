package interview

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/access"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Store struct{ db *gorm.DB }

func NewStore(db *gorm.DB) *Store { return &Store{db} }
func (s *Store) transact(ctx context.Context, user uuid.UUID, fn func(*gorm.DB) error) error {
	if user == uuid.Nil {
		return gorm.ErrRecordNotFound
	}
	return resourceregistry.Transact(ctx, s.db, resourceregistry.ImportOnce, func(db *gorm.DB) error {
		if err := authpg.LockRequestAccount(db, user); err != nil {
			return err
		}
		return fn(db)
	})
}
func folderTemplate(db *gorm.DB, user, folder uuid.UUID) (string, error) {
	var f struct{ TemplateKey string }
	query := access.PrivateFolders(db, user).Select("f.template_key").Where("f.id=?", folder)
	if err := query.Take(&f).Error; err != nil {
		return "", err
	}
	return f.TemplateKey, nil
}
func materialValues(db *gorm.DB, user, folder, material uuid.UUID) (map[string]*string, error) {
	var row struct{ Values []byte }
	folders := access.PrivateFolders(db, user).Where("f.id=?", folder)
	query := access.PrivateMaterials(db, folders).Select("m.values").Where("m.id=?", material)
	if err := query.Take(&row).Error; err != nil {
		return nil, err
	}
	var v map[string]*string
	err := json.Unmarshal(row.Values, &v)
	return v, err
}
func loadProfile(db *gorm.DB, material uuid.UUID) (Profile, error) {
	var p Profile
	if err := db.Table("interview_question_profiles").Where("material_id=?", material).Take(&p).Error; err != nil {
		return p, err
	}
	p.Concepts = []QuestionConcept{}
	err := db.Table("interview_question_concepts q").Select("c.slug,q.role,q.weight,q.ordinal").Joins("JOIN interview_concepts c ON c.id=q.concept_id").Where("q.material_id=?", material).Order("q.role,q.ordinal,c.slug").Scan(&p.Concepts).Error
	if err == nil {
		err = db.Table("interview_question_memberships").Where("material_id=?", material).Order("profile_slug").Pluck("profile_slug", &p.InterviewProfiles).Error
	}
	return p, err
}
func ensureConcept(db *gorm.DB, user uuid.UUID, slug, domain, topic string) (uuid.UUID, error) {
	if !slugPattern.MatchString(slug) {
		return uuid.Nil, ErrInvalid
	}
	id := uuid.New()
	row := map[string]any{"id": id, "owner_id": user, "slug": slug, "display_name": strings.ReplaceAll(slug, "_", " "), "domain": domain, "topic": topic}
	if err := db.Table("interview_concepts").Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "owner_id"}, {Name: "slug"}}, DoNothing: true}).Create(row).Error; err != nil {
		return uuid.Nil, err
	}
	var found struct{ ID uuid.UUID }
	err := db.Table("interview_concepts").Where("owner_id=? AND slug=?", user, slug).Take(&found).Error
	return found.ID, err
}
func (t *storeTx) PutProfile(p Profile) error {
	db, user, material := t.db, t.user, p.MaterialID
	if err := db.Table("interview_question_profiles").Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "material_id"}}, UpdateAll: true}).Create(&p).Error; err != nil {
		return err
	}
	if err := db.Table("interview_question_concepts").Where("material_id=?", material).Delete(&struct{}{}).Error; err != nil {
		return err
	}
	for _, c := range p.Concepts {
		id, err := ensureConcept(db, user, c.Slug, p.Domain, "")
		if err != nil {
			return err
		}
		if err := db.Table("interview_question_concepts").Create(map[string]any{"material_id": material, "concept_id": id, "role": c.Role, "weight": c.Weight, "ordinal": c.Ordinal}).Error; err != nil {
			return err
		}
	}
	if err := syncProfileDictionary(db); err != nil {
		return err
	}
	if err := db.Table("interview_question_memberships").Where("material_id=?", material).Delete(&struct{}{}).Error; err != nil {
		return err
	}
	for _, slug := range p.InterviewProfiles {
		if slug == "all" {
			continue
		}
		if err := db.Table("interview_question_memberships").Create(map[string]any{"material_id": material, "profile_slug": slug}).Error; err != nil {
			return err
		}
	}
	return nil
}

// Catalog is account scoped, including edges and aliases shared across folders.
func LoadCatalog(db *gorm.DB, user uuid.UUID) (Catalog, error) {
	out := Catalog{Concepts: []Concept{}, Edges: []Edge{}}
	if err := db.Table("interview_concepts").Where("owner_id=?", user).Order("slug").Find(&out.Concepts).Error; err != nil {
		return out, err
	}
	var aliases []struct {
		ConceptID       uuid.UUID
		Alias, Language string
		Weight          float64
		WholeWord       bool
		Constraints     []byte
	}
	if err := db.Table("interview_concept_aliases a").Select("a.*").Joins("JOIN interview_concepts c ON c.id=a.concept_id").Where("c.owner_id=?", user).Order("a.normalized_alias").Scan(&aliases).Error; err != nil {
		return out, err
	}
	byID := map[uuid.UUID]int{}
	for i := range out.Concepts {
		byID[out.Concepts[i].ID] = i
		out.Concepts[i].Aliases = []Alias{}
	}
	for _, a := range aliases {
		var c AliasConstraints
		if err := json.Unmarshal(a.Constraints, &c); err != nil {
			return out, err
		}
		i := byID[a.ConceptID]
		out.Concepts[i].Aliases = append(out.Concepts[i].Aliases, Alias{a.Alias, a.Language, a.Weight, a.WholeWord, c})
	}
	err := db.Table("interview_concept_edges e").Select(`a.slug AS "from",b.slug AS "to",e.relation,e.weight`).Joins("JOIN interview_concepts a ON a.id=e.from_concept_id").Joins("JOIN interview_concepts b ON b.id=e.to_concept_id").Where("a.owner_id=? AND b.owner_id=?", user, user).Order("a.slug,b.slug,e.relation").Scan(&out.Edges).Error
	return out, err
}
func (s *Store) Catalog(ctx context.Context, user uuid.UUID) (Catalog, error) {
	return LoadCatalog(s.db.WithContext(ctx), user)
}
func saveConcept(db *gorm.DB, user uuid.UUID, c Concept, expectedVersion int) error {
	var id uuid.UUID
	if expectedVersion == 0 {
		id = uuid.New()
		row := map[string]any{"id": id, "owner_id": user, "slug": c.Slug, "display_name": c.DisplayName, "domain": c.Domain, "topic": c.Topic}
		result := db.Table("interview_concepts").Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "owner_id"}, {Name: "slug"}}, DoNothing: true,
		}).Create(row)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return ErrConflict
		}
	} else {
		var old struct{ ID uuid.UUID }
		err := db.Table("interview_concepts").Select("id").Where("owner_id=? AND slug=? AND version=?", user, c.Slug, expectedVersion).Take(&old).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrConflict
		}
		if err != nil {
			return err
		}
		id = old.ID
		result := db.Table("interview_concepts").Where("id=? AND version=?", id, expectedVersion).Updates(map[string]any{
			"display_name": c.DisplayName, "domain": c.Domain, "topic": c.Topic, "version": gorm.Expr("version + 1"), "updated_at": time.Now().UTC(),
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return ErrConflict
		}
		if err := db.Table("interview_concept_aliases").Where("concept_id=?", id).Delete(&struct{}{}).Error; err != nil {
			return err
		}
	}
	seen := map[string]bool{}
	for _, a := range c.Aliases {
		key := normalizeAlias(a.Alias)
		if seen[key+":"+a.Language] {
			continue
		}
		seen[key+":"+a.Language] = true
		row := map[string]any{"id": uuid.New(), "concept_id": id, "alias": a.Alias, "normalized_alias": key, "language": a.Language, "weight": a.Weight, "whole_word": a.WholeWord, "constraints": jsonBytes(a.Constraints)}
		if err := db.Table("interview_concept_aliases").Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "concept_id"}, {Name: "normalized_alias"}, {Name: "language"}}, DoNothing: true}).Create(row).Error; err != nil {
			return err
		}
	}
	return nil
}
