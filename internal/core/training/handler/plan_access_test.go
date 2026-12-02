package handler_test

import (
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/algorithm"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/service"
	"github.com/google/uuid"
)

func TestPlanAndChangeHistoryConcealWithdrawnSources(t *testing.T) {
	f := newFixture(t)
	material := f.material(t, "withdrawn source")
	plan := f.plan(t)
	path := "/training/plans/" + plan.ID.String()
	decode[model.SessionView](t, f.request(f.user, "POST", path+"/sessions", nil), 200)
	changed := decode[service.ChangeResult](t, f.request(f.user, "POST", path+"/algorithm", service.ChangeRequest{
		CommandID: uuid.New(), ExpectedVersion: plan.Version, AlgorithmKey: "english_adaptive",
		Mode: algorithm.ResetStage, EndActiveSession: true,
	}), 200)
	if len(changed.Changes) != 1 || changed.Changes[0].MaterialID != material {
		t.Fatalf("expected a saved change tied to the fixture card, got %+v", changed.Changes)
	}
	before := f.request(f.user, "GET", path+"/changes", nil)
	if !strings.Contains(before.Body.String(), material.String()) {
		t.Fatal("visible fixture material was missing from the change history")
	}
	otherFolder := uuid.New()
	f.exec(t, `INSERT INTO folders(id,owner_id,title,template_key,config,training_config)
		SELECT ?,owner_id,'Other','custom_origin',config,training_config FROM folders WHERE id=?`, otherFolder, f.folder)
	f.exec(t, "UPDATE materials SET folder_id=? WHERE id=?", otherFolder, material)
	moved := f.request(f.user, "GET", path+"/changes", nil)
	if moved.Code != 200 || strings.Contains(moved.Body.String(), material.String()) || !strings.Contains(moved.Body.String(), f.folder.String()) {
		t.Fatalf("the change history lost the original plan or exposed a card outside its sources: HTTP %d %s", moved.Code, moved.Body.String())
	}
	f.exec(t, "UPDATE materials SET folder_id=? WHERE id=?", f.folder, material)
	f.exec(t, "UPDATE folders SET deleted_at=? WHERE id=?", f.now, f.folder)
	for _, route := range []struct{ method, path string }{
		{"GET", path}, {"GET", "/training/plans"}, {"GET", path + "/changes"}, {"POST", path + "/cancel"},
	} {
		response := f.request(f.user, route.method, route.path, nil)
		body := response.Body.String()
		if response.Code != 200 || !strings.Contains(body, plan.ID.String()) ||
			strings.Contains(body, f.folder.String()) || strings.Contains(body, material.String()) {
			t.Errorf("%s %s exposed the withdrawn source or lost the plan: HTTP %d %s", route.method, route.path, response.Code, body)
		}
	}
	var saved bool
	if err := f.db.Raw("SELECT EXISTS (SELECT 1 FROM training_plan_changes WHERE plan_id=? AND details #>> '{result,changes,0,material_id}'=?)", plan.ID, material.String()).Scan(&saved).Error; err != nil || !saved {
		t.Fatalf("response projection changed stored history: %v", err)
	}
}
