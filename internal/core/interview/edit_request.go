package interview

import (
	"time"

	"github.com/google/uuid"
)

type profileEditRequest struct {
	ExpectedVersion     *int32            `json:"expected_version"`
	Domain              string            `json:"domain"`
	Frequency           int               `json:"frequency"`
	FrequencyConfidence float64           `json:"frequency_confidence"`
	InterviewDifficulty int               `json:"interview_difficulty"`
	Specificity         int               `json:"specificity"`
	RootWeight          int               `json:"root_weight"`
	FollowupWeight      int               `json:"followup_weight"`
	LevelMin            int               `json:"level_min"`
	LevelMax            int               `json:"level_max"`
	Topic               string            `json:"topic"`
	Subtopic            string            `json:"subtopic"`
	InterviewProfiles   []string          `json:"interview_profiles"`
	Status              string            `json:"status"`
	Concepts            []QuestionConcept `json:"concepts"`

	// Legacy editors submit a copy of the response. None of these fields enters the command.
	MaterialID     *uuid.UUID `json:"material_id"`
	FolderID       *uuid.UUID `json:"folder_id"`
	ProfileVersion *int32     `json:"profile_version"`
	CreatedAt      *time.Time `json:"created_at"`
	UpdatedAt      *time.Time `json:"updated_at"`
	SeedKey        *string    `json:"seed_key"`
	SeedRevision   *string    `json:"seed_revision"`
	Ungraded       bool       `json:"ungraded"`
}

func (r profileEditRequest) update() ProfileRequest {
	return ProfileRequest{
		ExpectedVersion: int(*r.ExpectedVersion),
		Profile: Profile{
			Domain: r.Domain, Frequency: r.Frequency, FrequencyConfidence: r.FrequencyConfidence,
			InterviewDifficulty: r.InterviewDifficulty, Specificity: r.Specificity, RootWeight: r.RootWeight,
			FollowupWeight: r.FollowupWeight, LevelMin: r.LevelMin, LevelMax: r.LevelMax,
			Topic: r.Topic, Subtopic: r.Subtopic, InterviewProfiles: r.InterviewProfiles,
			Status: r.Status, Concepts: r.Concepts,
		},
	}
}

type conceptEditRequest struct {
	DisplayName     string  `json:"display_name"`
	Domain          string  `json:"domain"`
	Topic           string  `json:"topic"`
	Aliases         []Alias `json:"aliases"`
	Version         *int32  `json:"version"`
	ExpectedVersion *int32  `json:"expected_version"`

	// The path and the authenticated account identify the concept.
	ID   *uuid.UUID `json:"id"`
	Slug *string    `json:"slug"`
}

func (r conceptEditRequest) revision() (int, bool) {
	version := r.Version
	if r.ExpectedVersion != nil {
		if version != nil && *version != *r.ExpectedVersion {
			return 0, false
		}
		version = r.ExpectedVersion
	}
	if version == nil || *version < 0 {
		return 0, false
	}
	return int(*version), true
}
