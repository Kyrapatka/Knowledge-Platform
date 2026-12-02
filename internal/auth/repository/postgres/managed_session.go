package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	managedIdleTTL        = 12 * time.Hour
	managedAbsoluteTTL    = 7 * 24 * time.Hour
	managedRefreshGrace   = 10 * time.Second
	maxManagedSessions    = 10
	maxRefreshGenerations = 1000
)

const managedSessionColumns = "s.id,s.user_id,s.credential_epoch,s.expires_at AS idle_expires_at,s.absolute_expires_at"

func activeManagedSessions(db *gorm.DB) *gorm.DB {
	return db.Table("auth_sessions s").Joins("JOIN users u ON u.id=s.user_id").
		Where("s.revoked_at IS NULL AND u.status='active' AND s.credential_epoch=u.credential_epoch")
}

// LookupManagedRefresh reads the exact session without extending its deadline.
// Spent identifies credentials that can reach reuse handling, not CSRF bootstrap.
func (r *SessionRepository) LookupManagedRefresh(ctx context.Context, digest [32]byte) (repository.ManagedRefreshSession, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var session repository.ManagedRefreshSession
	err := database.ReadOnConnection(ctx, r.db, func(db *gorm.DB) error {
		var err error
		session, err = lookupManagedRefresh(db, digest)
		return err
	})
	return session, err
}

func lookupManagedRefresh(db *gorm.DB, digest [32]byte) (repository.ManagedRefreshSession, error) {
	var state struct {
		repository.ManagedRefreshSession
		DecisionAt time.Time
	}
	result := activeManagedSessions(db).
		Joins("JOIN auth_refresh_generations g ON g.session_id=s.id").Where("g.digest=?", digest[:]).
		Select(managedSessionColumns + ",g.spent_at IS NOT NULL AS spent,clock_timestamp() AS decision_at").Scan(&state)
	if result.Error != nil {
		return repository.ManagedRefreshSession{}, errors.Join(auth.ErrIdentityUnavailable, result.Error)
	}
	if result.RowsAffected != 1 || !state.IdleExpiresAt.After(state.DecisionAt) || !state.AbsoluteExpiresAt.After(state.DecisionAt) {
		return repository.ManagedRefreshSession{}, auth.ErrSessionInactive
	}
	return state.ManagedRefreshSession, nil
}

func (r *SessionRepository) CreateManaged(ctx context.Context, input repository.CreateManagedSessionParams) (repository.ManagedSession, error) {
	if input.ID == uuid.Nil || input.UserID == uuid.Nil || input.CredentialEpoch <= 0 {
		return repository.ManagedSession{}, auth.ErrSessionInactive
	}
	var session repository.ManagedSession
	var denial error
	err := r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		denial = nil
		if err := lockAccount(tx, input.UserID); err != nil {
			return sessionLockError(err)
		}
		var account struct {
			Active          bool
			CredentialEpoch int64
			DecisionAt      time.Time
		}
		if err := tx.Raw(`SELECT status='active' AS active, credential_epoch, clock_timestamp() AS decision_at
			FROM users WHERE id=?`, input.UserID).Scan(&account).Error; err != nil {
			return err
		}
		if !account.Active || account.CredentialEpoch != input.CredentialEpoch {
			return auth.ErrSessionInactive
		}
		var active int64
		err := tx.Table("auth_sessions").Where("user_id=? AND credential_epoch=? AND revoked_at IS NULL AND expires_at>?",
			input.UserID, input.CredentialEpoch, account.DecisionAt).Count(&active).Error
		if err != nil {
			return err
		}
		if active >= maxManagedSessions {
			denial = auth.ErrSessionLimit
			return nil
		}
		session = repository.ManagedSession{
			ID: input.ID, UserID: input.UserID, CredentialEpoch: account.CredentialEpoch,
			IdleExpiresAt: account.DecisionAt.Add(managedIdleTTL), AbsoluteExpiresAt: account.DecisionAt.Add(managedAbsoluteTTL),
		}
		err = tx.Exec(`INSERT INTO auth_sessions
			(id,user_id,credential_epoch,user_agent,ip_address,created_at,last_used_at,expires_at,absolute_expires_at)
			VALUES (?,?,?,?,?,?,?,?,?)`, session.ID, session.UserID, session.CredentialEpoch, optionalString(input.UserAgent),
			ipAddressToString(input.IPAddress), account.DecisionAt, account.DecisionAt, session.IdleExpiresAt, session.AbsoluteExpiresAt).Error
		if err != nil {
			return err
		}
		return insertRefreshGeneration(tx, session.ID, 1, input.Digest, account.DecisionAt)
	})
	if err != nil {
		return repository.ManagedSession{}, err
	}
	if denial != nil {
		return repository.ManagedSession{}, denial
	}
	return session, nil
}

// RotateManaged linearizes credential reuse and rotation with the account and
// session revocation paths. An invalid reuse decision may itself commit a revoke.
func (r *SessionRepository) RotateManaged(ctx context.Context, digest, nextDigest [32]byte) (repository.ManagedSession, error) {
	var session repository.ManagedSession
	var denial error
	err := r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		denial = auth.ErrSessionInactive
		candidate, err := lookupManagedRefresh(tx, digest)
		if errors.Is(err, auth.ErrSessionInactive) {
			return nil
		}
		if err != nil {
			return err
		}
		owner, err := lockSessionForWrite(tx, candidate.ID)
		if errors.Is(err, auth.ErrSessionNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		var generation struct {
			Generation int
			SpentAt    *time.Time
		}
		err = tx.Table("auth_refresh_generations").Select("generation,spent_at").
			Where("session_id=? AND digest=?", candidate.ID, digest[:]).
			Clauses(clause.Locking{Strength: "UPDATE"}).Take(&generation).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		var state struct {
			repository.ManagedSession
			DecisionAt time.Time
		}
		active := activeManagedSessions(tx).Where("s.id=? AND s.user_id=?", candidate.ID, owner).
			Select(managedSessionColumns + ",clock_timestamp() AS decision_at").Scan(&state)
		if active.Error != nil {
			return active.Error
		}
		if active.RowsAffected == 0 || !state.IdleExpiresAt.After(state.DecisionAt) || !state.AbsoluteExpiresAt.After(state.DecisionAt) {
			return nil
		}
		if generation.SpentAt != nil && state.DecisionAt.Sub(*generation.SpentAt) < managedRefreshGrace {
			denial = auth.ErrRefreshConflict
			return nil
		}
		if generation.SpentAt != nil || generation.Generation >= maxRefreshGenerations {
			return tx.Exec("UPDATE auth_sessions SET revoked_at=? WHERE id=?", state.DecisionAt, state.ID).Error
		}
		rotated, err := rotateRefreshGeneration(tx, state.ManagedSession, generation.Generation, nextDigest, state.DecisionAt)
		if err != nil {
			return err
		}
		session, denial = rotated, nil
		return nil
	})
	if err != nil {
		return repository.ManagedSession{}, err
	}
	if denial != nil {
		return repository.ManagedSession{}, denial
	}
	return session, nil
}

func insertRefreshGeneration(tx *gorm.DB, sessionID uuid.UUID, generation int, digest [32]byte, issued time.Time) error {
	return tx.Exec(`INSERT INTO auth_refresh_generations(session_id,generation,digest,issued_at)
		VALUES(?,?,?,?)`, sessionID, generation, digest[:], issued).Error
}

func rotateRefreshGeneration(tx *gorm.DB, current repository.ManagedSession, generation int, digest [32]byte, now time.Time) (repository.ManagedSession, error) {
	if err := tx.Exec("UPDATE auth_refresh_generations SET spent_at=? WHERE session_id=? AND generation=?", now, current.ID, generation).Error; err != nil {
		return repository.ManagedSession{}, err
	}
	if err := insertRefreshGeneration(tx, current.ID, generation+1, digest, now); err != nil {
		return repository.ManagedSession{}, err
	}
	current.IdleExpiresAt = now.Add(managedIdleTTL)
	if current.AbsoluteExpiresAt.Before(current.IdleExpiresAt) {
		current.IdleExpiresAt = current.AbsoluteExpiresAt
	}
	if err := tx.Exec("UPDATE auth_sessions SET expires_at=?,last_used_at=? WHERE id=?", current.IdleExpiresAt, now, current.ID).Error; err != nil {
		return repository.ManagedSession{}, err
	}
	return current, nil
}
