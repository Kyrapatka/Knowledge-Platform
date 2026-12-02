LOCK TABLE role_admin_guard, users, user_roles, role_audit_events IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM user_roles) OR EXISTS (SELECT 1 FROM role_audit_events)
        OR EXISTS (SELECT 1 FROM users WHERE authz_revision <> 0) THEN
        RAISE EXCEPTION 'role authority state exists; keep the expanded schema';
    END IF;
END
$$;

DROP TRIGGER identity_account_status_guard ON users;
DROP TRIGGER identity_account_role_admin_lock ON users;
DROP TABLE user_roles, role_audit_events, role_admin_guard;
DROP FUNCTION identity_guard_account_status();
DROP FUNCTION identity_lock_role_admin();
DROP FUNCTION identity_record_role_assignment();
DROP FUNCTION identity_refuse_role_history_write();
ALTER TABLE users DROP COLUMN authz_revision;
