package postgres

import (
	"encoding/json"
	"sort"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/core/interview"
	"github.com/Kyrapatka/knowledge-platform/internal/core/interview/graph"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/Kyrapatka/knowledge-platform/internal/core/training/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/access"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
)

type graphTx struct{ t *runtimeTx }

func (t *runtimeTx) InterviewGraph() repository.InterviewGraphRepository { return &graphTx{t} }
func (g *graphTx) RootCandidates(p model.TrainingPlan, s model.TrainingSession, now time.Time) ([]graph.Candidate, error) {
	return g.candidates(p, s, now, true)
}
func (g *graphTx) FollowUpCandidates(p model.TrainingPlan, s model.TrainingSession, now time.Time) ([]graph.Candidate, error) {
	return g.candidates(p, s, now, false)
}
func (g *graphTx) candidates(p model.TrainingPlan, s model.TrainingSession, now time.Time, root bool) ([]graph.Candidate, error) {
	out := []graph.Candidate{}
	if p.UserID != g.t.user || s.UserID != g.t.user {
		return out, repository.ErrNotFound
	}
	query := activeTrainingMaterials(g.t.db.Table("materials m"), g.t.user).Joins("JOIN interview_question_profiles q ON q.material_id=m.id AND q.folder_id=m.folder_id").
		Joins("LEFT JOIN user_material_progress p ON p.material_id=m.id AND p.user_id=? AND p.track=? AND ((p.track='cram' AND p.plan_id=?) OR (p.track<>'cram' AND p.plan_id IS NULL))", g.t.user, p.Track, p.ID).
		Where("f.template_key='interview_questions' AND m.folder_id IN ? AND q.status IN ('ready','draft')", p.SourceFolderIDs).
		Where("COALESCE(btrim(m.values->>'question'),'') NOT IN ('','.')").
		Where("(p.material_id IS NULL OR (p.algorithm_key=? AND p.algorithm_version=?))", p.AlgorithmKey, p.AlgorithmVersion)
	query = selectedMaterials(query, s.Selection)
	if p.ID == uuid.Nil {
		// No progress join: existing schedules/algorithm versions cannot hide mock
		// candidates or create progress. Profile-less ordinary imports use metadata.
		query = activeTrainingMaterials(g.t.db.Table("materials m"), g.t.user).Joins("LEFT JOIN interview_question_profiles q ON q.material_id=m.id AND q.folder_id=m.folder_id").
			Where("f.template_key='interview_questions' AND m.folder_id IN ? AND COALESCE(q.status,'ready') IN ('ready','draft')", p.SourceFolderIDs).
			Where("COALESCE(btrim(m.values->>'question'),'') NOT IN ('','.')")
		query = selectedMaterials(query, s.Selection)
		// Mock planning includes fallback-only questions and all selected content.
		err := query.Select(`m.id AS material_id,m.folder_id,f.title AS folder_title,COALESCE(m.metadata->>'keywords','') AS keywords,
 m.values->>'question' AS question,COALESCE(NULLIF(m.metadata->>'topic',''),m.metadata->>'category','') AS topic,
 COALESCE(q.domain,m.metadata->>'domain','') AS domain,COALESCE(q.subtopic,m.metadata->>'subtopic',m.metadata->>'category','') AS subtopic,
 COALESCE(q.status,'ready') AS status,COALESCE(q.frequency,5) AS frequency,COALESCE(q.interview_difficulty,3) AS interview_difficulty,
 COALESCE(q.specificity,2) AS specificity,COALESCE(q.root_weight,5) AS root_weight,COALESCE(q.followup_weight,5) AS followup_weight,
 COALESCE(q.level_min,1) AS level_min,COALESCE(q.level_max,5) AS level_max,q.seed_key,q.profile_version,
 (COALESCE(btrim(m.values->>'answer'),'') NOT IN ('','.') OR COALESCE(btrim(m.values->>'short_answer'),'') NOT IN ('','.')) AS has_answer`).Order("m.id").Scan(&out).Error
		if err != nil {
			return nil, err
		}
	}
	if root {
		query = query.Where("q.root_weight>0")
	}
	var err error
	if p.ID != uuid.Nil {
		err = query.Select(`q.*,m.id AS material_id,m.folder_id,m.values->>'question' AS question,COALESCE(m.metadata->>'topic',m.metadata->>'category','') AS topic,
 (COALESCE(btrim(m.values->>'answer'),'') NOT IN ('','.') OR COALESCE(btrim(m.values->>'short_answer'),'') NOT IN ('','.')) AS has_answer, (p.material_id IS NULL) AS new, COALESCE(p.next_review_at<=?,FALSE) AS due,
 CASE WHEN p.material_id IS NULL THEN 1.0 ELSE LEAST(1.0,GREATEST(0.0,(p.wrong_count+1.0)/(p.correct_count+p.wrong_count+2.0))) END AS learning_need`, now).
			Order("m.id").Limit(5000).Scan(&out).Error
	}
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(out))
	byID := map[uuid.UUID]int{}
	for i := range out {
		ids[i] = out[i].MaterialID
		byID[ids[i]] = i
		out[i].Concepts = []graph.Link{}
	}
	if len(ids) == 0 {
		return out, nil
	}
	var links []struct {
		MaterialID uuid.UUID
		Slug, Role string
		Weight     float64
		Ordinal    int
	}
	if err = g.t.db.Table("interview_question_concepts q").Select("q.material_id,c.slug,q.role,q.weight,q.ordinal").Joins("JOIN interview_concepts c ON c.id=q.concept_id").Where("q.material_id IN ? AND c.owner_id=?", ids, g.t.user).Order("q.material_id,q.role,q.ordinal,c.slug").Scan(&links).Error; err != nil {
		return nil, err
	}
	for _, l := range links {
		i := byID[l.MaterialID]
		out[i].Concepts = append(out[i].Concepts, graph.Link{Slug: l.Slug, Role: l.Role, Weight: l.Weight, Ordinal: l.Ordinal})
	}
	var memberships []struct {
		MaterialID  uuid.UUID
		ProfileSlug string
	}
	if err = g.t.db.Table("interview_question_memberships").Where("material_id IN ?", ids).Order("material_id,profile_slug").Find(&memberships).Error; err != nil {
		return nil, err
	}
	for _, m := range memberships {
		i := byID[m.MaterialID]
		out[i].Profiles = append(out[i].Profiles, m.ProfileSlug)
	}
	return out, nil
}
func (g *graphTx) Catalog() (graph.Catalog, error) {
	raw, err := interview.LoadCatalog(g.t.db, g.t.user)
	out := graph.Catalog{DocumentFrequency: map[string]int{}}
	if err != nil {
		return out, err
	}
	for _, c := range raw.Concepts {
		for _, a := range c.Aliases {
			out.Aliases = append(out.Aliases, graph.Alias{ConceptID: c.ID, Slug: c.Slug, Text: a.Alias, Language: a.Language, Weight: a.Weight, WholeWord: a.WholeWord, Constraints: graph.Constraints{RequiresAny: a.Constraints.RequiresAny, RequiresDomain: a.Constraints.RequiresDomain}})
		}
	}
	for _, e := range raw.Edges {
		out.Edges = append(out.Edges, graph.Edge{From: e.From, To: e.To, Relation: e.Relation, Weight: e.Weight})
	}
	var counts []struct {
		Slug  string
		Count int
	}
	err = g.t.db.Table("interview_question_concepts q").Select("c.slug,COUNT(DISTINCT q.material_id) AS count").Joins("JOIN interview_concepts c ON c.id=q.concept_id").Where("c.owner_id=? AND q.role IN ('primary','tested')", g.t.user).Group("c.slug").Scan(&counts).Error
	if err != nil {
		return out, err
	}
	for _, c := range counts {
		out.DocumentFrequency[c.Slug] = c.Count
	}
	var n int64
	query := g.t.db.Table("interview_question_profiles q")
	if resourceregistry.Enabled(g.t.db) {
		query = query.Joins("JOIN resources fr ON fr.id=q.folder_id AND fr.kind='folder'").Where("fr.owner_id=?", g.t.user)
	} else {
		query = query.Joins("JOIN folders f ON f.id=q.folder_id").Where("f.owner_id=?", g.t.user)
	}
	err = query.Count(&n).Error
	out.QuestionCount = int(n)
	return out, err
}
func (g *graphTx) State(id uuid.UUID) (graph.State, error) {
	var out graph.State
	if _, err := g.t.Session(id); err != nil {
		return out, err
	}
	var row struct {
		State   []byte
		Version int
	}
	if err := g.t.db.Table("interview_graph_session_state").Where("session_id=?", id).Take(&row).Error; err != nil {
		return out, translate(err)
	}
	err := json.Unmarshal(row.State, &out)
	out.Version = row.Version
	return out, err
}
func (g *graphTx) SaveState(id uuid.UUID, state graph.State, expected int, now time.Time) (graph.State, error) {
	if _, err := g.t.Session(id); err != nil {
		return state, err
	}
	state.Version = expected + 1
	raw, err := json.Marshal(state)
	if err != nil {
		return state, err
	}
	if expected == 0 {
		err = g.t.db.Table("interview_graph_session_state").Create(map[string]any{"session_id": id, "strategy_version": 1, "state": raw, "version": 1, "created_at": now, "updated_at": now}).Error
		return state, err
	}
	r := g.t.db.Table("interview_graph_session_state").Where("session_id=? AND version=?", id, expected).Updates(map[string]any{"state": raw, "version": state.Version, "updated_at": now})
	if r.Error != nil {
		return state, r.Error
	}
	if r.RowsAffected != 1 {
		return state, repository.ErrConflict
	}
	return state, nil
}
func (g *graphTx) SaveSelection(e model.GraphSelectionEvent) error {
	if _, err := g.t.Session(e.SessionID); err != nil {
		return err
	}
	return g.t.db.Table("interview_graph_selection_events").Create(&e).Error
}
func (g *graphTx) Selection(session, id uuid.UUID) (model.GraphSelectionEvent, error) {
	var e model.GraphSelectionEvent
	if _, err := g.t.Session(session); err != nil {
		return e, err
	}
	err := g.t.db.Table("interview_graph_selection_events").Where("session_id=? AND id=? AND undone_at IS NULL", session, id).Take(&e).Error
	return e, translate(err)
}
func (g *graphTx) LatestSelection(session uuid.UUID) (*model.GraphSelectionEvent, error) {
	if _, err := g.t.Session(session); err != nil {
		return nil, err
	}
	var events []model.GraphSelectionEvent
	err := g.t.db.Table("interview_graph_selection_events").Where("session_id=? AND undone_at IS NULL", session).Order("selection_order DESC,id DESC").Limit(1).Find(&events).Error
	if err != nil || len(events) == 0 {
		return nil, err
	}
	return &events[0], nil
}
func (g *graphTx) UndoSelection(session, id uuid.UUID, now time.Time) error {
	if _, err := g.t.Session(session); err != nil {
		return err
	}
	r := g.t.db.Table("interview_graph_selection_events").Where("session_id=? AND id=? AND undone_at IS NULL", session, id).Update("undone_at", now)
	if r.Error != nil {
		return r.Error
	}
	if r.RowsAffected != 1 {
		return repository.ErrConflict
	}
	return nil
}
func (g *graphTx) Statistics(session uuid.UUID) (model.GraphStatistics, error) {
	out := model.GraphStatistics{ConceptCoverage: []model.ConceptCoverage{}}
	if _, err := g.t.Session(session); err != nil {
		return out, err
	}
	var rows []struct {
		Action         string
		ReviewCredit   bool
		DepthAfter     int
		Snapshot       []byte
		FromMaterialID *uuid.UUID
		VisibleFolder  *uuid.UUID
	}
	// Retain the learner's historical totals and expose concept labels only for visible cards.
	visible := access.PrivateMaterials(g.t.db, access.PrivateFolders(g.t.db, g.t.user)).Select("m.id,m.folder_id")
	err := g.t.db.Raw(`SELECT e.action,e.review_credit,s.depth_after,s.snapshot,s.from_material_id,v.folder_id AS visible_folder FROM training_events e
 JOIN LATERAL (SELECT x.* FROM interview_graph_selection_events x WHERE x.session_id=e.session_id AND x.to_material_id=e.material_id AND x.undone_at IS NULL AND ((e.graph_selection_event_id IS NOT NULL AND x.id=e.graph_selection_event_id) OR (e.graph_selection_event_id IS NULL AND x.created_at<=e.created_at)) ORDER BY x.selection_order DESC,x.id LIMIT 1) s ON TRUE
 LEFT JOIN (?) v ON v.id=e.material_id
 WHERE e.user_id=? AND e.session_id=? AND e.undone_at IS NULL AND s.undone_at IS NULL AND e.action IN ('correct','wrong') ORDER BY s.selection_order,e.id`, visible, g.t.user, session).Scan(&rows).Error
	if err != nil {
		return out, err
	}
	coverage := map[string]*model.ConceptCoverage{}
	domains := map[uuid.UUID]string{}
	totalDepth := 0
	for _, r := range rows {
		var c graph.Candidate
		if err := json.Unmarshal(r.Snapshot, &c); err != nil {
			return out, err
		}
		domains[c.MaterialID] = c.Domain
		if r.ReviewCredit {
			out.ScheduledReviews++
		} else {
			out.InterviewProbes++
		}
		if r.Action == "correct" {
			out.Correct++
		} else {
			out.Wrong++
		}
		out.MaxDepth = max(out.MaxDepth, r.DepthAfter)
		totalDepth += r.DepthAfter
		if r.FromMaterialID != nil && domains[*r.FromMaterialID] != "" && domains[*r.FromMaterialID] != c.Domain {
			out.CrossDomainTransitions++
		}
		if r.VisibleFolder == nil || (c.FolderID != uuid.Nil && *r.VisibleFolder != c.FolderID) {
			continue
		}
		seen := map[string]bool{}
		for _, l := range c.Concepts {
			if (l.Role != "primary" && l.Role != "tested") || seen[l.Slug] {
				continue
			}
			seen[l.Slug] = true
			if coverage[l.Slug] == nil {
				coverage[l.Slug] = &model.ConceptCoverage{Slug: l.Slug}
			}
			x := coverage[l.Slug]
			x.Asked++
			if r.Action == "correct" {
				x.Correct++
			} else {
				x.Wrong++
			}
		}
	}
	if len(rows) > 0 {
		out.AverageDepth = float64(totalDepth) / float64(len(rows))
	}
	for _, v := range coverage {
		out.ConceptCoverage = append(out.ConceptCoverage, *v)
	}
	sort.Slice(out.ConceptCoverage, func(i, j int) bool { return out.ConceptCoverage[i].Slug < out.ConceptCoverage[j].Slug })
	return out, nil
}
