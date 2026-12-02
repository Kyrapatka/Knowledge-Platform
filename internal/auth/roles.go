package auth

import (
	"fmt"
	"strings"
)

type Role string

const (
	RoleAuthor        Role = "author"
	RoleTrustedAuthor Role = "trusted_author"
	RoleModerator     Role = "moderator"
	RoleAdmin         Role = "admin"
	RoleGod           Role = "god"
)

type RoleSet uint8

var assignedRoles = [...]Role{RoleAuthor, RoleTrustedAuthor, RoleModerator, RoleAdmin, RoleGod}

func ParseRoleSet(encoded string) (RoleSet, error) {
	var roles RoleSet
	if encoded == "" {
		return roles, nil
	}
	for _, name := range strings.Split(encoded, ",") {
		var bit RoleSet
		for i, role := range assignedRoles {
			if Role(name) == role {
				bit = 1 << i
				break
			}
		}
		if bit == 0 || roles&bit != 0 {
			return 0, fmt.Errorf("invalid role assignment in session authority")
		}
		roles |= bit
	}
	return roles, nil
}

func (r RoleSet) Has(role Role) bool {
	for i, assigned := range assignedRoles {
		if role == assigned {
			return r&(1<<i) != 0
		}
	}
	return false
}

type Capability string

const (
	PersonalLibrary  Capability = "personal_library"
	Train            Capability = "train"
	PublishOwnFolder Capability = "publish_own_folder"
	SubmitArticle    Capability = "submit_article"
	SubmitDocument   Capability = "submit_document"
	PublishArticle   Capability = "publish_article"
	PublishDocument  Capability = "publish_document"
	ReviewContent    Capability = "review_content"
	ModerateReports  Capability = "moderate_reports"
	ManageRoles      Capability = "manage_roles"
	ManagePlatform   Capability = "manage_platform"
	ApplySanctions   Capability = "apply_sanctions"
	HidePublication  Capability = "hide_publication"
)

type CapabilityState struct {
	Code           Capability `json:"code"`
	StepUpRequired bool       `json:"step_up_required"`
}

var capabilities = [...]CapabilityState{
	{PersonalLibrary, false}, {Train, false}, {PublishOwnFolder, false},
	{SubmitArticle, false}, {SubmitDocument, false},
	{PublishArticle, true}, {PublishDocument, true},
	{ReviewContent, true}, {ModerateReports, true},
	{ManageRoles, true}, {ManagePlatform, true}, {ApplySanctions, true}, {HidePublication, true},
}

func (r RoleSet) Eligible(code Capability) bool {
	switch code {
	case PersonalLibrary, Train, PublishOwnFolder:
		return true
	case SubmitArticle, SubmitDocument:
		return r.Has(RoleAuthor) || r.Has(RoleTrustedAuthor) || r.Has(RoleGod)
	case PublishArticle, PublishDocument:
		return r.Has(RoleTrustedAuthor) || r.Has(RoleGod)
	case ReviewContent, ModerateReports:
		return r.Has(RoleModerator) || r.Has(RoleGod)
	case ManageRoles, ManagePlatform, ApplySanctions, HidePublication:
		return r.Has(RoleAdmin) || r.Has(RoleGod)
	default:
		return false
	}
}

func (r RoleSet) Capabilities() []CapabilityState {
	allowed := make([]CapabilityState, 0, len(capabilities))
	for _, candidate := range capabilities {
		if r.Eligible(candidate.Code) {
			allowed = append(allowed, candidate)
		}
	}
	return allowed
}

func (r RoleSet) RequiredPasskeys() int {
	switch {
	case r.Has(RoleAdmin) || r.Has(RoleGod):
		return 2
	case r.Has(RoleModerator) || r.Has(RoleTrustedAuthor):
		return 1
	default:
		return 0
	}
}

func (r RoleSet) AllowsStepUpFor(code Capability) bool {
	for _, action := range capabilities {
		if action.Code == code {
			return action.StepUpRequired && r.Eligible(code)
		}
	}
	return false
}
