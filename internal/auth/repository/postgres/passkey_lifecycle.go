package postgres

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (s *PasskeyStore) Status(ctx context.Context) (passkey.Status, error) {
	request, ok := auth.RequestSessionFrom(ctx)
	if !ok || request.CredentialEpoch <= 0 {
		return passkey.Status{}, auth.ErrSessionInactive
	}
	readCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var status passkey.Status
	err := s.db.WithContext(readCtx).Transaction(func(tx *gorm.DB) error {
		principal, active, err := readSessionAuthority(tx, request.UserID, request.SessionID, true)
		if err != nil {
			return err
		}
		if !active || principal.CredentialEpoch != request.CredentialEpoch {
			return auth.ErrSessionInactive
		}
		status.SessionID = principal.SessionID
		status.RequiredKeys = principal.Roles.RequiredPasskeys()
		status.Credentials = []passkey.CredentialSummary{}
		return tx.Raw(`SELECT id,created_at,last_asserted_at,counter_alert_at IS NOT NULL AS requires_review
			FROM auth_passkey_credentials WHERE user_id=? AND revoked_at IS NULL ORDER BY created_at,id`,
			principal.UserID).Scan(&status.Credentials).Error
	}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return passkey.Status{}, err
	}
	return status, nil
}

func (s *PasskeyStore) BeginEnrollment(ctx context.Context, currentPassword string) (json.RawMessage, error) {
	request, ok := auth.RequestSessionFrom(ctx)
	if !ok || request.CredentialEpoch <= 0 {
		return nil, auth.ErrSessionInactive
	}
	if request.Roles.RequiredPasskeys() == 0 {
		return nil, passkey.ErrUnavailable
	}
	if !password.ValidVerificationInput(currentPassword) {
		return nil, passkey.ErrPassword
	}
	readCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var credentials UserModel
	read := s.db.WithContext(readCtx).Where("id=? AND credential_epoch=? AND status='active'",
		request.UserID, request.CredentialEpoch).Find(&credentials)
	if read.Error != nil {
		return nil, read.Error
	}
	if read.RowsAffected != 1 {
		return nil, auth.ErrSessionInactive
	}
	verified, err := s.password.Compare(password.VerificationInput(currentPassword, credentials.PasswordNFC), credentials.PasswordHash)
	if errors.Is(err, password.ErrHashBusy) {
		return nil, errors.Join(auth.ErrIdentityUnavailable, err)
	}
	if err != nil {
		return nil, err
	}
	if !verified {
		return nil, passkey.ErrPassword
	}

	var options json.RawMessage
	err = resourceregistry.Transact(ctx, s.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		principal, err := lockPasskeyPrincipal(tx)
		if err != nil {
			return err
		}
		if principal.AuthzRevision != request.AuthzRevision {
			return passkey.ErrInvalidProof
		}
		var current struct{ Nickname string }
		account := tx.Table("users").Select("nickname").Where("id=? AND credential_epoch=? AND password_hash=?",
			principal.UserID, principal.CredentialEpoch, credentials.PasswordHash)
		if passwordInputSchemaEnabled(tx) {
			account = account.Where("password_nfc=?", credentials.PasswordNFC)
		}
		check := account.Scan(&current)
		if check.Error != nil {
			return check.Error
		}
		if check.RowsAffected != 1 {
			return passkey.ErrPassword
		}
		now, err := passkeyTime(tx)
		if err != nil {
			return err
		}
		approval, err := enrollmentApproval(tx, principal, uuid.Nil, now)
		if err != nil {
			return err
		}
		user, _, err := passkeyAccount(tx, principal.UserID)
		if err != nil {
			return err
		}
		user.Name = current.Nickname
		options, err = s.issueChallenge(tx, principal, user, passkey.Enroll, approval, now)
		return err
	})
	if err != nil {
		return nil, err
	}
	return options, nil
}

func enrollmentApproval(tx *gorm.DB, principal auth.RequestSession, expected uuid.UUID, now time.Time) (uuid.UUID, error) {
	if principal.Roles.RequiredPasskeys() == 0 {
		return uuid.Nil, passkey.ErrUnavailable
	}
	var counts struct{ Total, Usable int }
	if err := tx.Raw(`SELECT count(*) AS total, count(*) FILTER (WHERE revoked_at IS NULL AND counter_alert_at IS NULL) AS usable
		FROM auth_passkey_credentials WHERE user_id=?`, principal.UserID).Scan(&counts).Error; err != nil {
		return uuid.Nil, err
	}
	if counts.Usable != 0 {
		if expected != uuid.Nil {
			return uuid.Nil, passkey.ErrUnavailable
		}
		return uuid.Nil, requirePasskeyElevation(tx, principal, 1)
	}
	if counts.Total == 0 && !principal.Roles.Has(auth.RoleGod) {
		return uuid.Nil, nil
	}
	var grant struct{ RequestID uuid.UUID }
	query := tx.Table("auth_god_passkey_enrollment_grants AS g").Select("g.request_id").
		Where("g.user_id=? AND g.session_id=? AND g.credential_epoch=? AND g.authz_revision=? AND g.expires_at>?",
			principal.UserID, principal.SessionID, principal.CredentialEpoch, principal.AuthzRevision, now).
		Where("NOT EXISTS (SELECT FROM auth_passkey_events e WHERE e.operator_request_id=g.request_id)")
	if counts.Total == 0 {
		query = query.Where("g.recovery_request_id IS NULL")
	} else {
		query = query.Where("g.recovery_request_id IS NOT NULL")
	}
	if expected != uuid.Nil {
		query = query.Where("g.request_id=?", expected)
	}
	result := query.Order("g.issued_at DESC, g.request_id").Limit(1).Scan(&grant)
	if result.Error != nil {
		return uuid.Nil, result.Error
	}
	if result.RowsAffected != 1 {
		return uuid.Nil, passkey.ErrUnavailable
	}
	return grant.RequestID, nil
}

func (s *PasskeyStore) CompleteEnrollment(ctx context.Context, data []byte) ([]byte, error) {
	proof, err := s.verifyChallenge(ctx, data, passkey.Enroll)
	if err != nil {
		return nil, err
	}
	key := proof.credential
	fingerprint, err := passkey.PublicKeyFingerprint(key.PublicKey)
	if err != nil {
		return nil, err
	}
	record, err := json.Marshal(key)
	if err != nil {
		return nil, err
	}
	err = resourceregistry.Transact(ctx, s.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		principal, err := lockPasskeyPrincipal(tx)
		if err != nil {
			return err
		}
		if principal.AuthzRevision != proof.authzRevision {
			return passkey.ErrInvalidProof
		}
		now, err := passkeyTime(tx)
		if err != nil {
			return err
		}
		approval, err := enrollmentApproval(tx, principal, proof.operatorRequest, now)
		if err != nil {
			return err
		}
		if approval != proof.operatorRequest {
			return passkey.ErrInvalidProof
		}
		if err := consumePasskeyChallenge(tx, principal, proof, passkey.Enroll, now); err != nil {
			return err
		}
		insert := tx.Exec(`INSERT INTO auth_passkey_credentials (user_id,id,public_key_fingerprint,record,created_at)
			VALUES (?,?,?,?::jsonb,?) ON CONFLICT DO NOTHING`, principal.UserID, key.ID, fingerprint[:], string(record), now)
		if insert.Error != nil {
			return insert.Error
		}
		if insert.RowsAffected != 1 {
			return passkey.ErrCredentialConflict
		}
		return commitPasskeyChange(tx, principal, now, "credential_enrolled", approval)
	})
	if err != nil {
		return nil, err
	}
	return key.ID, nil
}

func (s *PasskeyStore) RevokeCredential(ctx context.Context, id []byte) error {
	if len(id) == 0 || len(id) > 1023 {
		return passkey.ErrCredentialNotFound
	}
	return resourceregistry.Transact(ctx, s.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		principal, err := lockPasskeyPrincipal(tx)
		if err != nil {
			return err
		}
		minimum := principal.Roles.RequiredPasskeys()
		if minimum == 0 {
			return passkey.ErrUnavailable
		}
		if err := requirePasskeyElevation(tx, principal, minimum); err != nil {
			return err
		}
		now, err := passkeyTime(tx)
		if err != nil {
			return err
		}
		var remaining int64
		if err := tx.Table("auth_passkey_credentials").Where(`user_id=? AND id<>? AND revoked_at IS NULL AND counter_alert_at IS NULL`,
			principal.UserID, id).Count(&remaining).Error; err != nil {
			return err
		}
		changed := tx.Exec(`UPDATE auth_passkey_credentials SET revoked_at=?,revision=revision+1
			WHERE user_id=? AND id=? AND revoked_at IS NULL`, now, principal.UserID, id)
		if changed.Error != nil {
			return changed.Error
		}
		if changed.RowsAffected != 1 {
			return passkey.ErrCredentialNotFound
		}
		if remaining < int64(minimum) {
			return passkey.ErrCredentialConflict
		}
		return commitPasskeyChange(tx, principal, now, "credential_revoked", uuid.Nil)
	})
}

func commitPasskeyChange(tx *gorm.DB, principal auth.RequestSession, now time.Time, kind string, approval uuid.UUID) error {
	update := tx.Exec("UPDATE users SET authz_revision=authz_revision+1 WHERE id=? AND authz_revision=?",
		principal.UserID, principal.AuthzRevision)
	if update.Error != nil {
		return update.Error
	}
	if update.RowsAffected != 1 {
		return passkey.ErrInvalidProof
	}
	if err := tx.Exec("DELETE FROM auth_passkey_elevations WHERE user_id=?", principal.UserID).Error; err != nil {
		return err
	}
	if err := tx.Exec("DELETE FROM auth_passkey_challenges WHERE user_id=?", principal.UserID).Error; err != nil {
		return err
	}
	return tx.Exec(`INSERT INTO auth_passkey_events (user_id,session_id,kind,authz_revision,occurred_at,operator_request_id)
		VALUES (?,?,?,?,?,?)`, principal.UserID, principal.SessionID, kind, principal.AuthzRevision+1, now,
		uuid.NullUUID{UUID: approval, Valid: approval != uuid.Nil}).Error
}
