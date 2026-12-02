LOCK TABLE resources, resource_owner_guards IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM resources) OR EXISTS (SELECT 1 FROM resource_owner_guards) THEN
        RAISE EXCEPTION 'resource foundation contains data; refusing rollback';
    END IF;
END $$;

DROP TABLE resources;
DROP TABLE resource_owner_guards;
