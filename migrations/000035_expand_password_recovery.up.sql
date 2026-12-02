CREATE TABLE auth_recovery_codes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot SMALLINT NOT NULL CHECK (slot BETWEEN 1 AND 8),
    digest BYTEA NOT NULL UNIQUE CHECK (octet_length(digest)=32),
    issued_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, slot)
);

CREATE TABLE auth_password_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    session_id UUID,
    kind TEXT NOT NULL CHECK (kind IN ('recovery_codes_replaced','password_reset')),
    credential_epoch BIGINT NOT NULL CHECK (credential_epoch>0),
    occurred_at TIMESTAMPTZ NOT NULL,
    CHECK ((session_id IS NOT NULL) = (kind='recovery_codes_replaced'))
);
CREATE INDEX auth_password_events_owner_time ON auth_password_events(user_id, occurred_at, id);

REVOKE ALL ON auth_recovery_codes,auth_password_events FROM PUBLIC;

CREATE FUNCTION identity_refuse_password_history_write() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog,pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'password history is append-only' USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER identity_password_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON auth_password_events
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_password_history_write();
