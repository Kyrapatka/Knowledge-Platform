package auth

import "testing"

func TestRoleEligibilityHasNoHierarchyOrWildcard(t *testing.T) {
	for _, test := range []struct {
		name        string
		assign      string
		allow       []Capability
		deny        []Capability
		minimumKeys int
	}{
		{"base", "", []Capability{PersonalLibrary, Train, PublishOwnFolder}, []Capability{SubmitArticle, ManageRoles}, 0},
		{"author", "author", []Capability{SubmitArticle, SubmitDocument}, []Capability{PublishArticle, ReviewContent}, 0},
		{"trusted", "trusted_author", []Capability{SubmitArticle, PublishDocument}, []Capability{ReviewContent, ManageRoles}, 1},
		{"moderator", "moderator", []Capability{ReviewContent, ModerateReports}, []Capability{SubmitArticle, ManageRoles}, 1},
		{"admin", "admin", []Capability{ManageRoles, ApplySanctions}, []Capability{ReviewContent, PublishArticle}, 2},
		{"combined", "author,moderator", []Capability{SubmitArticle, ReviewContent}, []Capability{PublishArticle, ManageRoles}, 1},
		{"administrator and moderator", "admin,moderator", []Capability{ManageRoles, ReviewContent}, []Capability{PublishArticle}, 2},
		{"god", "god", []Capability{SubmitArticle, PublishArticle, ReviewContent, ManageRoles}, []Capability{"read_foreign_private", "assign_god", "future_action"}, 2},
	} {
		t.Run(test.name, func(t *testing.T) {
			roles, err := ParseRoleSet(test.assign)
			if err != nil {
				t.Fatal(err)
			}
			if got := roles.RequiredPasskeys(); got != test.minimumKeys {
				t.Fatalf("required passkeys: got %d, want %d", got, test.minimumKeys)
			}
			for _, code := range test.allow {
				if !roles.Eligible(code) {
					t.Errorf("expected %s to be eligible", code)
				}
			}
			for _, code := range test.deny {
				if roles.Eligible(code) || roles.AllowsStepUpFor(code) {
					t.Errorf("unexpected eligibility for %s", code)
				}
			}
			for _, cap := range roles.Capabilities() {
				if !roles.Eligible(cap.Code) {
					t.Errorf("projection included ineligible capability %s", cap.Code)
				}
				if cap.StepUpRequired != roles.AllowsStepUpFor(cap.Code) {
					t.Errorf("capability %s disagrees with the step-up guard", cap.Code)
				}
				if (cap.Code == ManageRoles || cap.Code == ReviewContent || cap.Code == PublishArticle) && !cap.StepUpRequired {
					t.Errorf("projection omitted step-up for %s", cap.Code)
				}
			}
		})
	}
	for _, value := range []string{"guest", "user", "admin,admin", "god,unknown"} {
		if _, err := ParseRoleSet(value); err == nil {
			t.Fatalf("accepted invalid assignment %q", value)
		}
	}
}
