ALTER TABLE users
    ADD COLUMN authz_revision BIGINT NOT NULL DEFAULT 0,
    ADD CONSTRAINT users_authz_revision_nonnegative CHECK (authz_revision >= 0);

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role TEXT NOT NULL CHECK (role IN ('author','trusted_author','moderator','admin','god')),
    granted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    granted_by UUID,
    PRIMARY KEY (user_id, role)
);

CREATE INDEX user_roles_role_user_idx ON user_roles (role, user_id);
CREATE UNIQUE INDEX user_roles_single_god_idx ON user_roles (role) WHERE role = 'god';

CREATE TABLE role_admin_guard (
    singleton BOOLEAN PRIMARY KEY CHECK (singleton),
    generation BIGINT NOT NULL DEFAULT 0 CHECK (generation >= 0)
);
INSERT INTO role_admin_guard (singleton) VALUES (TRUE);

CREATE TABLE role_audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL,
    actor_id UUID,
    target_id UUID NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('grant','revoke')),
    role TEXT NOT NULL CHECK (role IN ('author','trusted_author','moderator','admin','god')),
    reason_code TEXT NOT NULL CHECK (reason_code IN ('bootstrap','recovery','role_change')),
    before_revision BIGINT NOT NULL CHECK (before_revision >= 0),
    after_revision BIGINT NOT NULL CHECK (after_revision = before_revision + 1),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (request_id, target_id, operation, role)
);

REVOKE ALL ON user_roles, role_admin_guard, role_audit_events FROM PUBLIC;

CREATE FUNCTION identity_lock_role_admin() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
DECLARE affected BIGINT;
BEGIN
    EXECUTE format('UPDATE %I.role_admin_guard SET generation=generation+1 WHERE singleton', TG_TABLE_SCHEMA);
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 1 THEN
        RAISE EXCEPTION 'role administration guard unavailable';
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER identity_role_admin_lock BEFORE INSERT OR DELETE OR UPDATE ON user_roles
FOR EACH STATEMENT EXECUTE FUNCTION identity_lock_role_admin();

CREATE TRIGGER identity_account_role_admin_lock BEFORE UPDATE OF status ON users
FOR EACH STATEMENT EXECUTE FUNCTION identity_lock_role_admin();

CREATE FUNCTION identity_guard_account_status() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
DECLARE remains BOOLEAN; privileged BOOLEAN;
BEGIN
    IF OLD.status = 'active' AND NEW.status <> 'active' THEN
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.user_roles WHERE user_id=$1 AND role=''god'')', TG_TABLE_SCHEMA)
            INTO privileged USING OLD.id;
        IF privileged THEN
            RAISE EXCEPTION 'operator recovery is required for the platform owner' USING ERRCODE = '23514';
        END IF;
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.user_roles WHERE user_id=$1 AND role=''admin'')', TG_TABLE_SCHEMA)
            INTO privileged USING OLD.id;
        IF privileged THEN
            EXECUTE format('SELECT EXISTS (SELECT FROM %I.user_roles r JOIN %I.users u ON u.id=r.user_id
                WHERE r.role=''admin'' AND u.status=''active'' AND u.id<>$1)', TG_TABLE_SCHEMA, TG_TABLE_SCHEMA)
                INTO remains USING OLD.id;
            IF NOT remains THEN
                RAISE EXCEPTION 'last active administrator is protected' USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;
    NEW.authz_revision := OLD.authz_revision + 1;
    RETURN NEW;
END
$$;

CREATE TRIGGER identity_account_status_guard BEFORE UPDATE OF status ON users
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION identity_guard_account_status();

CREATE FUNCTION identity_record_role_assignment() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
DECLARE
    request UUID := nullif(current_setting('kp.role_request_id', true), '')::UUID;
    actor UUID := nullif(current_setting('kp.role_actor_id', true), '')::UUID;
    reason TEXT := nullif(current_setting('kp.role_reason', true), '');
    target UUID; assigned_role TEXT; action TEXT; revision BIGINT; account_status TEXT;
    remains BOOLEAN; actor_can_manage BOOLEAN; target_is_god BOOLEAN;
BEGIN
    IF current_user <> (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid=TG_RELID) OR TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'role assignment requires the controlled writer' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'INSERT' THEN
        target := NEW.user_id; assigned_role := NEW.role; action := 'grant';
    ELSE
        target := OLD.user_id; assigned_role := OLD.role; action := 'revoke';
    END IF;
    IF request IS NULL OR reason IS NULL OR reason NOT IN ('bootstrap','recovery','role_change')
        OR (reason IN ('bootstrap','recovery') AND actor IS NOT NULL)
        OR (reason = 'bootstrap' AND (action <> 'grant' OR assigned_role NOT IN ('admin','god')))
        OR (reason = 'role_change' AND (actor IS NULL OR assigned_role = 'god' OR (actor = target AND action = 'grant'))) THEN
        RAISE EXCEPTION 'role assignment requires audited authority' USING ERRCODE = '42501';
    END IF;
    IF action = 'grant' THEN
        IF NEW.granted_by IS DISTINCT FROM actor THEN
            RAISE EXCEPTION 'granting account must match the audited actor' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF reason = 'role_change' THEN
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.users u WHERE u.id=$1 AND u.status=''active''
            AND ($3 OR EXISTS (SELECT FROM %I.user_roles r WHERE r.user_id=u.id AND r.role IN (''admin'',''god'')))),
            EXISTS (SELECT FROM %I.user_roles WHERE user_id=$2 AND role=''god'')',
            TG_TABLE_SCHEMA, TG_TABLE_SCHEMA, TG_TABLE_SCHEMA)
            INTO actor_can_manage, target_is_god USING actor, target,
                actor = target AND action = 'revoke' AND assigned_role = 'admin';
        IF NOT actor_can_manage OR (target_is_god AND actor <> target) THEN
            RAISE EXCEPTION 'current role administration is forbidden' USING ERRCODE = '42501';
        END IF;
    END IF;

    EXECUTE format('UPDATE %I.users SET authz_revision=authz_revision+1 WHERE id=$1 RETURNING authz_revision,status', TG_TABLE_SCHEMA)
        INTO revision, account_status USING target;
    IF revision IS NULL OR (action = 'grant' AND account_status <> 'active') THEN
        RAISE EXCEPTION 'role target must be an active account' USING ERRCODE = '23514';
    END IF;
    IF action = 'revoke' AND assigned_role = 'admin' AND account_status = 'active' THEN
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.user_roles r JOIN %I.users u ON u.id=r.user_id
            WHERE r.role=''admin'' AND u.status=''active'' AND u.id<>$1)', TG_TABLE_SCHEMA, TG_TABLE_SCHEMA)
            INTO remains USING target;
        IF NOT remains THEN
            RAISE EXCEPTION 'last active administrator is protected' USING ERRCODE = '23514';
        END IF;
    END IF;
    EXECUTE format('INSERT INTO %I.role_audit_events
        (request_id, actor_id, target_id, operation, role, reason_code, before_revision, after_revision)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', TG_TABLE_SCHEMA)
        USING request, actor, target, action, assigned_role, reason, revision - 1, revision;
    RETURN NULL;
END
$$;

CREATE TRIGGER identity_role_audit AFTER INSERT OR DELETE OR UPDATE ON user_roles
FOR EACH ROW EXECUTE FUNCTION identity_record_role_assignment();

CREATE FUNCTION identity_refuse_role_history_write() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'role history is append-only' USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER identity_role_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON role_audit_events
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_role_history_write();

CREATE TRIGGER identity_role_no_truncate BEFORE TRUNCATE ON user_roles
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_role_history_write();
