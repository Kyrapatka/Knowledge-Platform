LOCK TABLE users IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT FROM users WHERE password_nfc) THEN
        RAISE EXCEPTION 'normalized password state exists; keep the expanded schema';
    END IF;
END
$$;

ALTER TABLE users DROP COLUMN password_nfc;
