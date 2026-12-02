LOCK TABLE auth_sessions, auth_passkey_credentials, auth_passkey_challenges, auth_passkey_elevations, auth_passkey_events
    IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM auth_passkey_credentials) OR EXISTS (SELECT 1 FROM auth_passkey_challenges)
        OR EXISTS (SELECT 1 FROM auth_passkey_elevations) OR EXISTS (SELECT 1 FROM auth_passkey_events) THEN
        RAISE EXCEPTION 'WebAuthn authority state exists; keep the expanded schema';
    END IF;
END
$$;

DROP TABLE auth_passkey_events, auth_passkey_elevations, auth_passkey_challenges, auth_passkey_credentials;
DROP FUNCTION identity_refuse_passkey_history_write();
ALTER TABLE auth_sessions DROP CONSTRAINT auth_sessions_identity_owner;
