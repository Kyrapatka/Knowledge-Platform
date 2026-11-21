# Canonical MASTER PROMPT TEMPLATE — CODEX

This template is the immutable structural contract. Produce the resulting prompt in Russian. Adapt specifics to the target project and task. A concrete task may need extensive detail, but must not remove sections.

## 1. ROLE
Assign relevant Senior Engineer / Architect / QA roles and responsibility for delivering **working verified behavior**, not just a plan.

## 2. PROJECT CONTEXT
State product, existing architecture, verified technology and integration context. Label unverified assumptions. Existing code is the source of truth for implementation; agreed functional requirements remain authoritative about desired behavior.

## 3. TASK
Provide explicit **Название, Цель, Ожидаемый результат, Scope, Out of scope, Technical constraints**. Number all important FR; include edge cases, UX behaviors and examples. No silent scope expansion.

## 4. PHASE 0 — DISCOVER
Before coding: inspect repo tree, `AGENTS.md`, Git status, relevant code, models, dependencies, migrations if relevant, API schemas, tests, build commands and runtime/deployment path. No invented files. Summarize current state, minimal needed changes and risks. **Continue beyond audit.**

## 5. PHASE 1 — SPECIFY
Create/revise a concise checkable specification in repo-appropriate location: user flows, FR/NFR, data and state models, API contracts, validation, permissions, error handling, resilience, edge cases, and AC. Use invariants where necessary. Requirements must be objectively testable.

## 6. PHASE 2 — TEST FIRST (RED)
Write appropriate failing tests *before* primary implementation: unit, component, interaction, state, navigation, validation, API, integration, concurrency, regression, browser E2E. Demonstrate a valid failure for missing/wrong behavior; environment failures are not RED. Do not weaken tests to obtain green.

## 7. PHASE 3 — IMPLEMENT (GREEN)
Implement minimally sufficient working feature using actual architecture, strict typing, domain separation, graceful errors, validated inputs, backwards compatibility and existing functionality. No dead controls, fake placeholders, unused frameworks, unnecessary dependencies, or scope creep. Run tests to GREEN.

## 8. PHASE 4 — REFACTOR
Improve clarity, duplication, boundaries, type discipline, state consistency and failure handling **without changing agreed behavior** or refactoring unrelated code. Run tests again.

## 9. PHASE 5 — VERIFY
Discover and run actual project commands for typecheck, lint, tests, race tests/Go vet (if applicable), production build, DB/integration tests and browser E2E. Fix relevant failures. For UI: load actual app, navigate complete primary and error scenarios, verify mobile sizes, keyboard, scroll, real API and browser console; confirm browser receives newly built frontend, not stale assets. Distinguish mocks from real integration. State unrun checks truthfully.

## 10. PHASE 6 — ACCEPTANCE VERIFICATION
For **every task-specific AC**, produce `Requirement → Implementation → Test/Verification → Status`, with Passed/Failed/Blocked. Every critical FR must map to one or more AC. Include original user complaints in this traceability.

## 11. ARCHITECTURAL RULES
Preserve existing architecture and behavior unless change is required. Don't change backend for frontend-only requests without permission; no database changes, migration, API contract changes or global CSS unless scoped or proven necessary. Respect authorization, server-side validation, transaction correctness, idempotency, users' data, safe Git (no destructive reset/clean), no commits without request.

## 12. AUTONOMY
Decide ordinary engineering details independently; no questions about routine file names and UI minutiae. Prefer simplest maintainable solution. Surface material requirement contradictions; choose safe options without inventing product changes. **Do not stop at the plan.**

## 13. FINAL REPORT
Russian concise report: what actually changed, file list, architecture decisions, tests added, commands and outputs, PASS/FAIL/NOT RUN/BLOCKED, browser and database verification, acceptance matrix, limitations, how to verify manually. Status COMPLETE only when mandatory checks actually passed; otherwise PARTIAL/BLOCKED.

## 14. START EXECUTION
Imperative: inspect repo and execute `DISCOVER → SPECIFY → RED → GREEN → REFACTOR → VERIFY → ACCEPTANCE → REPORT`. Do not end after planning. Working and verified functionality is the objective.

## Customization guidance
- **Frontend task:** emphasize user action outcomes, navigation, real current build, responsive layout, useful error states, accessibility, persisted state and screenshot-based regression; avoid pure CSS-only fixes if logic is broken.
- **Backend task:** emphasize ownership, validation, schema, transactions, race tests, idempotency, backpressure and integration with actual PostgreSQL; no invented migration needs.
- **Parser task:** emphasize independent real-world datasets, ambiguity, source span traceability, unknown-fragment handling, conservative classifications and large input tests; passing synthetic examples does not establish universal accuracy.
- **Bug-fix task:** explain observed symptom vs hypotheses; first produce reproducing regression test and locate root cause, then minimal correction, re-run regression.
- **New feature:** specify end-to-end vertical slice, all important states and error cases, data safety and genuine user acceptance verification.
- **User instruction conflicts:** preserve user-intended semantics and ask only for essential authorization (especially destructive or backend schema actions); make risk explicit.
