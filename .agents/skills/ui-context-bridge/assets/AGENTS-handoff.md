# Additive AGENTS.md section: UI handoff

Merge this section with existing repository instructions; do not replace them. Use only for tasks affecting UI design, donor implementation or production UI transfer.

- Before work, read available `docs/handoff/HANDOFF.md`, canonical ledger or supplied pinned read-only ledger snapshot, and relevant migration plan. Verify repo role, snapshot and scope IDs. If missing/stale, flag and request or reconstruct scoped evidence; do not invent requirements. Use existing repository architecture and instructions.
- In UI-only donor, implement approved UI scope only; do not label mock behavior as real backend. After work, record each acceptance ID, actual files/symbols, test/runtime commands and outcomes, failures and pending items in canonical ledger if authorized; increment revision and preserve prior decisions. New ideas remain proposals. If canonical write unavailable, return evidence report instead.
- In production, preserve real API, data, authorization, persistence and domain logic. Do not edit canonical donor ledger from production or use mock fallback. Return `PRODUCTION_RETURN.md` using supplied template with base revision, input/output versions, per-AC evidence and gaps. Bridge reconciles results into canonical state.
- Run applicable safe checks; distinguish implementation from verification. No unapproved scope changes, commits, pushes, deployments or destructive actions. Never report PASS for unrun checks. Stop on material contract/decision conflict and report exact blocker.
