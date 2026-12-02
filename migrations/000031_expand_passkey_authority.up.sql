ALTER TABLE auth_sessions ADD CONSTRAINT auth_sessions_identity_owner UNIQUE (id, user_id);

CREATE TABLE auth_passkey_credentials (
    id BYTEA PRIMARY KEY CHECK (octet_length(id) BETWEEN 1 AND 1023),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    public_key_fingerprint BYTEA NOT NULL CHECK (octet_length(public_key_fingerprint) = 32),
    record JSONB NOT NULL CHECK (jsonb_typeof(record) = 'object'),
    revision BIGINT NOT NULL DEFAULT 0 CHECK (revision >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_asserted_at TIMESTAMPTZ,
    counter_alert_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    UNIQUE (id, user_id),
    CONSTRAINT auth_passkey_credentials_user_key_fingerprint UNIQUE (user_id, public_key_fingerprint)
);
CREATE INDEX auth_passkey_credentials_active ON auth_passkey_credentials(user_id)
    WHERE revoked_at IS NULL AND counter_alert_at IS NULL;

CREATE TABLE auth_passkey_challenges (
    digest BYTEA PRIMARY KEY CHECK (octet_length(digest) = 32),
    user_id UUID NOT NULL,
    session_id UUID NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('enroll','elevate')),
    credential_epoch BIGINT NOT NULL CHECK (credential_epoch > 0),
    authz_revision BIGINT NOT NULL CHECK (authz_revision >= 0),
    state JSONB NOT NULL CHECK (jsonb_typeof(state) = 'object' AND state->>'challenge' IS NOT DISTINCT FROM ''),
    issued_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > issued_at AND expires_at <= issued_at + INTERVAL '5 minutes'),
    CONSTRAINT auth_passkey_challenge_session_owner_fk
        FOREIGN KEY (session_id, user_id) REFERENCES auth_sessions(id, user_id) ON DELETE CASCADE
);
CREATE INDEX auth_passkey_challenges_user ON auth_passkey_challenges(user_id, expires_at);
CREATE INDEX auth_passkey_challenges_session ON auth_passkey_challenges(session_id);

CREATE TABLE auth_passkey_elevations (
    session_id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    credential_id BYTEA NOT NULL,
    credential_epoch BIGINT NOT NULL CHECK (credential_epoch > 0),
    authz_revision BIGINT NOT NULL CHECK (authz_revision >= 0),
    issued_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > issued_at AND expires_at <= issued_at + INTERVAL '15 minutes'),
    FOREIGN KEY (session_id, user_id) REFERENCES auth_sessions(id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (credential_id, user_id) REFERENCES auth_passkey_credentials(id, user_id) ON DELETE RESTRICT
);
CREATE INDEX auth_passkey_elevations_credential ON auth_passkey_elevations(credential_id);

CREATE TABLE auth_passkey_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    session_id UUID NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('elevation_issued','counter_alert')),
    authz_revision BIGINT NOT NULL CHECK (authz_revision >= 0),
    occurred_at TIMESTAMPTZ NOT NULL
);

REVOKE ALL ON auth_passkey_credentials, auth_passkey_challenges, auth_passkey_elevations, auth_passkey_events FROM PUBLIC;

CREATE FUNCTION identity_refuse_passkey_history_write() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'passkey history is append-only' USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER identity_passkey_history_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON auth_passkey_events
FOR EACH STATEMENT EXECUTE FUNCTION identity_refuse_passkey_history_write();
