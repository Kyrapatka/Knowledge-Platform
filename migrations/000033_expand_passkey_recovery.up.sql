CREATE TABLE auth_privileged_passkey_recoveries (
    request_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    credential_epoch BIGINT NOT NULL CHECK (credential_epoch > 1),
    authz_revision BIGINT NOT NULL CHECK (authz_revision > 0),
    occurred_at TIMESTAMPTZ NOT NULL,
    operator_name NAME NOT NULL,
    UNIQUE (user_id, credential_epoch),
    UNIQUE (request_id, user_id, credential_epoch, authz_revision)
);
REVOKE ALL ON auth_privileged_passkey_recoveries FROM PUBLIC;

CREATE TRIGGER identity_passkey_recovery_owner BEFORE INSERT ON auth_privileged_passkey_recoveries
FOR EACH STATEMENT EXECUTE FUNCTION identity_require_passkey_operator();
CREATE TRIGGER identity_passkey_recovery_history BEFORE UPDATE OR DELETE OR TRUNCATE ON auth_privileged_passkey_recoveries
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_passkey_history_write();

-- Keep the original table and challenge/audit references for schema 32 readers.
-- A grant without a recovery request is the original first-key God approval.
ALTER TABLE auth_god_passkey_enrollment_grants ADD COLUMN recovery_request_id UUID,
    ADD COLUMN recovery_approved_by NAME,
    ADD CONSTRAINT auth_passkey_grant_recovery_operator CHECK ((recovery_request_id IS NULL) = (recovery_approved_by IS NULL)),
    ADD CONSTRAINT auth_passkey_grant_recovery_fk
        FOREIGN KEY (recovery_request_id, user_id, credential_epoch, authz_revision)
        REFERENCES auth_privileged_passkey_recoveries(request_id, user_id, credential_epoch, authz_revision)
        ON DELETE RESTRICT;

CREATE FUNCTION identity_recover_privileged_passkeys(account_id UUID, recovery_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp SET lock_timeout TO '1s' AS $$
DECLARE prior_account UUID; next_epoch BIGINT; next_revision BIGINT; decision TIMESTAMPTZ;
BEGIN
    IF account_id IS NULL OR recovery_id IS NULL
       OR '00000000-0000-0000-0000-000000000000' IN (account_id, recovery_id) THEN
        RAISE EXCEPTION 'recovery requires exact nonzero UUIDs' USING ERRCODE = '22023';
    END IF;

    SELECT u.credential_epoch + 1, u.authz_revision + 1 INTO next_epoch, next_revision
    FROM users u WHERE u.id=account_id FOR UPDATE;
    SELECT r.user_id INTO prior_account FROM auth_privileged_passkey_recoveries r WHERE r.request_id=recovery_id;
    IF FOUND THEN
        IF prior_account <> account_id THEN
            RAISE EXCEPTION 'recovery request UUID belongs to another operation' USING ERRCODE = '23505';
        END IF;
        RETURN;
    END IF;
    IF next_epoch IS NULL
        OR NOT EXISTS (SELECT FROM users u WHERE u.id=account_id AND u.status='active')
        OR NOT EXISTS (SELECT FROM user_roles r WHERE r.user_id=account_id AND r.role IN ('god','admin','moderator','trusted_author'))
        OR NOT EXISTS (SELECT FROM auth_passkey_credentials k WHERE k.user_id=account_id) THEN
        RAISE EXCEPTION 'account is unavailable for privileged passkey recovery' USING ERRCODE = '22023';
    END IF;

    PERFORM id FROM auth_sessions WHERE user_id=account_id AND revoked_at IS NULL ORDER BY id FOR UPDATE;
    decision := clock_timestamp();
    UPDATE users SET credential_epoch=next_epoch, authz_revision=next_revision WHERE id=account_id;
    UPDATE auth_sessions SET revoked_at=GREATEST(decision,created_at) WHERE user_id=account_id AND revoked_at IS NULL;
    DELETE FROM auth_passkey_elevations WHERE user_id=account_id;
    DELETE FROM auth_passkey_challenges WHERE user_id=account_id;
    UPDATE auth_passkey_credentials SET revoked_at=decision, revision=revision+1
        WHERE user_id=account_id AND revoked_at IS NULL;
    INSERT INTO auth_privileged_passkey_recoveries
        (request_id,user_id,credential_epoch,authz_revision,occurred_at,operator_name)
        VALUES (recovery_id,account_id,next_epoch,next_revision,decision,session_user);
END
$$;

CREATE FUNCTION identity_approve_recovered_passkey(account_id UUID, recovered_session UUID, approval_id UUID, recovery_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, pg_temp SET lock_timeout TO '1s' AS $$
DECLARE current_epoch BIGINT; current_revision BIGINT; prior_approval RECORD; decision TIMESTAMPTZ;
BEGIN
    IF account_id IS NULL OR recovered_session IS NULL OR approval_id IS NULL OR recovery_id IS NULL
        OR '00000000-0000-0000-0000-000000000000' IN (account_id,recovered_session,approval_id,recovery_id) THEN
        RAISE EXCEPTION 'recovery approval requires exact nonzero UUIDs' USING ERRCODE = '22023';
    END IF;

    SELECT u.credential_epoch,u.authz_revision INTO current_epoch,current_revision FROM users u
        WHERE u.id=account_id FOR UPDATE;
    SELECT g.user_id,g.session_id,g.recovery_request_id INTO prior_approval
        FROM auth_god_passkey_enrollment_grants g WHERE g.request_id=approval_id;
    IF FOUND THEN
        IF prior_approval.user_id <> account_id OR prior_approval.session_id <> recovered_session
            OR prior_approval.recovery_request_id IS DISTINCT FROM recovery_id THEN
            RAISE EXCEPTION 'recovery approval request UUID belongs to another operation' USING ERRCODE = '23505';
        END IF;
        RETURN;
    END IF;
    PERFORM id FROM auth_sessions WHERE id=recovered_session AND user_id=account_id FOR SHARE;
    decision := clock_timestamp();
    IF NOT EXISTS (
        SELECT FROM auth_sessions s JOIN auth_privileged_passkey_recoveries r ON r.user_id=s.user_id
        WHERE r.request_id=recovery_id AND r.credential_epoch=current_epoch AND r.authz_revision=current_revision
            AND s.id=recovered_session AND s.user_id=account_id AND s.credential_epoch=current_epoch
            AND s.created_at>=r.occurred_at AND s.revoked_at IS NULL AND s.expires_at>decision
    )
        OR NOT EXISTS (SELECT FROM users u WHERE u.id=account_id AND u.status='active')
        OR NOT EXISTS (SELECT FROM user_roles r WHERE r.user_id=account_id AND r.role IN ('god','admin','moderator','trusted_author'))
        OR EXISTS (SELECT FROM auth_passkey_credentials k WHERE k.user_id=account_id AND k.revoked_at IS NULL) THEN
        RAISE EXCEPTION 'session is unavailable for privileged passkey recovery approval' USING ERRCODE = '22023';
    END IF;
    INSERT INTO auth_god_passkey_enrollment_grants
        (request_id,user_id,session_id,credential_epoch,authz_revision,issued_at,expires_at,recovery_request_id,recovery_approved_by)
        VALUES (approval_id,account_id,recovered_session,current_epoch,current_revision,decision,decision+INTERVAL '5 minutes',recovery_id,session_user);
END
$$;

REVOKE ALL ON FUNCTION identity_recover_privileged_passkeys(UUID,UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION identity_approve_recovered_passkey(UUID,UUID,UUID,UUID) FROM PUBLIC;

DO $$
DECLARE identity_schema constant NAME := current_schema();
BEGIN
    EXECUTE format('ALTER FUNCTION %I.identity_recover_privileged_passkeys(UUID,UUID) SET search_path TO pg_catalog,%I,pg_temp',
        identity_schema,identity_schema);
    EXECUTE format('ALTER FUNCTION %I.identity_approve_recovered_passkey(UUID,UUID,UUID,UUID) SET search_path TO pg_catalog,%I,pg_temp',
        identity_schema,identity_schema);
END
$$;
