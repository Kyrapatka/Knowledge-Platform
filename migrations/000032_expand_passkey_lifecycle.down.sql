LOCK TABLE auth_passkey_challenges, auth_passkey_events, auth_god_passkey_enrollment_grants IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM auth_god_passkey_enrollment_grants)
        OR EXISTS (SELECT 1 FROM auth_passkey_events WHERE kind IN ('credential_enrolled','credential_revoked'))
        OR EXISTS (SELECT 1 FROM auth_passkey_challenges WHERE purpose='enroll') THEN
        RAISE EXCEPTION 'passkey lifecycle history exists; keep the expanded schema';
    END IF;
END
$$;

ALTER TABLE auth_passkey_challenges DROP COLUMN operator_request_id;
ALTER TABLE auth_passkey_events DROP COLUMN operator_request_id, DROP CONSTRAINT auth_passkey_events_kind_check;
ALTER TABLE auth_passkey_events
    ADD CONSTRAINT auth_passkey_events_kind_check CHECK (kind IN ('elevation_issued','counter_alert'));
DROP TABLE auth_god_passkey_enrollment_grants;
DROP FUNCTION identity_require_passkey_operator();
