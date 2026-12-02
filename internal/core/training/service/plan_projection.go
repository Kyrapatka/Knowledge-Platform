package service

import (
	"encoding/json"
	"maps"
	"slices"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/google/uuid"
)

func projectPlans(tx repository.Tx, plans []model.TrainingPlan) error {
	if len(plans) == 0 {
		return nil
	}
	refs := newReplayCollector()
	for _, plan := range plans {
		refs.plan(plan)
	}
	visible, err := tx.VisiblePrivateContent(slices.Collect(maps.Keys(refs.Folders)), nil)
	if err != nil {
		return err
	}
	for i := range plans {
		projectPlanSources(&plans[i], visible.Folders)
	}
	return nil
}

func projectPlanSources(plan *model.TrainingPlan, folders map[uuid.UUID]struct{}) {
	plan.SourceFolderIDs = slices.DeleteFunc(slices.Clone(plan.SourceFolderIDs), func(id uuid.UUID) bool {
		_, visible := folders[id]
		return !visible
	})
	plan.Config.Cards = maps.Clone(plan.Config.Cards)
	for key := range plan.Config.Cards {
		id, err := uuid.Parse(key)
		if _, visible := folders[id]; err != nil || !visible {
			delete(plan.Config.Cards, key)
		}
	}
}

func projectPlan(tx repository.Tx, plan model.TrainingPlan) (model.TrainingPlan, error) {
	plans := []model.TrainingPlan{plan}
	err := projectPlans(tx, plans)
	return plans[0], err
}

func projectPlanChanges(tx repository.Tx, history []model.PlanChange) error {
	if len(history) == 0 {
		return nil
	}
	refs := newReplayCollector()
	details := make([]planChangeDetails, len(history))
	for i, change := range history {
		entry := &details[i]
		if err := json.Unmarshal(change.Details, entry); err != nil || entry.Result.Plan.ID != change.PlanID {
			*entry = planChangeDetails{}
			continue
		}
		refs.plan(entry.Result.Plan)
		for _, progress := range entry.Result.Changes {
			refs.material(progress.MaterialID, uuid.Nil, nil)
		}
	}
	visible, err := tx.VisiblePrivateContent(slices.Collect(maps.Keys(refs.Folders)), slices.Collect(maps.Keys(refs.Materials)))
	if err != nil {
		return err
	}
	for i, entry := range details {
		if entry.Result.Plan.ID == uuid.Nil {
			// Preserve the history row without echoing unrecognized stored details.
			history[i].Details = json.RawMessage(`{}`)
			continue
		}
		projectPlanSources(&entry.Result.Plan, visible.Folders)
		entry.Result.Changes = slices.DeleteFunc(entry.Result.Changes, func(progress ProgressChange) bool {
			folder, readable := visible.Materials[progress.MaterialID]
			return !readable || !slices.Contains(entry.Result.Plan.SourceFolderIDs, folder)
		})
		history[i].Details, err = json.Marshal(entry)
		if err != nil {
			return err
		}
	}
	return nil
}
