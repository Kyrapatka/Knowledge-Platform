CREATE TABLE resource_owner_guards (
    owner_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE resources (
    id UUID PRIMARY KEY,
    kind TEXT NOT NULL CONSTRAINT resources_kind_check
        CHECK (kind IN ('folder', 'material', 'document', 'page', 'block', 'article')),
    owner_id UUID REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    purged_at TIMESTAMPTZ,
    CONSTRAINT resources_identity_kind_key UNIQUE (id, kind),
    CONSTRAINT resources_lifecycle_owner_check CHECK (
        (purged_at IS NULL AND owner_id IS NOT NULL)
        OR (purged_at IS NOT NULL AND owner_id IS NULL AND deleted_at IS NOT NULL)
    ),
    CONSTRAINT resources_purge_order_check CHECK (purged_at IS NULL OR purged_at >= deleted_at)
);

CREATE INDEX resources_owner_kind_idx ON resources(owner_id, kind);
CREATE INDEX resources_trash_idx ON resources(deleted_at)
    WHERE deleted_at IS NOT NULL AND purged_at IS NULL;
