package model

import (
	"github.com/google/uuid"
	"time"
)

// SessionSource is an immutable launch selection. Empty Topics means all topics;
// __none__ selects materials without a topic. It never changes a material's metadata.
type SessionSource struct {
	FolderID    uuid.UUID   `json:"folder_id"`
	MaterialIDs []uuid.UUID `json:"material_ids,omitempty"`
	Topics      []string    `json:"topics,omitempty"`
}

type CombinedComponent struct {
	Session  TrainingSession `json:"session"`
	Plan     TrainingPlan    `json:"plan"`
	Summary  SessionSummary  `json:"summary"`
	PoolSize int             `json:"pool_size"`
}

type CombinedCurrent struct {
	SessionID    uuid.UUID     `json:"session_id"`
	PlanID       uuid.UUID     `json:"plan_id"`
	AlgorithmKey string        `json:"algorithm_key"`
	Presentation *Presentation `json:"presentation"`
}

// PoolPreview exposes the configured card fields without opening a gradable attempt.
type PoolPreview struct {
	SessionID  uuid.UUID   `json:"session_id"`
	MaterialID uuid.UUID   `json:"material_id"`
	FolderID   uuid.UUID   `json:"folder_id"`
	Question   []CardField `json:"question"`
	Answer     []CardField `json:"answer"`
}

type CombinedView struct {
	UndoActions  []uuid.UUID         `json:"undo_actions"`
	Sessions     []CombinedComponent `json:"sessions"`
	Current      *CombinedCurrent    `json:"current"`
	PoolPreviews []PoolPreview       `json:"pool_previews,omitempty"`
	Summary      SessionSummary      `json:"summary"`
	NextReviewAt *time.Time          `json:"next_review_at"`
	EmptyReason  string              `json:"empty_reason,omitempty"`
}

type Availability struct {
	Total        int64
	Pending      int64
	NextReviewAt *time.Time
}
