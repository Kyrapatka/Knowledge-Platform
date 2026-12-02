package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/token"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type PasswordRecoveryRepository struct{ sessions *SessionRepository }

func NewPasswordRecoveryRepository(sessions *SessionRepository) *PasswordRecoveryRepository {
	return &PasswordRecoveryRepository{sessions: sessions}
}

func VerifyPasswordChangeSchema(ctx context.Context, db *gorm.DB) error {
	if err := VerifyPasswordRecoverySchema(ctx, db); err != nil {
		return err
	}
	var ready bool
	if err := db.WithContext(ctx).Raw(`SELECT EXISTS (SELECT FROM pg_catalog.pg_constraint
		WHERE conrelid=pg_catalog.to_regclass('auth_password_events') AND convalidated
		  AND conname='auth_password_events_session_check')`).Scan(&ready).Error; err != nil {
		return err
	}
	if !ready {
		return errors.New("password change requires the expanded password change schema")
	}
	return nil
}

func VerifyPasswordRecoverySchema(ctx context.Context, db *gorm.DB) error {
	var ready bool
	if err := db.WithContext(ctx).Raw(`SELECT
		pg_catalog.to_regclass('user_roles') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_elevations') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_challenges') IS NOT NULL
		AND pg_catalog.to_regclass('auth_recovery_codes') IS NOT NULL
		AND EXISTS(SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=pg_catalog.to_regclass('auth_password_events')
			AND tgname='identity_password_history_guard' AND tgenabled IN ('O','A'))`).Scan(&ready).Error; err != nil {
		return err
	}
	if !ready || !ManagedSessionSchemaEnabled(db) || !passwordInputSchemaEnabled(db) {
		return errors.New("password recovery requires the expanded password recovery schema")
	}
	return nil
}

const ordinaryRecoveryAccount = `u.status='active' AND NOT EXISTS (
	SELECT FROM user_roles r WHERE r.user_id=u.id AND r.role IN ('god','admin','moderator','trusted_author')
)`

func (r *PasswordRecoveryRepository) ReplaceRecoveryCodes(ctx context.Context, verified model.User, digests [][32]byte) error {
	principal, ok := auth.RequestSessionFrom(ctx)
	if !ok || principal.UserID != verified.ID || principal.CredentialEpoch <= 0 ||
		principal.CredentialEpoch != verified.CredentialEpoch {
		return auth.ErrSessionInactive
	}
	if len(digests) != token.RecoveryCodeCount {
		return errors.New("invalid recovery code count")
	}
	return recoveryWriteResult(r.sessions.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		if err := LockRequestAccount(tx, verified.ID); err != nil {
			return err
		}
		var current bool
		if err := tx.Raw(`SELECT EXISTS (SELECT FROM users u WHERE u.id=? AND u.credential_epoch=?
			AND u.password_hash=? AND u.password_nfc=? AND `+ordinaryRecoveryAccount+`)`,
			verified.ID, verified.CredentialEpoch, verified.PasswordHash, verified.PasswordNFC).Scan(&current).Error; err != nil {
			return err
		}
		if !current {
			return repository.ErrRecoveryUnavailable
		}
		now, err := identityDecisionTime(tx)
		if err != nil {
			return err
		}
		if err := tx.Exec("DELETE FROM auth_recovery_codes WHERE user_id=?", verified.ID).Error; err != nil {
			return err
		}
		type code struct {
			UserID   uuid.UUID
			Slot     int
			Digest   []byte
			IssuedAt time.Time
		}
		codes := make([]code, len(digests))
		for i := range digests {
			codes[i] = code{UserID: verified.ID, Slot: i + 1, Digest: digests[i][:], IssuedAt: now}
		}
		if err := tx.Table("auth_recovery_codes").Create(&codes).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO auth_password_events(user_id,session_id,kind,credential_epoch,occurred_at)
			VALUES (?,?,'recovery_codes_replaced',?,?)`, verified.ID, principal.SessionID, verified.CredentialEpoch, now).Error
	}))
}

func (r *PasswordRecoveryRepository) FindRecoveryAccount(ctx context.Context, digest [32]byte) (uuid.UUID, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var row struct{ UserID uuid.UUID }
	result := r.sessions.db.WithContext(ctx).Raw(`SELECT c.user_id FROM auth_recovery_codes c JOIN users u ON u.id=c.user_id
		WHERE c.digest=? AND `+ordinaryRecoveryAccount, digest[:]).Scan(&row)
	if result.Error != nil {
		return uuid.Nil, errors.Join(auth.ErrIdentityUnavailable, result.Error)
	}
	if result.RowsAffected != 1 {
		return uuid.Nil, repository.ErrInvalidRecoveryCode
	}
	return row.UserID, nil
}

func (r *PasswordRecoveryRepository) ResetPasswordWithCode(ctx context.Context, account uuid.UUID, digest [32]byte, newHash string) error {
	return recoveryWriteResult(r.sessions.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		if err := lockAccount(tx, account); err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return repository.ErrInvalidRecoveryCode
			}
			return err
		}
		var allowed bool
		if err := tx.Raw(`SELECT EXISTS (SELECT FROM users u WHERE u.id=? AND `+ordinaryRecoveryAccount+`)`, account).
			Scan(&allowed).Error; err != nil {
			return err
		}
		if !allowed {
			return repository.ErrInvalidRecoveryCode
		}
		// Revocation and authenticated writes acquire the same R11 first.
		// Lock all remaining R12 rows in UUID order before the password changes.
		if _, err := lockActiveSessionIDs(tx, account); err != nil {
			return err
		}
		now, err := identityDecisionTime(tx)
		if err != nil {
			return err
		}
		used := tx.Exec("DELETE FROM auth_recovery_codes WHERE user_id=? AND digest=?", account, digest[:])
		if used.Error != nil {
			return used.Error
		}
		if used.RowsAffected != 1 {
			return repository.ErrInvalidRecoveryCode
		}
		return commitPasswordReplacement(tx, account, uuid.NullUUID{}, "password_reset", newHash, now)
	}))
}

func (r *PasswordRecoveryRepository) ChangePassword(ctx context.Context, verified model.User, newHash string) error {
	request, ok := auth.RequestSessionFrom(ctx)
	if !ok || request.UserID != verified.ID || request.CredentialEpoch <= 0 ||
		request.CredentialEpoch != verified.CredentialEpoch {
		return auth.ErrSessionInactive
	}
	return recoveryWriteResult(r.sessions.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		if err := lockAccount(tx, request.UserID); err != nil {
			return sessionLockError(err)
		}
		if _, err := lockActiveSessionIDs(tx, request.UserID); err != nil {
			return err
		}
		current, active, err := readSessionAuthority(tx, request.UserID, request.SessionID, true)
		if err != nil {
			return err
		}
		if !active || current.CredentialEpoch != request.CredentialEpoch {
			return auth.ErrSessionInactive
		}
		var matches bool
		if err := tx.Raw(`SELECT EXISTS (SELECT FROM users WHERE id=? AND credential_epoch=? AND password_hash=? AND password_nfc=?)`,
			verified.ID, verified.CredentialEpoch, verified.PasswordHash, verified.PasswordNFC).Scan(&matches).Error; err != nil {
			return err
		}
		if !matches {
			return repository.ErrPasswordChangeConflict
		}
		if minimum := current.Roles.RequiredPasskeys(); minimum > 0 {
			if err := requirePasskeyElevation(tx, current, minimum); err != nil {
				return err
			}
		}
		now, err := identityDecisionTime(tx)
		if err != nil {
			return err
		}
		return commitPasswordReplacement(tx, current.UserID, uuid.NullUUID{UUID: current.SessionID, Valid: true},
			"password_changed", newHash, now)
	}))
}

func commitPasswordReplacement(tx *gorm.DB, account uuid.UUID, session uuid.NullUUID, kind, newHash string, now time.Time) error {
	var epoch int64
	if err := tx.Raw(`UPDATE users SET password_hash=?,password_nfc=true,credential_epoch=credential_epoch+1
		WHERE id=? RETURNING credential_epoch`, newHash, account).Scan(&epoch).Error; err != nil {
		return err
	}
	if err := tx.Exec(`UPDATE auth_sessions SET revoked_at=GREATEST(?,created_at)
		WHERE user_id=? AND revoked_at IS NULL`, now, account).Error; err != nil {
		return err
	}
	if err := tx.Exec("DELETE FROM auth_passkey_challenges WHERE user_id=?", account).Error; err != nil {
		return err
	}
	if err := tx.Exec("DELETE FROM auth_passkey_elevations WHERE user_id=?", account).Error; err != nil {
		return err
	}
	return tx.Exec(`INSERT INTO auth_password_events(user_id,session_id,kind,credential_epoch,occurred_at)
		VALUES (?,?,?,?,?)`, account, session, kind, epoch, now).Error
}

func identityDecisionTime(tx *gorm.DB) (time.Time, error) {
	var now time.Time
	err := tx.Raw("SELECT clock_timestamp()").Scan(&now).Error
	return now, err
}

func recoveryWriteResult(err error) error {
	for _, rejection := range []error{repository.ErrRecoveryUnavailable, repository.ErrInvalidRecoveryCode,
		repository.ErrPasswordChangeConflict, passkey.ErrElevationRequired} {
		if errors.Is(err, rejection) {
			return rejection
		}
	}
	return err
}

var _ repository.PasswordRecoveryRepository = (*PasswordRecoveryRepository)(nil)
var _ repository.PasswordChangeRepository = (*PasswordRecoveryRepository)(nil)
