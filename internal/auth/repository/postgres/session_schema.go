package postgres

import (
	"context"
	"fmt"

	"gorm.io/gorm"
)

type managedSessionSchema struct{}

const sessionSchemaPlugin = "knowledge-platform-session-authority"

func (managedSessionSchema) Name() string              { return sessionSchemaPlugin }
func (managedSessionSchema) Initialize(*gorm.DB) error { return nil }

func ManagedSessionSchemaEnabled(db *gorm.DB) bool {
	_, enabled := db.Config.Plugins[sessionSchemaPlugin]
	return enabled
}

// BindSessionSchema is called at startup. It keeps the same authority query
// available to repositories using request contexts or nested transactions.
func BindSessionSchema(ctx context.Context, db *gorm.DB) error {
	var state struct {
		Fields      int
		Constraints int
		Generations bool
	}
	err := db.WithContext(ctx).Raw(`
		SELECT
			(SELECT count(*) FROM pg_attribute WHERE attnum>0 AND NOT attisdropped AND (
				(attrelid=to_regclass('users') AND attname='credential_epoch') OR
				(attrelid=to_regclass('auth_sessions') AND attname IN ('credential_epoch','absolute_expires_at'))
			)) AS fields,
			(SELECT count(*) FROM pg_constraint WHERE convalidated AND (
				(conrelid=to_regclass('users') AND conname='users_credential_epoch_positive') OR
				(conrelid=to_regclass('auth_sessions') AND conname='auth_sessions_credential_mode')
			)) AS constraints,
			to_regclass('auth_refresh_generations') IS NOT NULL AS generations`).Scan(&state).Error
	if err != nil {
		return fmt.Errorf("inspect session authority schema: %w", err)
	}
	switch {
	case state.Fields == 0 && state.Constraints == 0 && !state.Generations:
		return nil
	case state.Fields == 3 && state.Constraints == 2 && state.Generations:
		return db.Use(managedSessionSchema{})
	default:
		return fmt.Errorf("incomplete session authority schema")
	}
}
