CREATE TABLE auth_login_windows (
    kind SMALLINT NOT NULL CHECK (kind IN (1, 2)),
    digest BYTEA NOT NULL CHECK (octet_length(digest) = 32),
    bucket SMALLINT NOT NULL CHECK (bucket BETWEEN 0 AND 63 AND bucket = get_byte(digest, 0) % 64),
    slot SMALLINT NOT NULL CHECK (slot BETWEEN 1 AND CASE WHEN bucket < 32 THEN 1563 ELSE 1562 END),
    window_ends TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    blocked_until TIMESTAMPTZ,
    failures SMALLINT NOT NULL CHECK (failures BETWEEN 0 AND 11),
    generation BIGINT NOT NULL CHECK (generation >= 0),
    last_failed BIGINT NOT NULL CHECK (last_failed BETWEEN 0 AND generation),
    UNIQUE (kind, digest),
    PRIMARY KEY (bucket, slot)
);

CREATE INDEX auth_login_windows_expiry ON auth_login_windows (bucket, expires_at, slot);
CREATE INDEX auth_login_windows_due ON auth_login_windows (expires_at, bucket, slot);

CREATE TABLE auth_login_reservations (
    kind SMALLINT NOT NULL,
    digest BYTEA NOT NULL,
    attempt_id UUID NOT NULL,
    generation BIGINT NOT NULL CHECK (generation > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (kind, digest, attempt_id),
    FOREIGN KEY (kind, digest) REFERENCES auth_login_windows(kind, digest) ON DELETE CASCADE
);
