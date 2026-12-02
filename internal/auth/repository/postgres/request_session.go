package postgres

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func lockAccount(tx *gorm.DB, userID uuid.UUID) error {
	var account struct{ ID uuid.UUID }
	return tx.Table("users").Select("id").Where("id = ?", userID).
		Clauses(clause.Locking{Strength: "UPDATE"}).Take(&account).Error
}

// LockRequestAccount acquires the account and session in rank order before a
// domain mutation. Trusted internal callers without an HTTP session retain the
// same account serialization as request callers.
func LockRequestAccount(tx *gorm.DB, userID uuid.UUID) error {
	principal, present := auth.RequestSessionFrom(tx.Statement.Context)
	if !present {
		return lockAccount(tx, userID)
	}
	if principal.UserID != userID || principal.SessionID == uuid.Nil {
		return auth.ErrSessionInactive
	}
	ctx, cancel := context.WithTimeout(tx.Statement.Context, 4*time.Second)
	defer cancel()
	tx = tx.WithContext(ctx)
	if err := lockAccount(tx, userID); err != nil {
		return sessionLockError(err)
	}
	var session struct{ ID uuid.UUID }
	err := tx.Model(&AuthSessionModel{}).Select("id").Where("id = ? AND user_id = ?", principal.SessionID, userID).
		Clauses(clause.Locking{Strength: "SHARE"}).Take(&session).Error
	if err != nil {
		return sessionLockError(err)
	}
	// Check the database clock after both waits, including expiration during a wait.
	return verifyActiveSession(tx, principal)
}

// LockRequestAccountIfPresent adds the session fence ahead of an existing
// owner-lock sequence. Internal callers retain that sequence.
func LockRequestAccountIfPresent(tx *gorm.DB, userID uuid.UUID) error {
	if _, present := auth.RequestSessionFrom(tx.Statement.Context); !present {
		return nil
	}
	return LockRequestAccount(tx, userID)
}

// TransactRequest fences repository operations that previously issued a single
// update. The caller's trusted service still supplies the authorized resource.
func TransactRequest(ctx context.Context, db *gorm.DB, mode resourceregistry.TransactionMode, write func(*gorm.DB) error) error {
	principal, present := auth.RequestSessionFrom(ctx)
	if !present {
		return write(db.WithContext(ctx))
	}
	return resourceregistry.Transact(ctx, db, mode, func(tx *gorm.DB) error {
		if err := LockRequestAccount(tx, principal.UserID); err != nil {
			return err
		}
		return write(tx)
	})
}

// ReadRequest binds the current session and protected projections to one primary snapshot.
func ReadRequest(ctx context.Context, db *gorm.DB, userID uuid.UUID, read func(*gorm.DB) error) error {
	protected := func(tx *gorm.DB) error {
		if principal, present := auth.RequestSessionFrom(ctx); present {
			if principal.UserID != userID || principal.SessionID == uuid.Nil {
				return auth.ErrSessionInactive
			}
			if err := verifyActiveSession(tx, principal); err != nil {
				return err
			}
		}
		return read(tx)
	}
	scoped := db.WithContext(ctx)
	if _, nested := scoped.Statement.ConnPool.(gorm.TxCommitter); nested {
		// A caller that owns a snapshot or write guards shares its transaction.
		return protected(scoped)
	}
	return scoped.Transaction(protected, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
}

func sessionLockError(err error) error {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return auth.ErrSessionInactive
	}
	return errors.Join(auth.ErrIdentityUnavailable, err)
}

func verifyActiveSession(tx *gorm.DB, principal auth.RequestSession) error {
	active, err := hasActiveAccess(tx, principal.UserID, principal.SessionID, principal.CredentialEpoch)
	if err != nil {
		return errors.Join(auth.ErrIdentityUnavailable, err)
	}
	if !active {
		return auth.ErrSessionInactive
	}
	return nil
}
