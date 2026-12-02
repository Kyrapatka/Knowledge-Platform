package postgres

import (
	"context"
	"errors"

	"gorm.io/gorm"
)

type passwordInputSchema struct{}

const passwordInputSchemaPlugin = "knowledge-platform-password-input"

func (passwordInputSchema) Name() string              { return passwordInputSchemaPlugin }
func (passwordInputSchema) Initialize(*gorm.DB) error { return nil }

// BindPasswordInputSchema enables writing the per-account NFC marker on schema
// 34. Earlier schemas retain the byte-exact password verification convention.
func BindPasswordInputSchema(ctx context.Context, db *gorm.DB) error {
	var state struct{ Present, Ready bool }
	err := db.WithContext(ctx).Raw(`SELECT count(*)=1 AS present,
		coalesce(bool_and(attnotnull AND atttypid='pg_catalog.bool'::regtype),false) AS ready
		FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass('users')
		AND attname='password_nfc' AND attnum>0 AND NOT attisdropped`).Scan(&state).Error
	if err != nil {
		return err
	}
	if !state.Present {
		return nil
	}
	if !state.Ready {
		return errors.New("incomplete password input schema")
	}
	return db.Use(passwordInputSchema{})
}

func passwordInputSchemaEnabled(db *gorm.DB) bool {
	_, enabled := db.Config.Plugins[passwordInputSchemaPlugin]
	return enabled
}
