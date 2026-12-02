package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	autherrors "github.com/Kyrapatka/knowledge-platform/internal/auth"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/model"
	"github.com/Kyrapatka/knowledge-platform/internal/auth/repository"
	"github.com/Kyrapatka/knowledge-platform/internal/platform/resourceregistry"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type UserRepository struct {
	db *gorm.DB
}

func NewUserRepository(db *gorm.DB) *UserRepository {
	if db == nil {
		panic("postgres user repository: db is nil")
	}

	return &UserRepository{
		db: db,
	}
}

func (r *UserRepository) SupportsNormalizedPasswords() bool {
	return passwordInputSchemaEnabled(r.db)
}

// TransactRegistration keeps the account, owner guard, and initial session on one connection.
func (r *UserRepository) TransactRegistration(ctx context.Context, sessions repository.SessionRepository, write func(context.Context, repository.UserRepository, repository.SessionRepository) error) error {
	store, ok := sessions.(*SessionRepository)
	if !ok || store.db != r.db {
		return errors.New("registration requires user and session stores on the same database")
	}
	return resourceregistry.Transact(ctx, r.db, resourceregistry.ShortOnce, func(tx *gorm.DB) error {
		return write(tx.Statement.Context, NewUserRepository(tx), NewSessionRepository(tx))
	})
}

func (r *UserRepository) Create(
	ctx context.Context,
	params repository.CreateUserParams,
) (model.User, error) {
	userModel := UserModel{
		ID:                 params.ID,
		Nickname:           params.Nickname,
		NicknameNormalized: params.NicknameNormalized,
		PasswordHash:       params.PasswordHash,
		PasswordNFC:        params.PasswordNFC,
		Status:             string(model.UserStatusActive),
	}

	db := r.db.WithContext(ctx)
	normalized := r.SupportsNormalizedPasswords()
	if params.PasswordNFC && !normalized {
		return model.User{}, errors.New("normalized password requires the expanded password input schema")
	}
	create := func(tx *gorm.DB) error {
		if !normalized {
			tx = tx.Omit("PasswordNFC")
		}
		return tx.Create(&userModel).Error
	}
	var err error
	if resourceregistry.Enabled(db) {
		err = resourceregistry.Transact(ctx, r.db, resourceregistry.ShortRetry, func(tx *gorm.DB) error {
			if err := create(tx); err != nil {
				return err
			}
			return resourceregistry.CreateGuard(tx, userModel.ID)
		})
	} else {
		err = create(db)
	}
	if err != nil {
		if errors.Is(err, gorm.ErrDuplicatedKey) {
			return model.User{}, autherrors.ErrNicknameTaken
		}

		return model.User{}, fmt.Errorf(
			"create user: %w",
			err,
		)
	}

	if _, expanded := db.Config.Plugins[sessionSchemaPlugin]; expanded {
		userModel.CredentialEpoch = 1
	}
	return userToDomain(userModel), nil
}

func (r *UserRepository) GetByID(
	ctx context.Context,
	id uuid.UUID,
) (model.User, error) {
	var userModel UserModel

	err := r.db.
		WithContext(ctx).
		Where("id = ?", id).
		First(&userModel).
		Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return model.User{}, autherrors.ErrUserNotFound
		}

		return model.User{}, fmt.Errorf(
			"get user by ID: %w",
			err,
		)
	}

	return userToDomain(userModel), nil
}

func (r *UserRepository) GetByNickname(
	ctx context.Context,
	normalizedNickname string,
) (model.User, error) {
	var userModel UserModel

	err := r.db.
		WithContext(ctx).
		Where(
			"nickname_normalized = ?",
			normalizedNickname,
		).
		First(&userModel).
		Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return model.User{}, autherrors.ErrUserNotFound
		}

		return model.User{}, fmt.Errorf(
			"get user by nickname: %w",
			err,
		)
	}

	return userToDomain(userModel), nil
}

func (r *UserRepository) ReplaceVerifiedPasswordHash(ctx context.Context, id uuid.UUID, credentialEpoch int64, verifiedHash, newHash string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	db := r.db.WithContext(ctx)
	query := db.Model(&UserModel{}).Where("id=? AND status='active' AND password_hash=?", id, verifiedHash)
	if ManagedSessionSchemaEnabled(db) {
		query = query.Where("credential_epoch=?", credentialEpoch)
	}
	result := query.UpdateColumn("password_hash", newHash)
	return result.RowsAffected == 1, result.Error
}

func userToDomain(user UserModel) model.User {
	return model.User{
		ID:                 user.ID,
		Nickname:           user.Nickname,
		NicknameNormalized: user.NicknameNormalized,
		PasswordHash:       user.PasswordHash,
		PasswordNFC:        user.PasswordNFC,
		CredentialEpoch:    user.CredentialEpoch,
		Status:             model.UserStatus(user.Status),
		CreatedAt:          user.CreatedAt,
	}
}

var _ repository.UserRepository = (*UserRepository)(nil)
