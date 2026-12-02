package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"time"

	"github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/passkey"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/password"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const maxPendingPasskeyChallenges = 3

type PasskeyStore struct {
	db       *gorm.DB
	verifier *passkey.Verifier
	password password.Hasher
}

func NewPasskeyStore(db *gorm.DB, verifier *passkey.Verifier, hasher password.Hasher) *PasskeyStore {
	return &PasskeyStore{db: db, verifier: verifier, password: hasher}
}

func (s *PasskeyStore) BeginElevation(ctx context.Context) (json.RawMessage, error) {
	var options json.RawMessage
	err := resourceregistry.Transact(ctx, s.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		principal, err := lockPasskeyPrincipal(tx)
		if err != nil {
			return err
		}
		if principal.Roles.RequiredPasskeys() == 0 {
			return passkey.ErrUnavailable
		}
		account, _, err := passkeyAccount(tx, principal.UserID)
		if err != nil {
			return err
		}
		if len(account.Credentials) == 0 {
			return passkey.ErrUnavailable
		}
		now, err := passkeyTime(tx)
		if err != nil {
			return err
		}
		options, err = s.issueChallenge(tx, principal, account, passkey.Elevate, uuid.Nil, now)
		return err
	})
	if err != nil {
		return nil, err
	}
	return options, nil
}

func (s *PasskeyStore) CompleteElevation(ctx context.Context, data []byte) (time.Time, error) {
	proof, err := s.verifyChallenge(ctx, data, passkey.Elevate)
	if err != nil {
		return time.Time{}, err
	}
	return s.commitElevation(ctx, proof)
}

func (s *PasskeyStore) issueChallenge(tx *gorm.DB, principal auth.RequestSession, account passkey.User,
	purpose passkey.Purpose, operatorRequest uuid.UUID, now time.Time) (json.RawMessage, error) {
	if err := tx.Exec(`DELETE FROM auth_passkey_challenges WHERE user_id=?
		AND (expires_at<=? OR authz_revision<>? OR credential_epoch<>?)`, principal.UserID, now,
		principal.AuthzRevision, principal.CredentialEpoch).Error; err != nil {
		return nil, err
	}
	var pendingCount int64
	if err := tx.Table("auth_passkey_challenges").Where("user_id=?", principal.UserID).Count(&pendingCount).Error; err != nil {
		return nil, err
	}
	if pendingCount >= maxPendingPasskeyChallenges {
		return nil, passkey.ErrChallengeLimit
	}
	options, pending, err := s.verifier.Begin(account, purpose)
	if err != nil {
		return nil, err
	}
	err = tx.Exec(`INSERT INTO auth_passkey_challenges
		(session_id,user_id,digest,purpose,credential_epoch,authz_revision,state,issued_at,expires_at,operator_request_id)
		VALUES (?,?,?,?,?,?,?::jsonb,?,?,?)`, principal.SessionID, principal.UserID, pending.Digest[:],
		pending.Purpose, principal.CredentialEpoch, principal.AuthzRevision, string(pending.State), now, now.Add(passkey.ChallengeTTL),
		uuid.NullUUID{UUID: operatorRequest, Valid: operatorRequest != uuid.Nil}).Error
	return options, err
}

type verifiedPasskeyProof struct {
	digest          [32]byte
	credential      *webauthn.Credential
	keyRevision     int64
	authzRevision   int64
	operatorRequest uuid.UUID
}

func (s *PasskeyStore) verifyChallenge(ctx context.Context, data []byte, purpose passkey.Purpose) (verifiedPasskeyProof, error) {
	principal, ok := auth.RequestSessionFrom(ctx)
	if !ok || principal.CredentialEpoch <= 0 {
		return verifiedPasskeyProof{}, auth.ErrSessionInactive
	}
	response, err := passkey.ParseResponse(data, purpose)
	if err != nil {
		return verifiedPasskeyProof{}, err
	}
	digest := response.Digest()
	readCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	db := s.db.WithContext(readCtx)
	var challenge struct {
		State             []byte
		OperatorRequestID uuid.NullUUID
	}
	result := db.Raw(`SELECT state,operator_request_id FROM auth_passkey_challenges WHERE digest=? AND user_id=? AND session_id=?
		AND purpose=? AND credential_epoch=? AND authz_revision=? AND expires_at>clock_timestamp()`,
		digest[:], principal.UserID, principal.SessionID, purpose, principal.CredentialEpoch, principal.AuthzRevision).Scan(&challenge)
	if result.Error != nil {
		return verifiedPasskeyProof{}, result.Error
	}
	if result.RowsAffected != 1 {
		return verifiedPasskeyProof{}, passkey.ErrInvalidProof
	}
	account, records, err := passkeyAccount(db, principal.UserID)
	if err != nil {
		return verifiedPasskeyProof{}, err
	}
	verified, err := s.verifier.Verify(account, passkey.Pending{Purpose: purpose, Digest: digest, State: challenge.State}, response)
	if err != nil {
		return verifiedPasskeyProof{}, err
	}
	var revision int64
	for _, record := range records {
		if bytes.Equal(record.ID, verified.ID) {
			revision = record.Revision
			break
		}
	}
	return verifiedPasskeyProof{digest: digest, credential: verified, keyRevision: revision,
		authzRevision: principal.AuthzRevision, operatorRequest: challenge.OperatorRequestID.UUID}, nil
}

func (s *PasskeyStore) commitElevation(ctx context.Context, proof verifiedPasskeyProof) (time.Time, error) {
	verified := proof.credential
	record, err := json.Marshal(verified)
	if err != nil {
		return time.Time{}, err
	}
	var until time.Time
	err = resourceregistry.Transact(ctx, s.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		principal, err := lockPasskeyPrincipal(tx)
		if err != nil {
			return err
		}
		if principal.AuthzRevision != proof.authzRevision || principal.Roles.RequiredPasskeys() == 0 {
			return passkey.ErrInvalidProof
		}
		now, err := passkeyTime(tx)
		if err != nil {
			return err
		}
		if err := consumePasskeyChallenge(tx, principal, proof, passkey.Elevate, now); err != nil {
			return err
		}
		var counterAlertAt *time.Time
		if verified.Authenticator.CloneWarning {
			counterAlertAt = &now
		}
		changed := tx.Exec(`UPDATE auth_passkey_credentials SET revision=revision+1, record=?::jsonb,
			last_asserted_at=?,counter_alert_at=? WHERE id=? AND user_id=? AND revision=?
			AND revoked_at IS NULL AND counter_alert_at IS NULL`,
			string(record), now, counterAlertAt, verified.ID, principal.UserID, proof.keyRevision)
		if changed.Error != nil {
			return changed.Error
		}
		if changed.RowsAffected != 1 {
			return passkey.ErrInvalidProof
		}
		event := "counter_alert"
		if counterAlertAt == nil {
			event = "elevation_issued"
			until = now.Add(15 * time.Minute)
			if err := tx.Exec(`INSERT INTO auth_passkey_elevations
				(session_id,user_id,credential_id,credential_epoch,authz_revision,issued_at,expires_at)
				VALUES (?,?,?,?,?,?,?) ON CONFLICT(session_id) DO UPDATE SET credential_id=excluded.credential_id,
				credential_epoch=excluded.credential_epoch,authz_revision=excluded.authz_revision,
				issued_at=excluded.issued_at,expires_at=excluded.expires_at`,
				principal.SessionID, principal.UserID, verified.ID, principal.CredentialEpoch, principal.AuthzRevision, now, until).Error; err != nil {
				return err
			}
		} else if err := tx.Exec("DELETE FROM auth_passkey_elevations WHERE credential_id=?", verified.ID).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO auth_passkey_events (user_id,session_id,kind,authz_revision,occurred_at) VALUES (?,?,?,?,?)`,
			principal.UserID, principal.SessionID, event, principal.AuthzRevision, now).Error
	})
	if err != nil {
		return time.Time{}, err
	}
	if verified.Authenticator.CloneWarning {
		return time.Time{}, passkey.ErrCounterReview
	}
	return until, nil
}

func consumePasskeyChallenge(tx *gorm.DB, principal auth.RequestSession, proof verifiedPasskeyProof, purpose passkey.Purpose, now time.Time) error {
	result := tx.Exec(`DELETE FROM auth_passkey_challenges WHERE digest=? AND user_id=? AND session_id=?
		AND purpose=? AND credential_epoch=? AND authz_revision=? AND expires_at>?
		AND operator_request_id IS NOT DISTINCT FROM ?::uuid`, proof.digest[:], principal.UserID, principal.SessionID,
		purpose, principal.CredentialEpoch, principal.AuthzRevision, now,
		uuid.NullUUID{UUID: proof.operatorRequest, Valid: proof.operatorRequest != uuid.Nil})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return passkey.ErrInvalidProof
	}
	return nil
}

// LockElevatedCapability is a prerequisite checked in the caller's write
// transaction. The caller still authorizes the exact action and resource.
func (s *PasskeyStore) LockElevatedCapability(tx *gorm.DB, capability auth.Capability) error {
	if _, transactional := tx.Statement.ConnPool.(gorm.TxCommitter); !transactional {
		return auth.ErrIdentityUnavailable
	}
	principal, err := lockPasskeyPrincipal(tx)
	if err != nil {
		return err
	}
	minimum := principal.Roles.RequiredPasskeys()
	if minimum == 0 || !principal.Roles.AllowsStepUpFor(capability) {
		return passkey.ErrElevationRequired
	}
	return requirePasskeyElevation(tx, principal, minimum)
}

func requirePasskeyElevation(tx *gorm.DB, principal auth.RequestSession, minimum int) error {
	var valid bool
	err := tx.Raw(`SELECT EXISTS (SELECT FROM auth_passkey_elevations e
		JOIN auth_passkey_credentials c ON c.id=e.credential_id AND c.user_id=e.user_id
		WHERE e.session_id=? AND e.user_id=? AND e.credential_epoch=? AND e.authz_revision=?
		AND e.expires_at>clock_timestamp() AND c.revoked_at IS NULL AND c.counter_alert_at IS NULL)
		AND (SELECT count(*)>=? FROM auth_passkey_credentials WHERE user_id=?
		AND revoked_at IS NULL AND counter_alert_at IS NULL)`, principal.SessionID, principal.UserID,
		principal.CredentialEpoch, principal.AuthzRevision, minimum, principal.UserID).Scan(&valid).Error
	if err != nil {
		return err
	}
	if !valid {
		return passkey.ErrElevationRequired
	}
	return nil
}

func lockPasskeyPrincipal(tx *gorm.DB) (auth.RequestSession, error) {
	request, ok := auth.RequestSessionFrom(tx.Statement.Context)
	if !ok || request.CredentialEpoch <= 0 {
		return auth.RequestSession{}, auth.ErrSessionInactive
	}
	if err := LockRequestAccount(tx, request.UserID); err != nil {
		return auth.RequestSession{}, err
	}
	principal, active, err := readSessionAuthority(tx, request.UserID, request.SessionID, true)
	if err != nil {
		return auth.RequestSession{}, err
	}
	if !active || principal.CredentialEpoch != request.CredentialEpoch {
		return auth.RequestSession{}, auth.ErrSessionInactive
	}
	return principal, nil
}

type passkeyRecord struct {
	ID                   []byte
	PublicKeyFingerprint []byte
	Record               []byte
	Revision             int64
}

func passkeyAccount(db *gorm.DB, actor uuid.UUID) (passkey.User, []passkeyRecord, error) {
	account := passkey.User{ID: actor}
	var rows []passkeyRecord
	if err := db.Raw(`SELECT id,public_key_fingerprint,record,revision FROM auth_passkey_credentials
		WHERE user_id=? AND revoked_at IS NULL AND counter_alert_at IS NULL ORDER BY id`, actor).Scan(&rows).Error; err != nil {
		return passkey.User{}, nil, err
	}
	for _, item := range rows {
		var credential webauthn.Credential
		if err := json.Unmarshal(item.Record, &credential); err != nil || !bytes.Equal(credential.ID, item.ID) {
			return passkey.User{}, nil, auth.ErrIdentityUnavailable
		}
		fingerprint, err := passkey.PublicKeyFingerprint(credential.PublicKey)
		if err != nil || !bytes.Equal(fingerprint[:], item.PublicKeyFingerprint) {
			return passkey.User{}, nil, auth.ErrIdentityUnavailable
		}
		account.Credentials = append(account.Credentials, credential)
	}
	return account, rows, nil
}

func passkeyTime(tx *gorm.DB) (time.Time, error) {
	var now time.Time
	err := tx.Raw("SELECT clock_timestamp()").Scan(&now).Error
	return now, err
}
