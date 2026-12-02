package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	authpg "github.com/Kyrapatka/knowledge-platform/internal/auth/repository/postgres"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/service"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"gorm.io/gorm"
)

func newManagedAuthorityTestDB(t *testing.T) (context.Context, *pgx.Conn, *gorm.DB) {
	t.Helper()
	return managedAuthorityThrough(t, "../../migrations")
}

func managedAuthorityThrough(t *testing.T, directory string) (context.Context, *pgx.Conn, *gorm.DB) {
	t.Helper()
	ctx, conn, db := newEnforcedResourceTestDB(t)
	if err := migrate(ctx, conn, directory, "up"); err != nil {
		t.Fatal(err)
	}
	if err := authpg.BindSessionSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	return ctx, conn, db
}

func managedSessionFixture(t *testing.T) (context.Context, *pgx.Conn, *authpg.SessionRepository, uuid.UUID) {
	t.Helper()
	ctx, conn, db := newManagedAuthorityTestDB(t)
	user, err := authpg.NewUserRepository(db).Create(ctx, repository.CreateUserParams{
		ID: uuid.New(), Nickname: "managed-test", NicknameNormalized: "managed-test", PasswordHash: "fixture",
	})
	if err != nil {
		t.Fatal(err)
	}
	return ctx, conn, authpg.NewSessionRepository(db), user.ID
}

func managedInput(owner uuid.UUID, label string) repository.CreateManagedSessionParams {
	return repository.CreateManagedSessionParams{
		ID: uuid.New(), UserID: owner, CredentialEpoch: 1, Digest: sha256.Sum256([]byte(label)),
	}
}

func TestManagedSessionRotationUsesOneGenerationAndRevokesExactReuse(t *testing.T) {
	ctx, conn, store, owner := managedSessionFixture(t)
	first, independent := managedInput(owner, "first"), managedInput(owner, "independent")
	session, err := store.CreateManaged(ctx, first)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.CreateManaged(ctx, independent); err != nil {
		t.Fatal(err)
	}
	if session.ID != first.ID || session.UserID != owner || session.CredentialEpoch != 1 ||
		session.AbsoluteExpiresAt.Sub(session.IdleExpiresAt) != 156*time.Hour {
		t.Fatal("unexpected initial session identity or deadlines")
	}
	// A conflicting digest cannot consume the current token or extend the session.
	if _, err := store.RotateManaged(ctx, first.Digest, independent.Digest); !errors.Is(err, auth.ErrIdentityUnavailable) {
		t.Fatalf("digest collision returned %v", err)
	}
	var unchanged bool
	if err := conn.QueryRow(ctx, `SELECT count(*)=1 AND bool_and(g.spent_at IS NULL AND s.expires_at=$2)
		FROM auth_refresh_generations g JOIN auth_sessions s ON s.id=g.session_id WHERE s.id=$1`,
		first.ID, session.IdleExpiresAt).Scan(&unchanged); err != nil || !unchanged {
		t.Fatalf("failed rotation left partially committed state (%v)", err)
	}

	next := [][32]byte{sha256.Sum256([]byte("next one")), sha256.Sum256([]byte("next two"))}
	type outcome struct {
		index int
		value repository.ManagedSession
		err   error
	}
	start, results := make(chan struct{}), make(chan outcome, 2)
	for index, digest := range next {
		go func() {
			<-start
			value, err := store.RotateManaged(ctx, first.Digest, digest)
			results <- outcome{index, value, err}
		}()
	}
	close(start)
	winner, conflicts := -1, 0
	for i := 0; i < len(next); i++ {
		select {
		case result := <-results:
			switch {
			case result.err == nil:
				if winner >= 0 || result.value.ID != session.ID ||
					!result.value.AbsoluteExpiresAt.Equal(session.AbsoluteExpiresAt) ||
					result.value.IdleExpiresAt.Before(session.IdleExpiresAt) {
					t.Fatal("rotation changed session identity, absolute expiry or winner count")
				}
				winner = result.index
			case errors.Is(result.err, auth.ErrRefreshConflict):
				conflicts++
			default:
				t.Fatalf("parallel rotation returned %v", result.err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	if winner < 0 || conflicts != 1 {
		t.Fatal("expected one new generation and one grace conflict")
	}
	current, err := store.LookupManagedRefresh(ctx, next[winner])
	if err != nil || current.ID != session.ID || current.Spent {
		t.Fatalf("current generation lookup failed (%v)", err)
	}
	spent, err := store.LookupManagedRefresh(ctx, first.Digest)
	if err != nil || spent.ID != session.ID || !spent.Spent || !spent.IdleExpiresAt.Equal(current.IdleExpiresAt) {
		t.Fatalf("spent generation lookup changed the session or its deadline (%v)", err)
	}
	var generations, live int
	if err := conn.QueryRow(ctx, `SELECT count(*),count(*) FILTER (WHERE spent_at IS NULL)
		FROM auth_refresh_generations WHERE session_id=$1`, session.ID).Scan(&generations, &live); err != nil || generations != 2 || live != 1 {
		t.Fatalf("expected two generations and one current digest (%v)", err)
	}
	if _, err := conn.Exec(ctx, `UPDATE auth_refresh_generations
		SET issued_at=clock_timestamp()-interval '12 seconds', spent_at=clock_timestamp()-interval '11 seconds'
		WHERE session_id=$1 AND generation=1`, session.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.RotateManaged(ctx, first.Digest, sha256.Sum256([]byte("late"))); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("late reuse returned %v", err)
	}
	if _, err := store.RotateManaged(ctx, next[winner], sha256.Sum256([]byte("after revoke"))); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("current generation after reuse returned %v", err)
	}
	if _, err := store.LookupManagedRefresh(ctx, next[winner]); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("refresh lookup after reuse returned %v", err)
	}
	if _, err := store.RotateManaged(ctx, next[1-winner], sha256.Sum256([]byte("unissued"))); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("unissued generation returned %v", err)
	}
	if _, err := store.RotateManaged(ctx, independent.Digest, sha256.Sum256([]byte("independent next"))); err != nil {
		t.Fatalf("reuse affected the independent session: %v", err)
	}
}

func TestManagedSessionAdmissionCapsAtTenUnderContention(t *testing.T) {
	ctx, conn, store, owner := managedSessionFixture(t)
	first := managedInput(owner, "first")
	if _, err := store.CreateManaged(ctx, first); err != nil {
		t.Fatal(err)
	}
	for i := 2; i <= 9; i++ {
		if _, err := store.CreateManaged(ctx, managedInput(owner, fmt.Sprint(i))); err != nil {
			t.Fatal(err)
		}
	}
	start, results := make(chan struct{}), make(chan error, 2)
	for _, label := range []string{"tenth A", "tenth B"} {
		go func() {
			<-start
			_, err := store.CreateManaged(ctx, managedInput(owner, label))
			results <- err
		}()
	}
	close(start)
	admitted, limited := 0, 0
	for range 2 {
		select {
		case err := <-results:
			switch {
			case err == nil:
				admitted++
			case errors.Is(err, auth.ErrSessionLimit):
				limited++
			default:
				t.Fatalf("parallel admission returned %v", err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
	}
	if admitted != 1 || limited != 1 {
		t.Fatal("one concurrent admission should use the last slot")
	}
	var all, live int
	if err := conn.QueryRow(ctx, `SELECT count(*),count(*) FILTER (WHERE revoked_at IS NULL)
		FROM auth_sessions WHERE user_id=$1`, owner).Scan(&all, &live); err != nil || all != 10 || live != 10 {
		t.Fatalf("expected ten sessions with no auto eviction, got %d/%d (%v)", live, all, err)
	}
	skewedHostTime := time.Date(2070, 1, 1, 0, 0, 0, 0, time.UTC)
	if err := store.Revoke(ctx, first.ID, skewedHostTime); err != nil {
		t.Fatal(err)
	}
	var atDatabaseTime bool
	if err := conn.QueryRow(ctx, "SELECT revoked_at<=clock_timestamp() FROM auth_sessions WHERE id=$1", first.ID).
		Scan(&atDatabaseTime); err != nil || !atDatabaseTime {
		t.Fatalf("managed revoke used the caller's wall clock (%v)", err)
	}
	if _, err := store.CreateManaged(ctx, managedInput(owner, "replacement")); err != nil {
		t.Fatalf("explicit revocation did not free admission: %v", err)
	}
}

func TestManagedSessionAbsoluteExpiryEpochAndGenerationCap(t *testing.T) {
	ctx, conn, store, owner := managedSessionFixture(t)
	expiring := managedInput(owner, "expiring")
	if _, err := store.CreateManaged(ctx, expiring); err != nil {
		t.Fatal(err)
	}
	var absolute time.Time
	if err := conn.QueryRow(ctx, `WITH fixture AS (SELECT clock_timestamp() AS at)
		UPDATE auth_sessions SET created_at=fixture.at-interval '167 hours',
			absolute_expires_at=fixture.at+interval '1 hour', last_used_at=fixture.at-interval '1 hour',
			expires_at=fixture.at+interval '10 minutes'
		FROM fixture WHERE id=$1 RETURNING absolute_expires_at`, expiring.ID).Scan(&absolute); err != nil {
		t.Fatal(err)
	}
	next := sha256.Sum256([]byte("toward absolute expiry"))
	rotated, err := store.RotateManaged(ctx, expiring.Digest, next)
	if err != nil || !rotated.AbsoluteExpiresAt.Equal(absolute) || !rotated.IdleExpiresAt.Equal(absolute) {
		t.Fatalf("rotation extended idle beyond absolute expiry (%v)", err)
	}
	current := func(id uuid.UUID, want bool) {
		t.Helper()
		active, err := store.HasActiveAccess(ctx, owner, id)
		if err != nil || active != want {
			t.Fatalf("access=%t, want %t (%v)", active, want, err)
		}
	}
	current(expiring.ID, true)
	if _, err := conn.Exec(ctx, "UPDATE users SET credential_epoch=2 WHERE id=$1", owner); err != nil {
		t.Fatal(err)
	}
	current(expiring.ID, false)
	if _, err := store.RotateManaged(ctx, next, sha256.Sum256([]byte("obsolete epoch"))); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("stale epoch was accepted on refresh: %v", err)
	}
	if _, err := store.CreateManaged(ctx, managedInput(owner, "old account proof")); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("stale epoch was accepted on credential issuance: %v", err)
	}

	capped := managedInput(owner, "capped")
	capped.CredentialEpoch = 2
	if _, err := store.CreateManaged(ctx, capped); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, "UPDATE auth_refresh_generations SET spent_at=issued_at WHERE session_id=$1", capped.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `INSERT INTO auth_refresh_generations(session_id,generation,digest,issued_at,spent_at)
		SELECT s.id,n,sha256(convert_to('generation '||n,'UTF8')),s.created_at,
			CASE WHEN n=1000 THEN NULL ELSE s.created_at END
		FROM auth_sessions s CROSS JOIN generate_series(2,1000) n WHERE s.id=$1`, capped.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.RotateManaged(ctx, sha256.Sum256([]byte("generation 1000")), sha256.Sum256([]byte("generation 1001"))); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("generation cap returned %v", err)
	}
	current(capped.ID, false)
	var count int
	if err := conn.QueryRow(ctx, "SELECT count(*) FROM auth_refresh_generations WHERE session_id=$1", capped.ID).Scan(&count); err != nil || count != 1000 {
		t.Fatalf("generation cap changed the stored ledger: %d (%v)", count, err)
	}
}

func TestManagedAuthServiceIssuesAndRotatesKeyedCredentials(t *testing.T) {
	ctx, conn, db := newManagedAuthorityTestDB(t)
	users, sessions := authpg.NewUserRepository(db), authpg.NewSessionRepository(db)
	signer, err := token.NewJWTManager("synthetic-jwt-secret-with-32-bytes", "auth-service-test", 15*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	key := sha256.Sum256([]byte("synthetic independent refresh key"))
	codec, err := token.NewRefreshCodec(key[:])
	if err != nil {
		t.Fatal(err)
	}
	hasher := password.NewArgon2id()
	legacy := service.New(users, sessions, hasher, signer, time.Hour)
	managed := service.New(users, sessions, hasher, signer, time.Hour)
	if err := managed.ConfigureManagedSessions(codec); err != nil {
		t.Fatal(err)
	}
	const nickname, passphrase = "managed-user", "fixture synthetic passphrase"
	account, err := managed.Register(ctx, service.RegisterInput{Nickname: nickname, Password: passphrase})
	if err != nil {
		t.Fatal(err)
	}
	old, err := legacy.Login(ctx, service.LoginInput{Nickname: nickname, Password: passphrase})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := managed.RefreshBrowser(ctx, service.RefreshInput{RefreshToken: old.RefreshToken}); !errors.Is(err, auth.ErrSessionInactive) {
		t.Fatalf("managed refresh accepted a legacy credential: %v", err)
	}
	second, err := managed.Login(ctx, service.LoginInput{Nickname: nickname, Password: passphrase})
	if err != nil || second.User.ID != account.User.ID || second.User.CredentialEpoch != 1 {
		t.Fatalf("managed login did not use current account credentials (%v)", err)
	}
	claims := func(access string) token.AccessTokenClaims {
		t.Helper()
		parsed, err := signer.ParseAccessToken(ctx, access)
		if err != nil || parsed.UserID != account.User.ID || parsed.SessionID == uuid.Nil {
			t.Fatalf("expected access JWT bound to the registered user and session (%v)", err)
		}
		return parsed
	}
	initial := claims(account.AccessToken)
	other := claims(second.AccessToken)
	if other.SessionID == initial.SessionID {
		t.Fatal("independent login reused a session")
	}
	digest, err := codec.Digest(account.RefreshToken)
	if err != nil {
		t.Fatal(err)
	}
	var keyedOnly bool
	if err := conn.QueryRow(ctx, `SELECT s.refresh_token_hash IS NULL AND g.digest=$2
		FROM auth_sessions s JOIN auth_refresh_generations g ON g.session_id=s.id
		WHERE s.id=$1 AND g.generation=1`, initial.SessionID, digest[:]).Scan(&keyedOnly); err != nil || !keyedOnly {
		t.Fatalf("managed registration did not store the exact HMAC digest (%v)", err)
	}
	if _, err := managed.Refresh(ctx, service.RefreshInput{RefreshToken: account.RefreshToken}); !errors.Is(err, service.ErrInvalidRefreshToken) {
		t.Fatalf("legacy JSON refresh used the managed credential: %v", err)
	}
	updated, err := managed.RefreshBrowser(ctx, service.RefreshInput{RefreshToken: account.RefreshToken})
	if err != nil || updated.RefreshToken == account.RefreshToken || claims(updated.AccessToken) != initial {
		t.Fatalf("managed refresh did not rotate credentials for the same session (%v)", err)
	}
	if result, err := managed.RefreshBrowser(ctx, service.RefreshInput{RefreshToken: account.RefreshToken}); !errors.Is(err, auth.ErrRefreshConflict) || result.AccessToken != "" || result.RefreshToken != "" {
		t.Fatalf("grace conflict issued credentials or returned the wrong result: %v", err)
	}
	if err := managed.Logout(ctx, service.LogoutInput{RefreshToken: updated.RefreshToken}); err != nil {
		t.Fatal(err)
	}
	for _, check := range []struct {
		claims token.AccessTokenClaims
		active bool
	}{{initial, false}, {other, true}} {
		active, err := sessions.HasActiveAccess(ctx, check.claims.UserID, check.claims.SessionID)
		if err != nil || active != check.active {
			t.Fatalf("logout access=%t, want %t (%v)", active, check.active, err)
		}
	}
}
