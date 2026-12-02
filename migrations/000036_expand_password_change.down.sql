LOCK TABLE auth_password_events IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT FROM auth_password_events WHERE kind='password_changed') THEN
        RAISE EXCEPTION 'password change history exists; keep the expanded schema';
    END IF;
END
$$;

ALTER TABLE auth_password_events
    DROP CONSTRAINT auth_password_events_kind_check,
    DROP CONSTRAINT auth_password_events_session_check,
    ADD CONSTRAINT auth_password_events_kind_check
        CHECK (kind IN ('recovery_codes_replaced','password_reset')),
    ADD CONSTRAINT auth_password_events_check
        CHECK ((session_id IS NOT NULL) = (kind='recovery_codes_replaced'));
