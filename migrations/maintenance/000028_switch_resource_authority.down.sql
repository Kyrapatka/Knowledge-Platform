DO $$
BEGIN
    RAISE EXCEPTION 'resource authority has no automatic down; follow the Knowledge Core rollback runbook';
END;
$$;
