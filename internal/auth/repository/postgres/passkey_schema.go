package postgres

import (
	"context"
	"errors"

	"gorm.io/gorm"
)

func VerifyPasskeyLifecycleSchema(ctx context.Context, db *gorm.DB) error {
	var ready bool
	err := db.WithContext(ctx).Raw(`SELECT
		pg_catalog.to_regclass('user_roles') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_credentials') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_challenges') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_elevations') IS NOT NULL
		AND pg_catalog.to_regclass('auth_passkey_events') IS NOT NULL
		AND pg_catalog.to_regclass('auth_god_passkey_enrollment_grants') IS NOT NULL
		AND pg_catalog.to_regclass('auth_privileged_passkey_recoveries') IS NOT NULL
		AND pg_catalog.to_regprocedure('identity_recover_privileged_passkeys(uuid,uuid)') IS NOT NULL
		AND pg_catalog.to_regprocedure('identity_approve_recovered_passkey(uuid,uuid,uuid,uuid)') IS NOT NULL
		AND (SELECT count(*)=2 FROM pg_catalog.pg_constraint WHERE conrelid=pg_catalog.to_regclass('auth_god_passkey_enrollment_grants')
			AND conname IN ('auth_passkey_grant_recovery_fk','auth_passkey_grant_recovery_operator') AND convalidated)
		AND EXISTS(SELECT FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass('auth_passkey_challenges')
			AND attname='operator_request_id' AND attnum>0 AND NOT attisdropped)
		AND EXISTS(SELECT FROM pg_catalog.pg_attribute WHERE attrelid=pg_catalog.to_regclass('auth_passkey_events')
			AND attname='operator_request_id' AND attnum>0 AND NOT attisdropped)
		AND (SELECT count(*)=2 FROM pg_catalog.pg_trigger WHERE tgrelid=pg_catalog.to_regclass('auth_god_passkey_enrollment_grants')
			AND tgname IN ('identity_passkey_approval_owner','identity_passkey_approval_history') AND tgenabled IN ('O','A'))
		AND (SELECT count(*)=2 FROM pg_catalog.pg_trigger WHERE tgrelid=pg_catalog.to_regclass('auth_privileged_passkey_recoveries')
			AND tgname IN ('identity_passkey_recovery_owner','identity_passkey_recovery_history') AND tgenabled IN ('O','A'))
		AND EXISTS(SELECT FROM pg_catalog.pg_trigger WHERE tgrelid=pg_catalog.to_regclass('auth_passkey_events')
			AND tgname='identity_passkey_history_guard' AND tgenabled IN ('O','A'))`).Scan(&ready).Error
	if err != nil {
		return err
	}
	if !ready {
		return errors.New("WebAuthn requires the expanded passkey lifecycle schema")
	}
	return nil
}
