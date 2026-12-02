package app

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/google/uuid"
)

func TestCapabilitiesFollowCurrentRolesWithTheSameAccessToken(t *testing.T) {
	ctx, conn, app, cfg := identityFixture(t)
	type login struct {
		Access string                 `json:"access_token"`
		User   struct{ ID uuid.UUID } `json:"user"`
	}
	register := func(nickname string) login {
		t.Helper()
		var credentials login
		body := `{"nickname":"` + nickname + `","password":"synthetic-test-passphrase"}`
		identityPOST(t, ctx, app, "/auth/register", "", body, http.StatusCreated, &credentials)
		if credentials.Access == "" || credentials.User.ID == uuid.Nil {
			t.Fatal("registration did not return account and credentials")
		}
		return credentials
	}
	capabilities := func(access string, wantRevision int64, wantExtra map[auth.Capability]bool) {
		t.Helper()
		w := identityRequest(ctx, app, http.MethodGet, "/auth/capabilities", access, "")
		if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("protected capability response: status %d, cache %q", w.Code, w.Header().Get("Cache-Control"))
		}
		var got struct {
			Revision int64                  `json:"authz_revision"`
			Eligible []auth.CapabilityState `json:"eligible"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		want := map[auth.Capability]bool{auth.PersonalLibrary: false, auth.Train: false, auth.PublishOwnFolder: false}
		for code, stepUp := range wantExtra {
			want[code] = stepUp
		}
		if got.Revision != wantRevision || len(got.Eligible) != len(want) {
			t.Fatalf("unexpected projection at revision %d: %+v", wantRevision, got)
		}
		for _, item := range got.Eligible {
			stepUp, ok := want[item.Code]
			if !ok || item.StepUpRequired != stepUp {
				t.Fatalf("unexpected capability %+v", item)
			}
			delete(want, item.Code)
		}
	}
	if w := identityRequest(ctx, app, http.MethodGet, "/auth/capabilities", "", ""); w.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated capability response: %d", w.Code)
	}
	target, operator, unrelated := register("role-subject"), register("role-operator"), register("role-independent")
	capabilities(target.Access, 0, nil)
	capabilities(operator.Access, 0, nil)
	if err := authpg.BootstrapIdentity(ctx, conn, operator.User.ID, uuid.New()); err != nil {
		t.Fatal(err)
	}

	// There is no HTTP role writer in this slice. Seed each change directly
	// through the database backstop as the synthetic schema owner.
	change := func(role auth.Role, grant bool) {
		t.Helper()
		tx, err := conn.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(context.Background())
		if _, err := tx.Exec(ctx, "SELECT generation FROM role_admin_guard WHERE singleton FOR UPDATE"); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, "SELECT id FROM users WHERE id=ANY($1) ORDER BY id FOR UPDATE", []uuid.UUID{target.User.ID, operator.User.ID}); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('kp.role_request_id',$1,true), set_config('kp.role_actor_id',$2,true),
			set_config('kp.role_reason','role_change',true)`, uuid.NewString(), operator.User.ID.String()); err != nil {
			t.Fatal(err)
		}
		if grant {
			_, err = tx.Exec(ctx, "INSERT INTO user_roles(user_id,role,granted_by) VALUES($1,$2,$3)", target.User.ID, role, operator.User.ID)
		} else {
			_, err = tx.Exec(ctx, "DELETE FROM user_roles WHERE user_id=$1 AND role=$2", target.User.ID, role)
		}
		if err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
	}
	change(auth.RoleAuthor, true)
	change(auth.RoleModerator, true)
	capabilities(target.Access, 2, map[auth.Capability]bool{
		auth.SubmitArticle: false, auth.SubmitDocument: false, auth.ReviewContent: true, auth.ModerateReports: true,
	})
	change(auth.RoleAuthor, false)
	capabilities(target.Access, 3, map[auth.Capability]bool{auth.ReviewContent: true, auth.ModerateReports: true})
	capabilities(unrelated.Access, 0, nil)

	var auditMatches bool
	if err := conn.QueryRow(ctx, `SELECT count(*)=3 AND bool_and(actor_id=$2 AND reason_code='role_change')
		AND array_agg(operation || ':' || role || ':' || before_revision || '>' || after_revision ORDER BY after_revision)
			= ARRAY['grant:author:0>1','grant:moderator:1>2','revoke:author:2>3']
		FROM role_audit_events WHERE target_id=$1`, target.User.ID, operator.User.ID).Scan(&auditMatches); err != nil || !auditMatches {
		t.Fatalf("role revisions and audit differ: %v", err)
	}
	jwt, err := token.NewJWTManager(cfg.JWTSecret, cfg.JWTIssuer, cfg.AccessTokenTTL)
	if err != nil {
		t.Fatal(err)
	}
	claims, err := jwt.ParseAccessToken(ctx, target.Access)
	if err != nil || claims.Roles != 0 || claims.AuthzRevision != 0 {
		t.Fatalf("signed access token carried role authority: %v", err)
	}
	if err := app.Close(); err != nil {
		t.Fatal(err)
	}
	if w := identityRequest(ctx, app, http.MethodGet, "/auth/capabilities", target.Access, ""); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("unavailable authority returned %d", w.Code)
	}
}

func TestAppRejectsDisabledRoleAuthorityGuard(t *testing.T) {
	ctx, conn, _, cfg := identityFixture(t)
	if _, err := conn.Exec(ctx, "ALTER TABLE user_roles DISABLE TRIGGER identity_role_audit"); err != nil {
		t.Fatal(err)
	}
	app, err := New(cfg, testLogger())
	if app != nil {
		_ = app.Close()
	}
	if err == nil || !strings.Contains(err.Error(), "incomplete role authority schema") {
		t.Fatalf("application accepted a disabled role audit trigger: %v", err)
	}
}
