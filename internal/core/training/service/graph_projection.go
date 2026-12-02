package service

import (
	"slices"

	"github.com/Kyrapatka/knowledge-platform/internal/core/interview/graph"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/google/uuid"
)

// projectGraphContent filters the response only. Routing still uses the stored state.
func projectGraphContent(tx repository.Tx, view *model.SessionView) error {
	refs := newReplayCollector()
	refs.sessionView(*view)
	visible, err := refs.visibleContent(tx)
	if err != nil {
		return err
	}
	canRead := func(id, folder uuid.UUID) bool {
		actual, ok := visible.Materials[id]
		return ok && (folder == uuid.Nil || actual == folder)
	}
	changed := refs.inconsistent || len(visible.Folders) != len(refs.Folders)
	for id, folder := range refs.Materials {
		changed = changed || !canRead(id, folder)
	}
	if !changed {
		return nil
	}

	readableIDs := func(ids []uuid.UUID, folder uuid.UUID) []uuid.UUID {
		return slices.DeleteFunc(slices.Clone(ids), func(id uuid.UUID) bool { return !canRead(id, folder) })
	}
	projectSessionSources(&view.Session, visible)
	state := &view.Graph.State
	sources := make([]graph.Source, 0, len(state.Sources))
	for _, source := range state.Sources {
		if ids, ok := visibleSource(visible, source.FolderID, source.MaterialIDs); ok {
			source.MaterialIDs = ids
			sources = append(sources, source)
		}
	}
	state.Sources = sources
	state.AskedMaterialIDs = readableIDs(state.AskedMaterialIDs, uuid.Nil)
	state.ShownRootIDs = readableIDs(state.ShownRootIDs, uuid.Nil)
	state.SkippedRootIDs = readableIDs(state.SkippedRootIDs, uuid.Nil)
	state.CompletedRootIDs = readableIDs(state.CompletedRootIDs, uuid.Nil)
	state.Frontier = slices.DeleteFunc(slices.Clone(state.Frontier), func(entry graph.FrontierEntry) bool {
		return !canRead(entry.MaterialID, uuid.Nil) || (entry.OriginMaterialID != uuid.Nil && !canRead(entry.OriginMaterialID, uuid.Nil))
	})
	if !canRead(state.CurrentRootID, uuid.Nil) {
		state.CurrentRootID = uuid.Nil
	}
	if state.LastMaterialID != nil && !canRead(*state.LastMaterialID, uuid.Nil) {
		state.LastMaterialID = nil
	}
	// These derived fields lack per-resource provenance in older graph states.
	state.RootAreas = nil
	state.RootConcepts = nil
	state.RecentConcepts = nil
	state.Plan = nil
	if event := view.Graph.Selection; event != nil {
		if event.ToMaterialID != event.Snapshot.MaterialID || !canRead(event.ToMaterialID, event.Snapshot.FolderID) {
			view.Graph.Selection = nil
			return nil
		}
		if event.FromMaterialID != nil && !canRead(*event.FromMaterialID, uuid.Nil) {
			event.FromMaterialID = nil
			event.DetectedConcepts = nil
		}
		event.Candidates = slices.DeleteFunc(slices.Clone(event.Candidates), func(candidate graph.Score) bool {
			return !canRead(candidate.MaterialID, uuid.Nil)
		})
	}
	return nil
}
