ALTER TABLE users
    ADD COLUMN credential_epoch BIGINT NOT NULL DEFAULT 1,
    ADD CONSTRAINT users_credential_epoch_positive CHECK (credential_epoch > 0);

ALTER TABLE auth_sessions
    ALTER COLUMN refresh_token_hash DROP NOT NULL,
    ADD COLUMN credential_epoch BIGINT,
    ADD COLUMN absolute_expires_at TIMESTAMPTZ,
    ADD CONSTRAINT auth_sessions_credential_mode CHECK (
        (credential_epoch IS NULL AND absolute_expires_at IS NULL AND refresh_token_hash IS NOT NULL)
        OR (
            credential_epoch IS NOT NULL AND credential_epoch > 0
            AND absolute_expires_at IS NOT NULL AND refresh_token_hash IS NULL
            AND absolute_expires_at <= created_at + INTERVAL '168 hours'
            AND expires_at <= absolute_expires_at
            AND expires_at <= last_used_at + INTERVAL '12 hours'
            AND last_used_at < expires_at
        )
    );

CREATE INDEX auth_sessions_managed_account_expiry
    ON auth_sessions (user_id, expires_at)
    WHERE credential_epoch IS NOT NULL AND revoked_at IS NULL;

CREATE TABLE auth_refresh_generations (
    session_id UUID NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
    generation INTEGER NOT NULL CHECK (generation BETWEEN 1 AND 1000),
    digest BYTEA NOT NULL UNIQUE CHECK (octet_length(digest) = 32),
    issued_at TIMESTAMPTZ NOT NULL,
    spent_at TIMESTAMPTZ CHECK (spent_at >= issued_at),
    PRIMARY KEY (session_id, generation)
);

CREATE UNIQUE INDEX auth_refresh_one_current_generation
    ON auth_refresh_generations (session_id) WHERE spent_at IS NULL;
