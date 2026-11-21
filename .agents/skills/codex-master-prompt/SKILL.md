---
name: codex-master-prompt
description: Create or revise production-ready Codex master prompts and implementation specifications using the user's fixed 14-section DISCOVER→SPECIFY→RED→GREEN→REFACTOR→VERIFY→ACCEPTANCE→REPORT framework. Use when asked to write a Codex task prompt, master prompt, implementation brief, bug-fix prompt, frontend redesign prompt, or to adapt an existing prompt for Knowledge Platform or another repository. Preserve architectural constraints, test-first workflow, browser verification and explicit acceptance evidence. Do not use to implement code unless implementation is separately requested.
---

# Codex Master Prompt Generator

Produce a complete, ready-to-paste **Russian-language** Codex execution prompt, not generic recommendations. Preserve the canonical 14-section skeleton in `references/master-template.md` and adjust *requirements*, not the methodology. Read the entire reference before drafting.

## Workflow

1. **Resolve the requested task and scope.** Use current conversation, agreed decisions, screenshots, logs, and attached source material. Never ask the user to repeat already supplied requirements. If a critical fact is missing, use a labeled assumption only when safe; otherwise ask one essential question. Do not silently invent product decisions.
2. **Ground the repository context.** If repo or files are available, inspect relevant components, schemas, tests, contracts, frontend build/deploy configuration and `AGENTS.md` where accessible. Cite actual file paths in the resulting prompt only if verified. Without repo access, make all paths illustrative and explicitly instruct Codex to discover actual paths before coding. Do not describe a hypothesis as a confirmed defect.
3. **Extract all explicit agreements.** Turn user-reported bugs, UX feedback, edge cases and preservation requirements into numbered FR/NFR and testable AC. Keep `Scope`, `Out of scope`, known invariants and compatibility requirements distinct. Avoid adding unrelated features.
4. **Write using all 14 sections, in order.** Refer to `references/master-template.md`. Preserve the canonical phases, test-first discipline, autonomy, Git safety, verification and report; vary their implementation detail to match backend / frontend / parser / infra / bug fix. Keep task-specific AC in section 10. Make instructions executable rather than abstract.
5. **Make verification behavior-based.** For UI, require actual running-app desktop/mobile checks and verify the served frontend bundle is current (build + cache + server path). For backend, require database integration, atomicity, auth and concurrency verification where relevant. For stateful imports, distinguish client draft from immutable server command; require stale-response and reload tests. Checks not executable must be `NOT RUN` or `BLOCKED`, never claimed `PASS`.
6. **Audit the drafted prompt.** Check 14 headings, all agreed requirements, zero contradictory requirements, safe handling of destructive steps, real observability and acceptance coverage. For broad tasks, include priorities P0/P1 and user-facing end-to-end paths; for narrow fixes, avoid unrelated redesign. Do not demand blind refactoring or needless frameworks.
7. **Deliver** the full prompt, optionally as an `.md` file when requested or valuable. Summarize substantive assumptions in 1–3 sentences outside the prompt; avoid unrequested essays. If the task is only asking for a prompt, do not run implementation or claim tests were executed.

## Non-negotiable decisions from previous Quick Import work

- Code existing in the repository is **not** evidence of a working feature. A changed source tree can still serve an old `web/dist`; insist on deployed-bundle/served-page verification, especially when screenshots show old UI.
- A passing unit test cannot prove usability, browser behavior, PostgreSQL integration or production correctness. Separate `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`.
- No cosmetic-only completion when reported issue is an actual user-flow bug: ensure navigation works, key buttons are reachable, error details are actionable and draft state is preserved.
- Do not make irreversible or destructive assumptions. For `Start again`, restarting a local draft is distinct from canceling an already-committed server import. Clearly warn on unknown outcomes, preserve server data and use a fresh command identifier.
- Do not treat a large task as a demand for unrelated architecture rewrites. Reuse established domain services, schemas, parsers and tests when appropriate.
- TDD is mandatory as a disciplined sequence; environment failures do not qualify as RED. If true RED can't be demonstrated safely, explain why and use an equivalent regression test.
- No invented screenshots, tested results, paths, APIs, performance numbers, or assertions of completeness.

## Specific contexts

For Knowledge Platform, use `references/knowledge-platform.md` for a **provisional orientation**, then defer to actual current repository state and user specifications.

For all task types, use `references/master-template.md` as the canonical structural contract. Keep its 14 headings and critical methodology. Expand details only when directly relevant.
