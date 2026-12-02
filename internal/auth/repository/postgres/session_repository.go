package postgres

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"time"

	autherrors "github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/database"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type SessionRepository struct {
	db *gorm.DB
}

func NewSessionRepository(db *gorm.DB) *SessionRepository {
	if db == nil {
		panic("postgres session repository: db is nil")
	}

	return &SessionRepository{
		db: db,
	}
}

func (r *SessionRepository) HasActiveAccess(ctx context.Context, userID, sessionID uuid.UUID) (bool, error) {
	return hasActiveAccess(r.db.WithContext(ctx), userID, sessionID, 0)
}

func (r *SessionRepository) ReadSessionAuthority(ctx context.Context, userID, sessionID uuid.UUID, managed bool) (autherrors.RequestSession, bool, error) {
	var principal autherrors.RequestSession
	var active bool
	err := database.ReadOnConnection(ctx, r.db, func(db *gorm.DB) error {
		var err error
		principal, active, err = readSessionAuthority(db, userID, sessionID, managed)
		return err
	})
	return principal, active, err
}

func readSessionAuthority(db *gorm.DB, userID, sessionID uuid.UUID, managed bool) (autherrors.RequestSession, bool, error) {
	query, err := activeAccessQuery(db, userID, sessionID, managed)
	if err != nil {
		return autherrors.RequestSession{}, false, err
	}
	epoch := "0"
	if ManagedSessionSchemaEnabled(db) {
		epoch = "COALESCE(s.credential_epoch, 0)"
	}
	revision, assignments := "0", "''"
	if _, enabled := db.Config.Plugins[roleSchemaPlugin]; enabled {
		revision = "u.authz_revision"
		assignments = "COALESCE((SELECT string_agg(ur.role, ',' ORDER BY ur.role) FROM user_roles ur WHERE ur.user_id=u.id), '')"
	}
	var state struct {
		CredentialEpoch int64
		AuthzRevision   int64
		Assignments     string
	}
	result := query.Select(epoch + " AS credential_epoch, " + revision + " AS authz_revision, " + assignments + " AS assignments").Scan(&state)
	if result.Error != nil || result.RowsAffected == 0 {
		return autherrors.RequestSession{}, false, result.Error
	}
	roleSet, err := autherrors.ParseRoleSet(state.Assignments)
	if err != nil {
		return autherrors.RequestSession{}, false, err
	}
	return autherrors.RequestSession{
		UserID: userID, SessionID: sessionID, CredentialEpoch: state.CredentialEpoch,
		AuthzRevision: state.AuthzRevision, Roles: roleSet,
	}, true, nil
}

func activeAccessQuery(db *gorm.DB, userID, sessionID uuid.UUID, managed bool) (*gorm.DB, error) {
	query := db.Table("auth_sessions s").Joins("JOIN users u ON u.id=s.user_id").
		Where("s.id=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND u.status='active'", sessionID, userID)
	switch {
	case managed && !ManagedSessionSchemaEnabled(db):
		return nil, autherrors.ErrIdentityUnavailable
	case managed:
		return query.Where("s.credential_epoch=u.credential_epoch"), nil
	case ManagedSessionSchemaEnabled(db):
		return query.Where("(s.credential_epoch IS NULL OR s.credential_epoch=u.credential_epoch)"), nil
	default:
		return query, nil
	}
}

func hasActiveAccess(db *gorm.DB, userID, sessionID uuid.UUID, credentialEpoch int64) (bool, error) {
	query, err := activeAccessQuery(db, userID, sessionID, credentialEpoch > 0)
	if err != nil {
		return false, err
	}
	if credentialEpoch > 0 {
		query = query.Where("s.credential_epoch=?", credentialEpoch)
	}
	var active bool
	err = db.Raw("SELECT EXISTS (?)", query.Select("1")).Scan(&active).Error
	return active, err
}

func (r *SessionRepository) Create(
	ctx context.Context,
	params repository.CreateSessionParams,
) (model.AuthSession, error) {
	sessionModel := AuthSessionModel{
		ID:               params.ID,
		UserID:           params.UserID,
		RefreshTokenHash: params.RefreshTokenHash,
		UserAgent:        optionalString(params.UserAgent),
		IPAddress:        ipAddressToString(params.IPAddress),
		CreatedAt:        params.CreatedAt,
		ExpiresAt:        params.ExpiresAt,
		LastUsedAt:       params.LastUsedAt,
	}

	var err error
	if params.VerifiedCredentialEpoch > 0 && ManagedSessionSchemaEnabled(r.db) {
		err = r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
			if err := lockAccount(tx, params.UserID); err != nil {
				return sessionLockError(err)
			}
			var valid bool
			if err := tx.Raw(`SELECT EXISTS (SELECT FROM users WHERE id=? AND status='active' AND credential_epoch=?)`,
				params.UserID, params.VerifiedCredentialEpoch).Scan(&valid).Error; err != nil {
				return err
			}
			if !valid {
				return autherrors.ErrSessionInactive
			}
			return tx.Create(&sessionModel).Error
		})
	} else {
		err = r.db.WithContext(ctx).Create(&sessionModel).Error
	}
	if err != nil {
		return model.AuthSession{}, fmt.Errorf(
			"create auth session: %w",
			err,
		)
	}

	session, err := sessionToDomain(sessionModel)
	if err != nil {
		return model.AuthSession{}, fmt.Errorf(
			"convert created auth session: %w",
			err,
		)
	}

	return session, nil
}

func (r *SessionRepository) GetByTokenHash(
	ctx context.Context,
	tokenHash string,
) (model.AuthSession, error) {
	var sessionModel AuthSessionModel

	err := database.ReadOnConnection(ctx, r.db, func(db *gorm.DB) error {
		return db.Where("refresh_token_hash = ?", tokenHash).First(&sessionModel).Error
	})
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return model.AuthSession{}, autherrors.ErrSessionNotFound
		}

		return model.AuthSession{}, fmt.Errorf(
			"get auth session by token hash: %w",
			err,
		)
	}

	session, err := sessionToDomain(sessionModel)
	if err != nil {
		return model.AuthSession{}, fmt.Errorf(
			"convert auth session: %w",
			err,
		)
	}

	return session, nil
}

func (r *SessionRepository) Revoke(
	ctx context.Context,
	sessionID uuid.UUID,
	revokedAt time.Time,
) error {
	return r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		owner, err := lockSessionForWrite(tx, sessionID)
		if err != nil {
			return err
		}
		result := tx.Model(&AuthSessionModel{}).
			Where("id = ? AND user_id = ? AND revoked_at IS NULL", sessionID, owner).
			Update("revoked_at", revocationTime(tx, revokedAt))
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return autherrors.ErrSessionNotFound
		}
		return nil
	})
}

func (r *SessionRepository) RevokeAllByUserID(
	ctx context.Context,
	userID uuid.UUID,
	revokedAt time.Time,
) error {
	principal, present := autherrors.RequestSessionFrom(ctx)
	if present && principal.UserID != userID {
		return autherrors.ErrSessionInactive
	}
	return r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		if err := lockAccount(tx, userID); err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) && !present {
				return nil
			}
			return sessionLockError(err)
		}
		// Lock the full target set in stable order, including the caller's
		// current session, without acquiring a weaker lock and upgrading it.
		sessions, err := lockActiveSessionIDs(tx, userID)
		if err != nil {
			return err
		}
		if present {
			if err := verifyActiveSession(tx, principal); err != nil {
				return err
			}
		}
		if len(sessions) == 0 {
			return nil
		}
		return tx.Model(&AuthSessionModel{}).Where("id IN ?", sessions).Update("revoked_at", revocationTime(tx, revokedAt)).Error
	})
}

func lockActiveSessionIDs(tx *gorm.DB, userID uuid.UUID) ([]uuid.UUID, error) {
	var sessions []uuid.UUID
	err := tx.Model(&AuthSessionModel{}).Where("user_id = ? AND revoked_at IS NULL", userID).
		Order("id").Clauses(clause.Locking{Strength: "UPDATE"}).Pluck("id", &sessions).Error
	return sessions, err
}

func revocationTime(tx *gorm.DB, legacy time.Time) any {
	if _, expanded := tx.Config.Plugins[sessionSchemaPlugin]; expanded {
		return gorm.Expr("CASE WHEN credential_epoch IS NULL THEN ? ELSE clock_timestamp() END", legacy)
	}
	return legacy
}

func lockSessionForWrite(tx *gorm.DB, sessionID uuid.UUID) (uuid.UUID, error) {
	var session struct{ UserID uuid.UUID }
	err := tx.Model(&AuthSessionModel{}).Select("user_id").Where("id = ?", sessionID).Take(&session).Error
	if err == nil {
		err = lockAccount(tx, session.UserID)
	}
	if err == nil {
		var locked struct{ ID uuid.UUID }
		err = tx.Model(&AuthSessionModel{}).Select("id").Where("id = ? AND user_id = ?", sessionID, session.UserID).
			Clauses(clause.Locking{Strength: "UPDATE"}).Take(&locked).Error
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return uuid.Nil, autherrors.ErrSessionNotFound
	}
	return session.UserID, err
}

func (r *SessionRepository) transactIdentityWrite(ctx context.Context, work func(*gorm.DB) error) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	err := resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
		if !resourceregistry.Enabled(tx) {
			if err := tx.Exec("SET LOCAL lock_timeout = '1s'; SET LOCAL statement_timeout = '4s'").Error; err != nil {
				return err
			}
		}
		return work(tx)
	})
	if err == nil || errors.Is(err, autherrors.ErrSessionNotFound) || errors.Is(err, autherrors.ErrSessionInactive) {
		return err
	}
	return errors.Join(autherrors.ErrIdentityUnavailable, err)
}

func (r *SessionRepository) UpdateLastUsedAt(
	ctx context.Context,
	sessionID uuid.UUID,
	lastUsedAt time.Time,
) error {
	result := r.db.
		WithContext(ctx).
		Model(&AuthSessionModel{}).
		Where("id = ?", sessionID).
		Update("last_used_at", lastUsedAt)

	if result.Error != nil {
		return fmt.Errorf(
			"update auth session last used time: %w",
			result.Error,
		)
	}

	if result.RowsAffected == 0 {
		return autherrors.ErrSessionNotFound
	}

	return nil
}

func (r *SessionRepository) DeleteExpired(
	ctx context.Context,
	now time.Time,
) (int64, error) {
	result := r.db.
		WithContext(ctx).
		Where("expires_at < ?", now).
		Delete(&AuthSessionModel{})

	if result.Error != nil {
		return 0, fmt.Errorf(
			"delete expired auth sessions: %w",
			result.Error,
		)
	}

	return result.RowsAffected, nil
}

func sessionToDomain(
	session AuthSessionModel,
) (model.AuthSession, error) {
	ipAddress, err := parseIPAddress(session.IPAddress)
	if err != nil {
		return model.AuthSession{}, err
	}

	return model.AuthSession{
		ID:               session.ID,
		UserID:           session.UserID,
		RefreshTokenHash: session.RefreshTokenHash,
		UserAgent:        valueOrEmpty(session.UserAgent),
		IPAddress:        ipAddress,
		CreatedAt:        session.CreatedAt,
		ExpiresAt:        session.ExpiresAt,
		RevokedAt:        session.RevokedAt,
		LastUsedAt:       session.LastUsedAt,
	}, nil
}

func optionalString(value string) *string {
	if value == "" {
		return nil
	}

	return &value
}

func valueOrEmpty(value *string) string {
	if value == nil {
		return ""
	}

	return *value
}

func ipAddressToString(address *netip.Addr) *string {
	if address == nil {
		return nil
	}

	value := address.String()

	return &value
}

func parseIPAddress(
	value *string,
) (*netip.Addr, error) {
	if value == nil || *value == "" {
		return nil, nil
	}

	address, err := netip.ParseAddr(*value)
	if err != nil {
		return nil, fmt.Errorf(
			"parse auth session IP address: %w",
			err,
		)
	}

	return &address, nil
}

var _ repository.SessionRepository = (*SessionRepository)(nil)

func (r *SessionRepository) RotateRefreshToken(ctx context.Context, sessionID uuid.UUID, oldHash, newHash string, now time.Time) error {
	return r.transactIdentityWrite(ctx, func(tx *gorm.DB) error {
		owner, err := lockSessionForWrite(tx, sessionID)
		if err != nil {
			return err
		}
		result := tx.Model(&AuthSessionModel{}).
			Where("id = ? AND user_id = ? AND refresh_token_hash = ? AND revoked_at IS NULL", sessionID, owner, oldHash).
			Where("expires_at > clock_timestamp() AND EXISTS (SELECT 1 FROM users WHERE id = ? AND status = 'active')", owner).
			Updates(map[string]any{"refresh_token_hash": newHash, "last_used_at": now})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return autherrors.ErrSessionNotFound
		}
		return nil
	})
}

var _ repository.BrowserSessionRotator = (*SessionRepository)(nil)
