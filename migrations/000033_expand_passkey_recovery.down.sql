LOCK TABLE auth_privileged_passkey_recoveries, auth_god_passkey_enrollment_grants IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT FROM auth_privileged_passkey_recoveries) THEN
        RAISE EXCEPTION 'privileged passkey recovery history exists; keep the expanded schema';
    END IF;
END
$$;

DROP FUNCTION identity_approve_recovered_passkey(UUID,UUID,UUID,UUID);
DROP FUNCTION identity_recover_privileged_passkeys(UUID,UUID);
ALTER TABLE auth_god_passkey_enrollment_grants DROP COLUMN recovery_request_id, DROP COLUMN recovery_approved_by;
DROP TABLE auth_privileged_passkey_recoveries;
