package postgres

import (
	"context"
	"fmt"

	"gorm.io/gorm"
)

type roleAuthoritySchema struct{}

const roleSchemaPlugin = "knowledge-platform-role-authority"

func (roleAuthoritySchema) Name() string              { return roleSchemaPlugin }
func (roleAuthoritySchema) Initialize(*gorm.DB) error { return nil }

func BindRoleSchema(ctx context.Context, db *gorm.DB) error {
	var state struct {
		Revision bool
		Roles    bool
		Guard    bool
		Admin    bool
		Audit    bool
		Triggers int
	}
	err := db.WithContext(ctx).Raw(`
		SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('users')
			AND attname='authz_revision' AND attnum>0 AND NOT attisdropped) AS revision,
		to_regclass('user_roles') IS NOT NULL AS roles,
		to_regclass('role_admin_guard') IS NOT NULL AS admin,
		to_regclass('role_audit_events') IS NOT NULL AS audit,
		EXISTS (SELECT 1 FROM pg_index WHERE indexrelid=to_regclass('user_roles_single_god_idx')
			AND indrelid=to_regclass('user_roles') AND indisvalid AND indisunique AND indpred IS NOT NULL) AS guard,
		(SELECT count(*) FROM pg_trigger WHERE tgenabled IN ('O','A') AND (
			(tgrelid=to_regclass('users') AND tgname IN ('identity_account_role_admin_lock','identity_account_status_guard')) OR
			(tgrelid=to_regclass('user_roles') AND tgname IN ('identity_role_admin_lock','identity_role_audit','identity_role_no_truncate')) OR
			(tgrelid=to_regclass('role_audit_events') AND tgname='identity_role_history_guard')
		)) AS triggers`).Scan(&state).Error
	if err != nil {
		return fmt.Errorf("inspect role authority schema: %w", err)
	}
	switch {
	case !state.Revision && !state.Roles && !state.Guard && !state.Admin && !state.Audit && state.Triggers == 0:
		return nil
	case state.Revision && state.Roles && state.Guard && state.Admin && state.Audit && state.Triggers == 6:
		return db.Use(roleAuthoritySchema{})
	default:
		return fmt.Errorf("incomplete role authority schema")
	}
}
