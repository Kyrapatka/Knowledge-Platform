package service

import (
	"maps"
	"slices"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/google/uuid"
)

func (r replayCollector) visibleContent(tx repository.Tx) (repository.PrivateContent, error) {
	return tx.VisiblePrivateContent(slices.Collect(maps.Keys(r.Folders)), slices.Collect(maps.Keys(r.Materials)))
}

func visibleSource(visible repository.PrivateContent, folder uuid.UUID, ids []uuid.UUID) ([]uuid.UUID, bool) {
	if _, ok := visible.Folders[folder]; !ok {
		return nil, false
	}
	current := slices.DeleteFunc(slices.Clone(ids), func(id uuid.UUID) bool {
		return visible.Materials[id] != folder
	})
	return current, len(ids) == 0 || len(current) > 0
}

func projectSessionSources(session *model.TrainingSession, visible repository.PrivateContent) {
	if len(session.Selection) == 0 {
		return
	}
	selection := make([]model.SessionSource, 0, len(session.Selection))
	for _, source := range session.Selection {
		if ids, ok := visibleSource(visible, source.FolderID, source.MaterialIDs); ok {
			source.MaterialIDs = ids
			selection = append(selection, source)
		}
	}
	session.Selection = selection
}

func projectCombinedSources(tx repository.Tx, components []model.CombinedComponent) error {
	refs := newReplayCollector()
	for _, component := range components {
		refs.plan(component.Plan)
		refs.session(component.Session)
	}
	visible, err := refs.visibleContent(tx)
	if err != nil {
		return err
	}
	for i := range components {
		projectPlanSources(&components[i].Plan, visible.Folders)
		projectSessionSources(&components[i].Session, visible)
	}
	return nil
}
