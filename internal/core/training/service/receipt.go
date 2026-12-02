package service

import (
	"encoding/json"
	"errors"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/google/uuid"
)

// readReceipt checks current disclosure for saved results without refreshing
// the pool or running the original command again.
func readReceipt(tx repository.Tx, payload []byte, result any) error {
	if err := json.Unmarshal(payload, result); err != nil {
		return err
	}
	r := newReplayCollector()
	switch out := result.(type) {
	case *model.ActionResult:
		addReplayID(r.Plans, out.Event.PlanID)
		addReplayID(r.Sessions, out.Event.SessionID)
		// The learner's event keeps its historical exercise ID. Only a presentation
		// discloses the exercise content and requires the exercise to remain available.
		r.material(out.Event.MaterialID, uuid.Nil, nil)
		r.sessionView(out.Session)
	case *model.SessionView:
		r.sessionView(*out)
	case *model.CombinedView:
		for _, component := range out.Sessions {
			r.session(component.Session)
			r.plan(component.Plan)
		}
		if current := out.Current; current != nil {
			addReplayID(r.Plans, current.PlanID)
			addReplayID(r.Sessions, current.SessionID)
			r.presentation(current.Presentation)
		}
		for _, preview := range out.PoolPreviews {
			addReplayID(r.Sessions, preview.SessionID)
			r.presentation(&preview.Presentation)
		}
	case *ChangeResult:
		r.plan(out.Plan)
		for _, change := range out.Changes {
			r.material(change.MaterialID, uuid.Nil, nil)
		}
	default:
		return repository.ErrNotFound
	}
	if !r.inconsistent {
		if len(r.Folders)+len(r.Plans)+len(r.Sessions)+len(r.Materials)+len(r.Exercises) == 0 {
			return nil
		}
		if err := tx.RequireReplayAccess(r.ReplayReferences); !errors.Is(err, repository.ErrNotFound) {
			return err
		}
	}
	if out, ok := result.(*model.ActionResult); ok {
		return projectActionReceipt(tx, out)
	}
	return repository.ErrNotFound
}

func projectActionReceipt(tx repository.Tx, result *model.ActionResult) error {
	authority := newReplayCollector()
	addReplayID(authority.Plans, result.Event.PlanID, result.Session.Session.PlanID)
	addReplayID(authority.Sessions, result.Event.SessionID, result.Session.Session.ID)
	if err := tx.RequireReplayAccess(authority.ReplayReferences); err != nil {
		return err
	}
	refs := newReplayCollector()
	refs.session(result.Session.Session)
	refs.presentation(result.Session.Current)
	refs.material(result.Event.MaterialID, uuid.Nil, nil)
	visible, err := refs.visibleContent(tx)
	if err != nil {
		return err
	}
	// The event belongs to the learner. It acknowledges the committed outcome
	// even when its resource references can no longer be disclosed.
	if _, ok := visible.Materials[result.Event.MaterialID]; !ok {
		result.Event.MaterialID = uuid.Nil
		result.Event.ExerciseID = nil
	}
	if result.Session.Graph != nil {
		if err := projectGraphContent(tx, &result.Session); err != nil {
			return err
		}
		// Historical concept totals lack the per-card provenance of the live query.
		result.Session.Graph.Statistics.ConceptCoverage = []model.ConceptCoverage{}
	}
	projectSessionSources(&result.Session.Session, visible)
	if current := result.Session.Current; current != nil {
		folder, ok := visible.Materials[current.MaterialID]
		if !ok || folder != current.FolderID {
			result.Session.Current = nil
		} else if current.ExerciseID != nil {
			exercise := newReplayCollector()
			exercise.presentation(current)
			if err := tx.RequireReplayAccess(exercise.ReplayReferences); errors.Is(err, repository.ErrNotFound) {
				result.Session.Current = nil
			} else if err != nil {
				return err
			}
		}
	}
	return nil
}

type replayCollector struct {
	repository.ReplayReferences
	inconsistent bool
}

func newReplayCollector() replayCollector {
	return replayCollector{ReplayReferences: repository.ReplayReferences{
		Folders:   make(map[uuid.UUID]struct{}),
		Plans:     make(map[uuid.UUID]struct{}),
		Sessions:  make(map[uuid.UUID]struct{}),
		Materials: make(map[uuid.UUID]uuid.UUID),
		Exercises: make(map[uuid.UUID]uuid.UUID),
	}}
}

func addReplayID(set map[uuid.UUID]struct{}, ids ...uuid.UUID) {
	for _, id := range ids {
		if id != uuid.Nil {
			set[id] = struct{}{}
		}
	}
}

func (r *replayCollector) material(id, folder uuid.UUID, exercise *uuid.UUID) {
	if id == uuid.Nil {
		return
	}
	addReplayID(r.Folders, folder)
	old, seen := r.Materials[id]
	if folder != uuid.Nil && old != uuid.Nil && folder != old {
		r.inconsistent = true
	}
	if !seen || folder != uuid.Nil {
		r.Materials[id] = folder
	}
	if exercise != nil && *exercise != uuid.Nil {
		if previous, exists := r.Exercises[*exercise]; exists && previous != id {
			r.inconsistent = true
		}
		r.Exercises[*exercise] = id
	}
}

func (r *replayCollector) presentation(p *model.Presentation) {
	if p != nil {
		r.material(p.MaterialID, p.FolderID, p.ExerciseID)
	}
}

func (r *replayCollector) session(s model.TrainingSession) {
	addReplayID(r.Sessions, s.ID)
	addReplayID(r.Plans, s.PlanID)
	for _, source := range s.Selection {
		addReplayID(r.Folders, source.FolderID)
		for _, id := range source.MaterialIDs {
			r.material(id, source.FolderID, nil)
		}
	}
}

func (r *replayCollector) plan(p model.TrainingPlan) {
	addReplayID(r.Plans, p.ID)
	addReplayID(r.Folders, p.SourceFolderIDs...)
	for key := range p.Config.Cards {
		id, err := uuid.Parse(key)
		if err != nil {
			r.inconsistent = true
		}
		addReplayID(r.Folders, id)
	}
}

func (r *replayCollector) sessionView(view model.SessionView) {
	r.session(view.Session)
	r.presentation(view.Current)
	if view.Graph == nil {
		return
	}
	state := view.Graph.State
	for _, source := range state.Sources {
		addReplayID(r.Folders, source.FolderID)
		for _, id := range source.MaterialIDs {
			r.material(id, source.FolderID, nil)
		}
	}
	for _, ids := range [][]uuid.UUID{state.ShownRootIDs, state.SkippedRootIDs, state.CompletedRootIDs, state.AskedMaterialIDs} {
		for _, id := range ids {
			r.material(id, uuid.Nil, nil)
		}
	}
	r.material(state.CurrentRootID, uuid.Nil, nil)
	if state.LastMaterialID != nil {
		r.material(*state.LastMaterialID, uuid.Nil, nil)
	}
	for _, frontier := range state.Frontier {
		r.material(frontier.MaterialID, uuid.Nil, nil)
		r.material(frontier.OriginMaterialID, uuid.Nil, nil)
	}
	if selection := view.Graph.Selection; selection != nil {
		addReplayID(r.Sessions, selection.SessionID)
		r.material(selection.ToMaterialID, selection.Snapshot.FolderID, nil)
		r.material(selection.Snapshot.MaterialID, selection.Snapshot.FolderID, nil)
		if selection.FromMaterialID != nil {
			r.material(*selection.FromMaterialID, uuid.Nil, nil)
		}
		for _, candidate := range selection.Candidates {
			r.material(candidate.MaterialID, uuid.Nil, nil)
		}
	}
}
