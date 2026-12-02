LOCK TABLE auth_recovery_codes,auth_password_events IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT FROM auth_recovery_codes) OR EXISTS (SELECT FROM auth_password_events) THEN
        RAISE EXCEPTION 'password recovery state exists; keep the expanded schema';
    END IF;
END
$$;

DROP TABLE auth_password_events,auth_recovery_codes;
DROP FUNCTION identity_refuse_password_history_write();
