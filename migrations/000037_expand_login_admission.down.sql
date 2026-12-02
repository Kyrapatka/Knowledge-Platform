LOCK TABLE auth_login_windows, auth_login_reservations IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM auth_login_windows) THEN
        RAISE EXCEPTION 'login admission contains active history; retain the expanded schema when rolling back the application';
    END IF;
END $$;

DROP TABLE auth_login_reservations;
DROP TABLE auth_login_windows;
