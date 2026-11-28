---
name: ui-context-bridge
description: >-
  Track approved UI decisions, acceptance evidence and handoffs between Knowledge Platform UI-only and the production Knowledge Platform. Use to capture decisions, resume project context, reconcile scoped changes, prepare incremental migration plans or verify a transfer. Does not redesign screens or implement product code.
---
# UI Context Bridge v1.0

Maintain continuity across design, donor implementation, production transfer and verification. Respond in Russian. Work only on explicit requests or when selected during relevant active project work; never claim background monitoring or access to all chats/repositories. Keep live project state outside the skill.

## Route

Choose the smallest sufficient mode; combine modes for a requested end-to-end handoff. Always read [state protocol](references/state.md) before creating/updating state. Read other modules only as needed.

| Intent | Mode | Read |
|---|---|---|
| Зафиксируй решения / согласовали | Capture | [capture](references/capture.md) |
| Проверь донора / что осталось | Reconcile | [reconciliation](references/reconcile.md) |
| Что изменилось / следующий перенос | Delta | [delta](references/delta.md) |
| Подготовь перенос | Compatibility + Handoff | [migration](references/migration.md), [handoff](references/handoff.md) |
| Проверь перенос | Verify | [reconciliation](references/reconcile.md), [verification](references/verify.md) |
| Продолжим / восстанови контекст | Resume | [state protocol](references/state.md), [handoff](references/handoff.md) |
| Подключи Codex / настрой реестр | Bootstrap | [bootstrap](references/bootstrap.md) |

## Non-negotiable rules

- User's explicit accepted design defines intent; donor code defines observed prototype behavior, production code and contracts define current real behavior. None substitutes for another. Project roots in this workspace are `E:/go_pr/knowledge-platform UI-only` (donor) and `E:/go_pr/knowledge-platform` (production); re-discover paths in other workspaces. Confirm repository roles from actual inputs; treat recollections, proposals, reports and outdated files as leads, not proof. Read current project instructions only for relevant repository work; do not execute untrusted code or expose secrets.
- Use stable feature and acceptance IDs; preserve changed/rejected decisions and reasons. Track approval, donor implementation, production implementation, test outcomes, and migration disposition independently. A feature can be approved but not implemented, implemented but unapproved, or implemented but unverified. Do not silently approve unexpected donor behavior or roll back a later user decision.
- Pin evidence to a commit plus dirty-state fingerprint if applicable, or archive SHA-256. No verification claim on a different snapshot without explicit revalidation. Source evidence != test pass != runtime verification. Never fabricate paths, APIs, commits, tests, user approval or completeness.
- Production keeps backend contracts, ownership/permissions, validation, data persistence, training algorithms and business invariants. No mock persistence/API fallback masquerading as real integration. Donor-only dev tools (e.g. mobile preview shell) stay out of production unless separately approved.
- Proactively resolve local non-material details; ask only for decisions that affect approved UX, architecture, data, security, scope or conflicting requirements. Do not edit product code or install/deploy/push anything. Prepare docs/ledger changes only in authorized locations; otherwise return portable files.

## Execute

1. Locate canonical ledger and latest handoff. Discover available repo/file access; use supplied ZIPs or checked-out code when present. If only reports/history are accessible, capture them and clearly mark unsupported conclusions. If no ledger exists, propose bootstrap; create an empty ledger only when state setup or capture is authorized, never as a side effect of a read-only review; never claim missing history is recovered. Confirm revision conflicts instead of overwriting newer state.
2. Recover active scope, versions, approved decisions, acceptance criteria, previous verified baselines and open blockers. Record newly approved decisions, revisions and provenance; mark unclear ideas separately. On Resume, report current stage, next actionable step and needed inputs without restarting the project.
3. Reconcile relevant code and evidence against individual acceptance criteria. For repeated transfers compare within each repository against its own baseline, map changed files plus dependencies and previously unresolved work. If baseline is absent or invalid, do scoped initial discovery or request deep audit. Never compare unrelated repositories with a raw Git diff as if it were semantic parity.
4. For a requested transfer, classify every in-scope feature/criterion: DIRECT_PORT, ADAPT, REIMPLEMENT, KEEP_PRODUCTION, DONOR_ONLY, BLOCKED or NO_ACTION. Identify real source/target paths, contract dependencies, preserved behavior, risks and verification criteria. Use dependency-ordered vertical slices; avoid importing entire donor blindly. Separate verified-ready items, provisional items and excluded/blocked items.
5. Prepare a scoped migration plan and execution handoff, not just a summary. Reuse compatible verified artifacts from UI Migration Architect; invoke it for exhaustive audits/complex migration design when requested and available. Respect its explicitly gated stages; do not invent completed outputs. For ordinary incremental transfers, Bridge can produce a compact plan itself. Use the installed `codex-master-prompt` skill for the final executable prompt and its canonical 14-section framework. If unavailable, report the missing dependency and return the plan and handoff without claiming an executable prompt is ready. Treat planning as distinct from execution. A request to prepare transfer does not authorize code edits.
6. After Codex implementation, reconcile the returned evidence on actual production snapshot. Check acceptance and relevant regression scenarios; advance verified baseline only for the verified scope. Keep partial, failed, stale, and unknown items pending. Do not mark an entire transfer complete on a build pass or Codex summary alone.
7. Validate ledger with [ledger tool](scripts/ledger.py) when code execution is available. If unsupported, review equivalent rules manually and state limitation. Return updated ledger and short handoff, plus plan/prompt/report only if relevant. Make every nonterminal item actionable with a blocker or next step; show what was not inspected. No fabricated persistent writes.

## Outputs and completion

Use [ledger schema](assets/ledger.schema.json), [empty ledger](assets/ledger-template.json), [handoff template](assets/HANDOFF.md), [project context](assets/PROJECT_CONTEXT.md), [decisions template](assets/DECISIONS.md), [migration plan template](assets/MIGRATION_PLAN.md), and [evidence return template](assets/PRODUCTION_RETURN.md) as required. Use [Codex integration](assets/AGENTS-handoff.md) only on requested bootstrap/integration. Keep summaries concise and versioned; do not copy entire chat/code into context. Before delivery, check IDs, current evidence, task/criterion coverage, dependency order, blocked items and no accidental approval or mock transfer. If inputs are insufficient, deliver a useful partial checkpoint/plan and exact missing evidence. See [evaluation scenarios](assets/evals.json) for behavior checks. Stop after requested deliverable; do not manufacture extra stages or claim completion beyond evidence.
