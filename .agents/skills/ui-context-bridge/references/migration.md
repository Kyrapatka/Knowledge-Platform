# Compatibility and migration planning

## Choose strategy by behavior, not filenames
- DIRECT_PORT: approved visual/presentation components with inspected compatible dependencies and no inappropriate mock state.
- ADAPT: UI/component interaction retained, wired to actual production state, API, permissions and error contract.
- REIMPLEMENT: behavior rebuilt around existing architecture; specify why copying fails. If donor is not ready, require explicit production-first decision.
- KEEP_PRODUCTION: retain actual algorithms, auth, persistence or other contracts; map intended visual changes separately.
- DONOR_ONLY: development preview, fake data, debug/test UI, or explicit scope exclusion; document reason.
- NO_ACTION: existing production behavior meets current acceptance; evidence required.
- BLOCKED: incompatible contracts, unclear approval, missing critical evidence, unresolved dependencies/security. Never fabricate API or schema to unblock.

## Plan
Pin both source snapshots, canonical ledger revision, active decision IDs and exact feature/criterion scope. Assess actual production dependencies and constraints: component APIs, routing/state, API data shape, loading/error/empty states, authorization, transactions/data writes, responsive behavior, keyboard/touch, motion/reduced motion, theme and build/dependency constraints. Check donor implementation and verification; missing tests are a blocker for verified-ready status, not for drafting a clearly provisional plan. Avoid mock fallback or silently modifying backend rules. Document known production functionality to preserve, including training pool/interval algorithms if relevant, using actual source as authority.

Build dependency-ordered vertical slices (foundations only when necessary, then coherent user flows with real integration and tests). Every slice has ID, linked feature/AC IDs, source path/symbol, target path/symbol or explicit discovery gap, implementation strategy, dependencies, invariants, test-first cases, validation commands/scenarios, rollback/isolation approach and acceptance. Separate ready work from provisional and blocked work; no dependency cycle or duplicate scope. Use existing Migration Architect stage 3 for deep plans; if not available, provide minimum scoped evidence and label limitations. Do not write actual code. For a requested full handoff deliver plan plus prompt (see handoff); if necessary evidence absent, give partial plan with exact blockers and tell Codex to stop on missing critical contracts rather than invent them.
