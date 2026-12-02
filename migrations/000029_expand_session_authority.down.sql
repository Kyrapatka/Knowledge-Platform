LOCK TABLE users, auth_sessions, auth_refresh_generations IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM users WHERE credential_epoch <> 1)
        OR EXISTS (SELECT 1 FROM auth_sessions WHERE credential_epoch IS NOT NULL)
        OR EXISTS (SELECT 1 FROM auth_refresh_generations) THEN
        RAISE EXCEPTION 'managed identity state exists; keep the expanded schema';
    END IF;
END
$$;

DROP TABLE auth_refresh_generations;
DROP INDEX auth_sessions_managed_account_expiry;

ALTER TABLE auth_sessions
    DROP CONSTRAINT auth_sessions_credential_mode,
    DROP COLUMN absolute_expires_at,
    DROP COLUMN credential_epoch,
    ALTER COLUMN refresh_token_hash SET NOT NULL;

ALTER TABLE users
    DROP CONSTRAINT users_credential_epoch_positive,
    DROP COLUMN credential_epoch;
