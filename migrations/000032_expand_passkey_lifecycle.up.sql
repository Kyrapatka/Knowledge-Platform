CREATE TABLE auth_god_passkey_enrollment_grants (
    request_id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    session_id UUID NOT NULL,
    credential_epoch BIGINT NOT NULL CHECK (credential_epoch > 0),
    authz_revision BIGINT NOT NULL CHECK (authz_revision >= 0),
    issued_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > issued_at AND expires_at <= issued_at + INTERVAL '5 minutes')
);
CREATE INDEX auth_god_passkey_enrollment_grants_session ON auth_god_passkey_enrollment_grants(user_id, session_id, expires_at);
REVOKE ALL ON auth_god_passkey_enrollment_grants FROM PUBLIC;

CREATE FUNCTION identity_require_passkey_operator() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
BEGIN
    IF current_user <> (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid=TG_RELID) THEN
        RAISE EXCEPTION 'passkey approval requires the operator' USING ERRCODE = '42501';
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER identity_passkey_approval_owner BEFORE INSERT ON auth_god_passkey_enrollment_grants
FOR EACH STATEMENT EXECUTE FUNCTION identity_require_passkey_operator();
CREATE TRIGGER identity_passkey_approval_history BEFORE UPDATE OR DELETE OR TRUNCATE ON auth_god_passkey_enrollment_grants
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_passkey_history_write();

ALTER TABLE auth_passkey_challenges
    ADD COLUMN operator_request_id UUID REFERENCES auth_god_passkey_enrollment_grants(request_id) ON DELETE RESTRICT,
    ADD CONSTRAINT auth_passkey_challenges_approval_purpose CHECK (operator_request_id IS NULL OR purpose='enroll');

ALTER TABLE auth_passkey_events DROP CONSTRAINT auth_passkey_events_kind_check;
ALTER TABLE auth_passkey_events
    ADD COLUMN operator_request_id UUID UNIQUE REFERENCES auth_god_passkey_enrollment_grants(request_id) ON DELETE RESTRICT,
    ADD CONSTRAINT auth_passkey_events_kind_check CHECK (kind IN ('elevation_issued','counter_alert','credential_enrolled','credential_revoked')),
    ADD CONSTRAINT auth_passkey_events_approval_kind CHECK (operator_request_id IS NULL OR kind='credential_enrolled');
