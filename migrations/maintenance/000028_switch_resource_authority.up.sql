-- The migration runner holds its session lock and freezes fixture writers
-- before inspecting version 27 and executing this script in the same transaction.
CREATE TEMP VIEW atlas_r02_legacy AS
    SELECT 'users' AS relation, to_jsonb(u.id) AS payload FROM users u
    UNION ALL SELECT 'folders', to_jsonb(f) - 'resource_kind' FROM folders f
    UNION ALL SELECT 'materials', to_jsonb(m) - 'resource_kind' FROM materials m
    UNION ALL SELECT 'progress', to_jsonb(p) FROM user_material_progress p
    UNION ALL SELECT 'plans', to_jsonb(p) FROM training_plans p
    UNION ALL SELECT 'plan_sources', to_jsonb(p) FROM training_plan_sources p
    UNION ALL SELECT 'sessions', to_jsonb(s) FROM training_sessions s
    UNION ALL SELECT 'events', to_jsonb(e) FROM training_events e
    UNION ALL SELECT 'interview_profiles', to_jsonb(p) FROM interview_question_profiles p;

CREATE TEMP TABLE atlas_r02_before ON COMMIT DROP AS SELECT * FROM pg_temp.atlas_r02_legacy;

INSERT INTO resource_owner_guards(owner_id) SELECT id FROM users;
INSERT INTO resources(id,kind,owner_id,created_at,deleted_at,purged_at)
    SELECT f.id,'folder',f.owner_id,f.created_at,f.deleted_at,NULL::timestamptz FROM folders f
    UNION ALL
    SELECT m.id,'material',f.owner_id,m.created_at,m.deleted_at,NULL::timestamptz FROM materials m JOIN folders f ON f.id=m.folder_id;

DO $$
DECLARE
    registry_matches BOOLEAN;
BEGIN
    WITH legacy AS (
        SELECT f.id,'folder'::text AS kind,f.owner_id,f.created_at,f.deleted_at,NULL::timestamptz AS purged_at FROM folders f
        UNION ALL
        SELECT m.id,'material',f.owner_id,m.created_at,m.deleted_at,NULL FROM materials m JOIN folders f ON f.id=m.folder_id
    ), stored AS (
        SELECT id,kind,owner_id,created_at,deleted_at,purged_at FROM resources
    )
    SELECT NOT EXISTS(SELECT * FROM legacy EXCEPT ALL SELECT * FROM stored)
        AND NOT EXISTS(SELECT * FROM stored EXCEPT ALL SELECT * FROM legacy)
        AND NOT EXISTS(SELECT id FROM users EXCEPT SELECT owner_id FROM resource_owner_guards)
        AND NOT EXISTS(SELECT owner_id FROM resource_owner_guards EXCEPT SELECT id FROM users)
    INTO registry_matches;
    IF NOT registry_matches THEN
        RAISE EXCEPTION 'resource parity mismatch during switch';
    END IF;
END;
$$;

ALTER TABLE folders ADD COLUMN resource_kind TEXT GENERATED ALWAYS AS ('folder'::text) STORED;
ALTER TABLE materials ADD COLUMN resource_kind TEXT GENERATED ALWAYS AS ('material'::text) STORED;

ALTER TABLE folders ADD CONSTRAINT folders_resource_identity_fk
    FOREIGN KEY (id, resource_kind) REFERENCES resources(id, kind) ON DELETE RESTRICT NOT VALID;
ALTER TABLE materials ADD CONSTRAINT materials_resource_identity_fk
    FOREIGN KEY (id, resource_kind) REFERENCES resources(id, kind) ON DELETE RESTRICT NOT VALID;
ALTER TABLE folders VALIDATE CONSTRAINT folders_resource_identity_fk;
ALTER TABLE materials VALIDATE CONSTRAINT materials_resource_identity_fk;

ALTER TABLE resources ADD CONSTRAINT resources_deletion_date_check
    CHECK (deleted_at IS NULL OR deleted_at >= created_at) NOT VALID;
ALTER TABLE resources VALIDATE CONSTRAINT resources_deletion_date_check;

CREATE FUNCTION protect_resource_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'resource identity cannot be deleted' USING ERRCODE = '23514';
    END IF;
    IF (OLD.id, OLD.kind, OLD.created_at) IS DISTINCT FROM (NEW.id, NEW.kind, NEW.created_at)
        OR (NEW.purged_at IS NULL AND OLD.owner_id IS DISTINCT FROM NEW.owner_id)
        OR (OLD.purged_at IS NOT NULL AND OLD IS DISTINCT FROM NEW) THEN
        RAISE EXCEPTION 'resource identity is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER resource_identity_immutable
    BEFORE UPDATE OR DELETE ON resources FOR EACH ROW EXECUTE FUNCTION protect_resource_identity();

CREATE FUNCTION check_resource_domain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    resource_id UUID;
    registry resources%ROWTYPE;
    domain_owner UUID;
    domain_created TIMESTAMPTZ;
    domain_deleted TIMESTAMPTZ;
    parent_deleted TIMESTAMPTZ;
    has_domain BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.id IS DISTINCT FROM NEW.id THEN
        RAISE EXCEPTION 'domain resource identity is immutable' USING ERRCODE = '23514';
    END IF;
    resource_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    SELECT * INTO registry FROM resources WHERE id = resource_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'resource registry row missing' USING ERRCODE = '23514';
    END IF;
    CASE registry.kind
        WHEN 'folder' THEN
            SELECT owner_id, created_at, deleted_at
                INTO domain_owner, domain_created, domain_deleted FROM folders WHERE id = resource_id;
        WHEN 'material' THEN
            SELECT parent.owner_id, m.created_at, m.deleted_at, parent.deleted_at
                INTO domain_owner, domain_created, domain_deleted, parent_deleted
                FROM materials m JOIN resources parent ON parent.id = m.folder_id AND parent.kind = 'folder'
                WHERE m.id = resource_id;
        ELSE
            RAISE EXCEPTION 'resource kind has no domain adapter' USING ERRCODE = '23514';
    END CASE;
    has_domain := FOUND;
    IF registry.purged_at IS NOT NULL THEN
        IF has_domain THEN
            RAISE EXCEPTION 'purged resource still has a domain row' USING ERRCODE = '23514';
        END IF;
        RETURN NULL;
    END IF;
    IF NOT has_domain THEN
        RAISE EXCEPTION 'resource domain row missing' USING ERRCODE = '23514';
    END IF;
    IF (registry.owner_id, registry.created_at, registry.deleted_at)
            IS DISTINCT FROM (domain_owner, domain_created, domain_deleted)
        OR (parent_deleted IS NOT NULL AND domain_deleted IS NULL)
        OR (registry.kind = 'folder' AND registry.deleted_at IS NOT NULL AND EXISTS (
            SELECT 1 FROM materials WHERE folder_id = resource_id AND deleted_at IS NULL
        )) THEN
        RAISE EXCEPTION 'resource owner or lifecycle mismatch' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER resources_domain_consistency
    AFTER INSERT OR UPDATE OF owner_id, deleted_at, purged_at ON resources
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_resource_domain();
CREATE CONSTRAINT TRIGGER folders_domain_consistency
    AFTER INSERT OR UPDATE OF id, owner_id, created_at, deleted_at OR DELETE ON folders
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_resource_domain();
CREATE CONSTRAINT TRIGGER materials_domain_consistency
    AFTER INSERT OR UPDATE OF id, folder_id, created_at, deleted_at OR DELETE ON materials
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_resource_domain();

CREATE FUNCTION check_account_resource_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM resource_owner_guards WHERE owner_id=NEW.id) THEN
        RAISE EXCEPTION 'account resource guard missing' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER account_resource_guard
    AFTER INSERT ON users DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_account_resource_guard();

DO $$
BEGIN
    IF EXISTS(SELECT * FROM pg_temp.atlas_r02_before EXCEPT ALL SELECT * FROM pg_temp.atlas_r02_legacy)
        OR EXISTS(SELECT * FROM pg_temp.atlas_r02_legacy EXCEPT ALL SELECT * FROM pg_temp.atlas_r02_before) THEN
        RAISE EXCEPTION 'legacy row parity mismatch during switch';
    END IF;
END;
$$;

DROP VIEW pg_temp.atlas_r02_legacy;
