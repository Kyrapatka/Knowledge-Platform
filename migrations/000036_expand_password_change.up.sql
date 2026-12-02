ALTER TABLE auth_password_events
    DROP CONSTRAINT auth_password_events_kind_check,
    DROP CONSTRAINT auth_password_events_check,
    ADD CONSTRAINT auth_password_events_kind_check
        CHECK (kind IN ('recovery_codes_replaced','password_reset','password_changed')),
    ADD CONSTRAINT auth_password_events_session_check
        CHECK ((session_id IS NOT NULL) = (kind IN ('recovery_codes_replaced','password_changed')));
