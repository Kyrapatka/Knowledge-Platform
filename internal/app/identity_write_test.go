package app

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/core/training/model"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type identityTestCredentials struct {
	Access  string                 `json:"access_token"`
	Refresh string                 `json:"refresh_token"`
	User    struct{ ID uuid.UUID } `json:"user"`
}

const raceTestAccount = `{"nickname":"session-race","password":"synthetic-test-passphrase"}`

func TestGradeAndRevokeFollowTransactionOrder(t *testing.T) {
	for _, test := range []struct {
		name       string
		trigger    string
		gradeFirst bool
		logoutAll  bool
	}{
		{"revoke first", "BEFORE UPDATE OF revoked_at ON auth_sessions", false, false},
		{"grade first", "BEFORE INSERT ON training_events", true, false},
		{"logout all first", "BEFORE UPDATE OF revoked_at ON auth_sessions", false, true},
		{"grade before logout all", "BEFORE INSERT ON training_events", true, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			ctx, conn, app, _ := identityFixture(t)
			var account identityTestCredentials
			identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &account)
			var folder, material struct{ ID uuid.UUID }
			identityPOST(t, ctx, app, "/folders", account.Access, `{"title":"Race fixture","template_key":"english_words"}`, 201, &folder)
			identityPOST(t, ctx, app, "/folders/"+folder.ID.String()+"/materials", account.Access,
				`{"values":{"foreign":"hello","native":"world"}}`, 201, &material)
			var view model.CombinedView
			identityPOST(t, ctx, app, "/training/combined", account.Access, fmt.Sprintf(`{"sources":[{"folder_id":%q}]}`, folder.ID), 200, &view)
			if view.Current == nil || view.Current.Presentation == nil {
				t.Fatal("training fixture did not produce a presentation")
			}
			presentation := view.Current.Presentation
			command := uuid.New()
			actionPath := "/training/sessions/" + view.Current.SessionID.String() + "/actions"
			actionBody := fmt.Sprintf(`{"command_id":%q,"presentation_id":%q,"expected_version":%d,"action":"correct"}`,
				command, presentation.ID, presentation.ProgressVersion)
			logout := func() <-chan int {
				if test.logoutAll {
					return asyncIdentityPOST(ctx, app, "/auth/logout-all", account.Access, "")
				}
				return asyncIdentityPOST(ctx, app, "/auth/logout", "", fmt.Sprintf(`{"refresh_token":%q}`, account.Refresh))
			}
			progress := func() (string, int) {
				t.Helper()
				var snapshot string
				var version int
				err := conn.QueryRow(ctx, `SELECT to_jsonb(p)::text,p.version FROM user_material_progress p
					WHERE p.user_id=$1 AND p.material_id=$2 AND p.track='default'`, account.User.ID, material.ID).Scan(&snapshot, &version)
				if err != nil {
					t.Fatal(err)
				}
				return snapshot, version
			}
			before, version := progress()

			controller, release := holdIdentityWrite(t, ctx, conn, test.trigger)
			defer release()
			var grade, revoke <-chan int
			if test.gradeFirst {
				grade = asyncIdentityPOST(ctx, app, actionPath, account.Access, actionBody)
				gradePID := awaitIdentityBlocked(t, ctx, conn, controller, grade, "grade at trigger")
				revoke = logout()
				awaitIdentityBlocked(t, ctx, conn, gradePID, revoke, "logout behind grade")
			} else {
				revoke = logout()
				logoutPID := awaitIdentityBlocked(t, ctx, conn, controller, revoke, "logout at trigger")
				grade = asyncIdentityPOST(ctx, app, actionPath, account.Access, actionBody)
				awaitIdentityBlocked(t, ctx, conn, logoutPID, grade, "grade behind logout")
			}
			release()
			wantGrade, wantWrites := 401, 0
			if test.gradeFirst {
				wantGrade, wantWrites = 200, 1
			}
			awaitIdentityStatus(t, ctx, grade, wantGrade, "grade")
			awaitIdentityStatus(t, ctx, revoke, 204, "logout")
			var events, receipts int
			if err := conn.QueryRow(ctx, `SELECT
				(SELECT count(*) FROM training_events WHERE user_id=$1 AND command_id=$2),
				(SELECT count(*) FROM training_commands WHERE user_id=$1 AND command_id=$2)`, account.User.ID, command).Scan(&events, &receipts); err != nil {
				t.Fatal(err)
			}
			if events != wantWrites || receipts != wantWrites {
				t.Fatalf("grade committed %d events and %d receipts, want %d each", events, receipts, wantWrites)
			}
			after, newVersion := progress()
			if newVersion != version+wantWrites || (wantWrites == 0 && after != before) {
				t.Fatalf("progress changed from version %d to %d, want increment %d", version, newVersion, wantWrites)
			}
			identityPOST(t, ctx, app, "/training/combined/undo", account.Access, `{}`, 401, nil)
		})
	}
}

func TestQuickImportDoesNotCommitAfterSessionRevocation(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var account, second identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &account)
	identityPOST(t, ctx, app, "/auth/login", "", raceTestAccount, 200, &second)
	var folder struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", account.Access, `{"title":"Import fixture","template_key":"english_words"}`, 201, &folder)
	command := uuid.New()
	path := "/folders/" + folder.ID.String() + "/materials/import"
	body := fmt.Sprintf(`{"command_id":%q,"items":[{"client_id":"race","values":{"foreign":"hello","native":"world"}}]}`, command)
	controller, release := holdIdentityWrite(t, ctx, conn, "BEFORE UPDATE OF revoked_at ON auth_sessions")
	defer release()
	revoke := asyncIdentityPOST(ctx, app, "/auth/logout", "", fmt.Sprintf(`{"refresh_token":%q}`, account.Refresh))
	revokePID := awaitIdentityBlocked(t, ctx, conn, controller, revoke, "logout at trigger")
	write := asyncIdentityPOST(ctx, app, path, account.Access, body)
	awaitIdentityBlocked(t, ctx, conn, revokePID, write, "Quick Import behind logout")
	release()
	awaitIdentityStatus(t, ctx, revoke, 204, "logout")
	awaitIdentityStatus(t, ctx, write, 401, "Quick Import")
	var materials, receipts int
	if err := conn.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM materials WHERE folder_id=$1),
		(SELECT count(*) FROM material_import_commands WHERE user_id=$2 AND command_id=$3)`,
		folder.ID, account.User.ID, command).Scan(&materials, &receipts); err != nil {
		t.Fatal(err)
	}
	if materials != 0 || receipts != 0 {
		t.Fatalf("revoked import left %d materials and %d receipts", materials, receipts)
	}
	var result struct{ Created int }
	identityPOST(t, ctx, app, path, second.Access, body, 200, &result)
	if result.Created != 1 {
		t.Fatalf("import with an independent live session created %d materials", result.Created)
	}
}

func TestFolderEditRechecksSessionAfterWaiting(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var account identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &account)
	var folder struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", account.Access, `{"title":"Before wait","template_key":"english_words"}`, 201, &folder)

	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", account.User.ID); err != nil {
		t.Fatal(err)
	}
	path := "/folders/" + folder.ID.String()
	edit := make(chan int, 1)
	go func() {
		edit <- identityRequest(ctx, app, http.MethodPatch, path, account.Access, `{"title":"Write after expiry"}`).Code
	}()
	awaitIdentityBlocked(t, ctx, conn, int32(conn.PgConn().PID()), edit, "folder edit behind account guard")
	if _, err := tx.Exec(ctx, `UPDATE auth_sessions SET created_at=clock_timestamp()-interval '2 hours',
		expires_at=clock_timestamp()-interval '1 hour' WHERE user_id=$1`, account.User.ID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	awaitIdentityStatus(t, ctx, edit, 401, "folder edit")
	var title string
	if err := conn.QueryRow(ctx, "SELECT title FROM folders WHERE id=$1", folder.ID).Scan(&title); err != nil {
		t.Fatal(err)
	}
	if title != "Before wait" {
		t.Fatal("folder title changed after the request session expired")
	}
}

func TestPrivateFolderChecksOwnerBeforeDecoding(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var owner, other identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &owner)
	identityPOST(t, ctx, app, "/auth/register", "", `{"nickname":"folder-visitor","password":"synthetic-test-passphrase"}`, 201, &other)
	var folder struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Private fixture","template_key":"english_words"}`, 201, &folder)
	path := "/folders/" + folder.ID.String()
	if response := identityRequest(ctx, app, http.MethodGet, path, owner.Access, ""); response.Code != 200 {
		t.Fatalf("owner read returned %d", response.Code)
	}
	// This row models legacy data that cannot be decoded into FolderConfig.
	if _, err := conn.Exec(ctx, "UPDATE folders SET config='[]'::jsonb WHERE id=$1", folder.ID); err != nil {
		t.Fatal(err)
	}
	missingPath := "/folders/" + uuid.NewString()
	importBody := fmt.Sprintf(`{"command_id":%q,"items":[]}`, uuid.New())
	bulkBody := fmt.Sprintf(`{"command_id":%q,"action":"delete","material_ids":[%q]}`, uuid.New(), uuid.New())
	for _, req := range []struct{ method, suffix, body string }{
		{http.MethodGet, "", ""},
		{http.MethodPatch, "", `{"title":"Foreign edit"}`},
		{http.MethodDelete, "", ""},
		{http.MethodPatch, "/workshop", `{"expected_version":1,"config":{}}`},
		{http.MethodGet, "/materials", ""},
		{http.MethodPost, "/materials", `{"values":{"foreign":"example","native":"пример"}}`},
		{http.MethodPost, "/materials/import/validate", importBody},
		{http.MethodPost, "/materials/import", importBody},
		{http.MethodPost, "/materials/bulk", bulkBody},
	} {
		t.Run(req.method+req.suffix, func(t *testing.T) {
			missing := identityRequest(ctx, app, req.method, missingPath+req.suffix, other.Access, req.body)
			foreign := identityRequest(ctx, app, req.method, path+req.suffix, other.Access, req.body)
			if missing.Code != 404 || foreign.Code != missing.Code || foreign.Body.String() != missing.Body.String() {
				t.Fatalf("missing status=%d and foreign status=%d produced different responses", missing.Code, foreign.Code)
			}
		})
	}
	var title string
	if err := conn.QueryRow(ctx, "SELECT title FROM folders WHERE id=$1 AND deleted_at IS NULL", folder.ID).Scan(&title); err != nil || title != "Private fixture" {
		t.Fatalf("foreign requests changed the folder: %v", err)
	}
}

func TestPrivateMaterialChecksFolderBeforeDecoding(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var owner, other identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &owner)
	identityPOST(t, ctx, app, "/auth/register", "", `{"nickname":"material-visitor","password":"synthetic-test-passphrase"}`, 201, &other)
	var source, target, card struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Source","template_key":"english_words"}`, 201, &source)
	identityPOST(t, ctx, app, "/folders", other.Access, `{"title":"Target","template_key":"english_words"}`, 201, &target)
	identityPOST(t, ctx, app, "/folders/"+source.ID.String()+"/materials", owner.Access, `{"values":{"foreign":"fixture","native":"пример"}}`, 201, &card)
	if response := identityRequest(ctx, app, http.MethodGet, "/folders/"+source.ID.String()+"/materials/"+card.ID.String(), owner.Access, ""); response.Code != 200 {
		t.Fatalf("owner read returned %d", response.Code)
	}
	response := identityRequest(ctx, app, http.MethodGet, "/library", other.Access, "")
	var library struct{ Folders []struct{ ID uuid.UUID } }
	if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &library) != nil || len(library.Folders) != 1 || library.Folders[0].ID != target.ID {
		t.Fatalf("library projection did not contain exactly the visitor's folder (status %d)", response.Code)
	}
	missingPage := identityRequest(ctx, app, http.MethodGet, "/library/folders/"+uuid.NewString()+"/materials", other.Access, "")
	foreignPage := identityRequest(ctx, app, http.MethodGet, "/library/folders/"+source.ID.String()+"/materials", other.Access, "")
	if missingPage.Code != 404 || foreignPage.Code != 404 || missingPage.Body.String() != foreignPage.Body.String() {
		t.Fatalf("library page disclosed a foreign folder: missing=%d foreign=%d", missingPage.Code, foreignPage.Code)
	}
	if _, err := conn.Exec(ctx, "UPDATE materials SET values='[]'::jsonb WHERE id=$1", card.ID); err != nil {
		t.Fatal(err)
	}
	path := "/folders/" + target.ID.String() + "/materials/"
	for _, req := range []struct{ method, body string }{
		{http.MethodGet, ""}, {http.MethodPatch, `{"values":{"foreign":"edit"}}`}, {http.MethodDelete, ""},
	} {
		t.Run(req.method, func(t *testing.T) {
			missing := identityRequest(ctx, app, req.method, path+uuid.NewString(), other.Access, req.body)
			foreign := identityRequest(ctx, app, req.method, path+card.ID.String(), other.Access, req.body)
			if missing.Code != 404 || foreign.Code != missing.Code || foreign.Body.String() != missing.Body.String() {
				t.Fatalf("missing status=%d and foreign status=%d produced different responses", missing.Code, foreign.Code)
			}
		})
	}
}

func TestPrivateImportAndBulkReceiptsRequireCurrentFolders(t *testing.T) {
	ctx, _, app, _ := identityFixture(t)
	var owner identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &owner)
	var source, target struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Receipt source","template_key":"english_words"}`, 201, &source)
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Receipt target","template_key":"english_words"}`, 201, &target)
	sourcePath := "/folders/" + source.ID.String()
	var imported struct {
		Items []struct {
			MaterialID uuid.UUID `json:"material_id"`
		}
	}
	importBody := fmt.Sprintf(`{"command_id":%q,"items":[{"client_id":"fixture","values":{"foreign":"proof","native":"пример"}}]}`, uuid.New())
	identityPOST(t, ctx, app, sourcePath+"/materials/import", owner.Access, importBody, 200, &imported)
	if len(imported.Items) != 1 || imported.Items[0].MaterialID == uuid.Nil {
		t.Fatal("import did not create its fixture")
	}
	bulkBody := fmt.Sprintf(`{"command_id":%q,"action":"copy","material_ids":[%q],"target_folder_id":%q}`, uuid.New(), imported.Items[0].MaterialID, target.ID)
	bulkPath := sourcePath + "/materials/bulk"
	importPath := sourcePath + "/materials/import"
	identityPOST(t, ctx, app, bulkPath, owner.Access, bulkBody, 200, nil)
	identityPOST(t, ctx, app, bulkPath, owner.Access, bulkBody, 200, nil)
	identityPOST(t, ctx, app, importPath, owner.Access, importBody, 200, nil)
	if response := identityRequest(ctx, app, http.MethodDelete, "/folders/"+target.ID.String(), owner.Access, ""); response.Code != 204 {
		t.Fatalf("delete target returned %d", response.Code)
	}
	if response := identityRequest(ctx, app, http.MethodPost, bulkPath, owner.Access, bulkBody); response.Code != 404 {
		t.Errorf("bulk replay after deleting the target returned %d, want 404", response.Code)
	}
	if response := identityRequest(ctx, app, http.MethodDelete, sourcePath, owner.Access, ""); response.Code != 204 {
		t.Fatalf("delete source returned %d", response.Code)
	}
	if response := identityRequest(ctx, app, http.MethodPost, importPath, owner.Access, importBody); response.Code != 404 {
		t.Errorf("import replay after deleting the folder returned %d, want 404", response.Code)
	}
}

func TestPrivateImportAndBulkReceiptsOmitUnavailableCards(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var owner identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &owner)
	var source, target struct{ ID uuid.UUID }
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Receipt source","template_key":"english_words"}`, 201, &source)
	identityPOST(t, ctx, app, "/folders", owner.Access, `{"title":"Receipt target","template_key":"english_words"}`, 201, &target)
	sourcePath := "/folders/" + source.ID.String() + "/materials"
	targetPath := "/folders/" + target.ID.String() + "/materials"
	type importResult struct {
		Created, Skipped int
		Items            []struct {
			MaterialID    uuid.UUID `json:"material_id"`
			DuplicateOf   string    `json:"duplicate_of"`
			DuplicateKind string    `json:"duplicate_kind"`
		}
	}
	type bulkResult struct {
		Affected    int
		MaterialIDs []uuid.UUID `json:"material_ids"`
	}
	importCommand := `{"command_id":%q,"duplicate_policy":"skip","items":[{"client_id":"fixture","values":{"foreign":"proof","native":"пример"}}]}`
	importBody := fmt.Sprintf(importCommand, uuid.New())
	duplicateBody := fmt.Sprintf(importCommand, uuid.New())
	var imported, duplicate importResult
	identityPOST(t, ctx, app, sourcePath+"/import", owner.Access, importBody, 200, &imported)
	identityPOST(t, ctx, app, sourcePath+"/import", owner.Access, duplicateBody, 200, &duplicate)
	if imported.Created != 1 || len(imported.Items) != 1 || duplicate.Skipped != 1 || len(duplicate.Items) != 1 || duplicate.Items[0].DuplicateOf != imported.Items[0].MaterialID.String() {
		t.Fatal("import fixture did not establish the duplicate")
	}
	card := imported.Items[0].MaterialID
	copyBody := fmt.Sprintf(`{"command_id":%q,"action":"copy","material_ids":[%q],"target_folder_id":%q}`, uuid.New(), card, target.ID)
	deleteBody := fmt.Sprintf(`{"command_id":%q,"action":"delete","material_ids":[%q]}`, uuid.New(), card)
	var copied, deleted bulkResult
	identityPOST(t, ctx, app, sourcePath+"/bulk", owner.Access, copyBody, 200, &copied)
	if copied.Affected != 1 || len(copied.MaterialIDs) != 1 {
		t.Fatal("copy did not create its fixture")
	}
	identityPOST(t, ctx, app, sourcePath+"/bulk", owner.Access, deleteBody, 200, &deleted)
	var retry bulkResult
	identityPOST(t, ctx, app, sourcePath+"/bulk", owner.Access, copyBody, 200, &retry)
	if retry.Affected != 1 || len(retry.MaterialIDs) != 1 || retry.MaterialIDs[0] != copied.MaterialIDs[0] {
		t.Fatal("deleting the original changed an accessible independent copy")
	}
	if response := identityRequest(ctx, app, http.MethodDelete, targetPath+"/"+copied.MaterialIDs[0].String(), owner.Access, ""); response.Code != 204 {
		t.Fatalf("delete copy returned %d", response.Code)
	}
	for _, command := range []string{copyBody, deleteBody} {
		var result bulkResult
		identityPOST(t, ctx, app, sourcePath+"/bulk", owner.Access, command, 200, &result)
		if result.Affected != 1 || len(result.MaterialIDs) != 0 {
			t.Errorf("bulk replay disclosed unavailable cards or lost the outcome: %+v", result)
		}
	}
	var replay, replayDuplicate importResult
	identityPOST(t, ctx, app, sourcePath+"/import", owner.Access, importBody, 200, &replay)
	identityPOST(t, ctx, app, sourcePath+"/import", owner.Access, duplicateBody, 200, &replayDuplicate)
	if replay.Created != 1 || len(replay.Items) != 1 || replay.Items[0].MaterialID != uuid.Nil ||
		replayDuplicate.Skipped != 1 || len(replayDuplicate.Items) != 1 || replayDuplicate.Items[0].DuplicateOf != "" || replayDuplicate.Items[0].DuplicateKind != "" {
		t.Errorf("import replay disclosed a deleted card or lost the outcome: %+v %+v", replay, replayDuplicate)
	}
	var cards int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM materials WHERE folder_id IN ($1,$2)", source.ID, target.ID).Scan(&cards); err != nil || cards != 2 {
		t.Fatalf("replay created extra material rows: %d (%v)", cards, err)
	}
}

func TestBrowserRefreshRechecksAccountAfterWaiting(t *testing.T) {
	ctx, conn, app, _ := identityFixture(t)
	var account identityTestCredentials
	identityPOST(t, ctx, app, "/auth/register", "", raceTestAccount, 201, &account)
	var originalHash string
	var lastUsed time.Time
	if err := conn.QueryRow(ctx, "SELECT refresh_token_hash, last_used_at FROM auth_sessions WHERE user_id=$1",
		account.User.ID).Scan(&originalHash, &lastUsed); err != nil {
		t.Fatal(err)
	}

	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", account.User.ID); err != nil {
		t.Fatal(err)
	}

	refresh := make(chan int, 1)
	go func() {
		refresh <- browserRefreshRequest(ctx, app, account.Refresh).Code
	}()
	awaitIdentityBlocked(t, ctx, conn, int32(conn.PgConn().PID()), refresh, "browser refresh behind account guard")
	if _, err := tx.Exec(ctx, "UPDATE users SET status='blocked' WHERE id=$1", account.User.ID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	awaitIdentityStatus(t, ctx, refresh, 401, "browser refresh")
	var unchanged bool
	if err := conn.QueryRow(ctx, "SELECT refresh_token_hash=$2 AND last_used_at=$3 FROM auth_sessions WHERE user_id=$1",
		account.User.ID, originalHash, lastUsed).Scan(&unchanged); err != nil {
		t.Fatal(err)
	}
	if !unchanged {
		t.Fatal("refresh changed the session after the account was blocked")
	}
	if _, err := conn.Exec(ctx, "UPDATE users SET status='active' WHERE id=$1", account.User.ID); err != nil {
		t.Fatal(err)
	}
	response := browserRefreshRequest(ctx, app, account.Refresh)
	if response.Code != http.StatusOK {
		t.Fatalf("refresh with active account returned %d", response.Code)
	}
	if status := browserRefreshRequest(ctx, app, account.Refresh).Code; status != http.StatusUnauthorized {
		t.Fatalf("refresh with the rotated credential returned %d", status)
	}
}

func browserRefreshRequest(ctx context.Context, app *App, credential string) *httptest.ResponseRecorder {
	req := appRequest(http.MethodPost, "http://localhost/api/v1/auth/browser/refresh", strings.NewReader("{}")).WithContext(ctx)
	req.Header.Set("Origin", "http://localhost")
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: "kp_refresh", Value: credential})
	response := httptest.NewRecorder()
	app.server.Handler.ServeHTTP(response, req)
	return response
}

func identityPOST(t *testing.T, ctx context.Context, app *App, path, access, body string, want int, value any) {
	t.Helper()
	response := identityRequest(ctx, app, http.MethodPost, path, access, body)
	if response.Code != want {
		t.Fatalf("POST %s returned %d, want %d", path, response.Code, want)
	}
	if value != nil {
		if err := json.Unmarshal(response.Body.Bytes(), value); err != nil {
			t.Fatal(err)
		}
	}
}

func asyncIdentityPOST(ctx context.Context, app *App, path, access, body string) <-chan int {
	done := make(chan int, 1)
	go func() { done <- identityRequest(ctx, app, http.MethodPost, path, access, body).Code }()
	return done
}

func awaitIdentityStatus(t *testing.T, ctx context.Context, done <-chan int, want int, operation string) {
	t.Helper()
	select {
	case status := <-done:
		if status != want {
			t.Fatalf("%s returned %d, want %d", operation, status, want)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
}

func holdIdentityWrite(t *testing.T, ctx context.Context, conn *pgx.Conn, trigger string) (int32, func()) {
	t.Helper()
	// Each case uses its schema and controller PID to keep the barrier local.
	controller := int32(conn.PgConn().PID())
	const barrier = 135
	if _, err := conn.Exec(ctx, fmt.Sprintf(`CREATE FUNCTION hold_identity_write() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN PERFORM pg_advisory_xact_lock(%d, %d); RETURN NEW; END $$;
		CREATE TRIGGER hold_identity_write %s FOR EACH ROW EXECUTE FUNCTION hold_identity_write()`, controller, barrier, trigger)); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1,$2)`, controller, barrier); err != nil {
		t.Fatal(err)
	}
	released := false
	return controller, func() {
		if released {
			return
		}
		released = true
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := conn.Exec(cleanup, `SELECT pg_advisory_unlock($1,$2)`, controller, barrier); err != nil {
			t.Error(err)
		}
	}
}

func awaitIdentityBlocked(t *testing.T, ctx context.Context, conn *pgx.Conn, blocker int32, done <-chan int, step string) int32 {
	t.Helper()
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	ticks := time.NewTicker(15 * time.Millisecond)
	defer ticks.Stop()
	for {
		var pid int32
		err := conn.QueryRow(ctx, `SELECT COALESCE(min(pid),0) FROM pg_stat_activity
			WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))`, blocker).Scan(&pid)
		if err != nil {
			t.Fatalf("%s: %v", step, err)
		}
		if pid != 0 {
			return pid
		}
		select {
		case status := <-done:
			t.Fatalf("%s finished with %d before PostgreSQL reported the required wait", step, status)
		case <-ctx.Done():
			t.Fatalf("%s: %v", step, ctx.Err())
		case <-ticks.C:
		}
	}
}
