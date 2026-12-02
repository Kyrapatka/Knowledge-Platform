# 🛠️ Implementation Roadmap

Source: https://app.notion.com/p/42356bf1d0388194b810e1679f8b35b8?pvs=204
Notion last edit: 2026-11-29T10:34:12.173Z

## Актуальная дорожная карта — 29.11.2026

<b>Статус:</b> план реализации подготовлен по запросу пользователя. 153/153 индивидуальных ADR утверждены, Implemented=0, Verified=0 (повторная проверка Tracker). GA-01–20 полностью спроектированы, итоговый выбранный вариант и явное supersession в <mention url="https://app.notion.com/p/42756bf1d038812c9babc20769b17bd0">Final Architecture Contract — GA-01–20 и Structural Sharing (v2)</mention>; окончательно утверждены пользователем 29.11.2026. R08 закрыт на уровне проектирования, не реализации. План не разрешает запуск Codex, миграций, изменение кода или деплой. Архив Knowledge Platform ранее исследован статически; R00 требует актуального commit, фактического writer/FK/schema и повторяемого baseline. Имена будущих файлов логические, не факты текущего кода. Даты и оценки длительности не выдумываем.

Источники: <mention url="https://app.notion.com/p/42656bf1d038819d8ce9dd4557fa1a2e">Global Architecture Audit — 153 ADR: противоречия, упрощения и приоритеты</mention>, <mention url="https://app.notion.com/p/42356bf1d03881d6b27ee82ab62d9580" type="database">Master Specification — Architecture Tracker</mention>, <mention url="https://app.notion.com/p/42356bf1d038816ba842e3371c94c84e">Architecture Decisions — журнал ADR</mention>, <mention url="https://app.notion.com/p/42356bf1d03881c0833dcb42defdc07f">Product Requirements — согласованный объём</mention>, <mention url="https://app.notion.com/p/42656bf1d0388149b175febb7e7e8ac2">Production Readiness — итоговая сверка ADR-134–153 и единый контракт</mention>.

## 1. Стратегия и границы

Один Go/Gin/GORM/PG16 modular monolith, React/TypeScript/Tiptap3. Не переписывать текущую Library/TrainingService ради архитектуры. Не менять существующие UUID, карточки, интервалы, pool/refill, настройки, progress и Undo по догадке. Одна текущая Access authority, typed ReadContext, immutable own revisions/approved manifests/accepted tuples, независимые копии и приватные learner identities, точные lifecycle fences. Не добавлять Redis/Kafka/Elasticsearch, CRDT, microservices, generic workflow engine. Existing owner relief and old supported learning must remain safe. No public activation or real user data on unverified feature.

Порядок определяется зависимостями и пользовательским результатом, не порядковыми номерами ADR. Пакеты R00–R28 — 29 проверяемых направлений работ (28 с первичным ADR-владельцем и R08 design gate). Это не 29 огромных Codex prompts и не обязательные 29 PR. Каждый пакет разбивается на минимальные independently reviewable vertical changes, обычно 1–3 связанных deliverables, по риску. Никаких искусственных сроков. Последовательные изменяющие одну authority задания не параллелить. Read-only research/tests/UI mock можно вести отдельно при отсутствии shared writes. Cross-cutting work starts before dependent functionality and acceptance closes only when all referenced downstream contexts proven. No status inflation because an early slice passed.

<b>Основная продуктовая дорожка:</b> безопасный личный конспект → карточка из выделенного текста → существующая тренировка → связанные материалы/версии/личные заметки → полноценный импорт/экспорт → публикация → подписка → статьи и мастерская → контролируемый запуск. Медиа и сложные публичные функции не блокируют первую dev-only личную цепочку, но обязательные safety gates блокируют включение соответствующих функций.

## 2. Пакеты и трассировка всех 153 ADR

Каждый ADR назначен ровно одному первичному пакету для итоговой приёмки. Проверка числового покрытия: 153/153, 0 пропусков, 0 дублей. Другие пакеты могут зависеть от того же контракта, реализовывать его часть или давать acceptance evidence. Не интерпретировать первичного владельца как требование реализовать всё содержимое ADR в одном diff. R04, R07, R10, R14, R18, R19 и release-пакеты явно staged. Ссылки на действующие модульные контракты в разделе 4. Зависимость означает завершение нужного подконтракта, а не всего будущего сквозного тестового набора.

### Этап 0 — подготовка и фиксация базовой линии

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R00 — Baseline | 001–002,006,134 | — | Read-only actual commit, schema/migrations/FK/indexes, routes incl aliases/jobs/CLI, writer inventory, templates/ProgressKey/intervals/refill/Undo, current auth/sharing, threat boundaries. Reproducible current test/build baseline, known existing failures separated. Exact evidence paths, no guessed legacy values. No runtime changes in discovery. |
| R01 — Delivery & tests | 148–150 | R00 | Adapt actual CI/toolchain, disposable real PG16, migration checksum ledger, integration harness and browser smoke; stage immutable build. Before real migration verify backup/restore with R25. No secrets in untrusted PR. Final acceptance ADR148–150 only after full release/upgrade/rollback and E2E evidence. |

Gate G0a: actual baseline and architecture gap register; normative export manifest, approved scope, existing tests and migrations reproducible. Resolve GA changes needed for next slice and exact writer/FK/role/charge inventory. Do not edit app to "fix" an unverified legacy issue silently.

### Этап 1 — единое основание доступа и данных

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R02 — Registry/UoW | 003–005,007–008 | R00,R01 | One registry and owner authority, UUIDv7 only new IDs, preserve canonical structural rows, UoW and actual FK/lock matrix, all affected writers routed through compatible migration. Early typed Library AuthorCodec/ProgressInit. Clean/upgrade retains IDs, custody, progress; no invented history/grants; deterministic barriers. |
| R03 — Identity/HTTP | 009,135–136 | R02 | Current DB auth/session/role, JWT+refresh cookie cutover, CSRF, privileged WebAuthn, strict DTO and headers, explicit capabilities, feature/admission ports. Revocation/expiry/audience/refresh races, God/last-admin, browser XSS/CSRF. No public activation. |
| R04 — Access | 010–020 | R02,R03 | Sole evaluator and typed private/named/public/link/review/history/accepted contexts. Inheritance/override/move fence/concealment/access request/revoke/import rights/batch checks. Private contexts first; block/public/accepted adapters as actual domains exist. A/B negative fixtures, no fallback; final acceptance includes R09/R11/R19/R21. |
| R05 — Admission/quota/SQL | 138–140,142 | R02,R03 | Shared 14/2/4 pool reference, actor/IP/route/relief limiter, physical gate, existing quota ledgers and approved charge policy, no auth cache; initial SQL baseline. Add exact domain accounting with owning writer. 429/503 distinct, relief protected, counters atomic, no author quota on existing learner grade, no Redis. Final measured SQL/load R26. |
| R06 — Workers | 141 | R02,R05 | Typed PG lease/dirty/retry/quarantine/sweep runtime, no broker; PE outbox effects in R19/R21. Crash/duplicate/new epoch/full ordinary queue critical dirty, background \<=4 deployment-wide, no queue-to-domain lock. |
| R07 — Observability/audit | 144–146 | R01,R03,R05 | Metric registry, safe JSON, mandatory transactional audit and early reserve, private dashboards/probes/alert rules, optional analytics isolated. Instrument routes as implemented. No private sentinel or fake zeros, mandatory append atomic. Verify external delivery/watchdog and final SLO before R28. |

Gate G1: current authority enforced by real API/service, no parallel permission evaluator, no legacy writer bypass for enabled slices, no private leaks, existing training regression pass. Unimplemented public/accepted adapters remain closed. Operational guards before enabling relevant writer; no requirement to finish future admin UI or monitoring dashboard breadth first.

### Этап 2 — конспекты, ссылки и Version Engine

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R08 — GA-20 Structural Sharing | — (design prerequisite) | R00 (проверка фактической совместимости; GA-20 утверждён) | Выбрана и описана v2 модель: stable UUID bucket/chunks≤64, complete manifest mapping, exact FK/hold/read/GC/redaction/quota contract, no cross-root reuse. До R09 проверить actual migration compatibility и подготовить fixtures. Не выбирать новую модель. |
| R09 — Private note + revision core | 033–036,038,040,044–045,050–051,060 | R04 private core,R05,R08 | One Tiptap instance, canonical typed page/block registry, basic text/heading/list/checklist/quote/code, slash, save/CAS/generation, immutable own revisions and shared structural manifests from first versioned writer. Private reader, conflict/lost ACK. Reload, same-vs-different block concurrent edits, shared exact chunks, Go/TS codec; no unsupported history promise. |
| R10 — Editor structure/types | 037,039,041–042,046,048–049 | R09 | Complete supported typed groups, DnD/nesting, tables/columns/formulas, templates, mobile/bounded large reader. Enable media/learning families only with R14/R16. Stable IDs on reorder, group integrity, cycle/depth, keyboard/mobile/DOM budgets. ADR037 fully accepted only when all approved types present. |
| R11 — Links | 021–028,030–032 | R09,R10,R04 | Typed navigation vs exact read context, refs/occurrences/anchors/backlinks, nearest valid degradation and explicit repair, historical/current generation, move/delete and depth/cycle guards. Rename retains identity; changed quote never fuzzy auto-binds; hidden targets and parents concealed. |
| R12 — Retention/restore | 052–055,057–059,061–062 | R09,R11,R05,R06 | 72h history/trash, pre-change daily reserve \<=30d, named holds, full/partial restore & comparison, terminal erase and shared chunk GC, exact charges/credits. Migrate all affected author writers. Tests 1k/10k and dual-root move; expiry, pure restore vs new revision, GC vs hold, quota rollback. Measure amplification before history promise or PE. |

Gate G2: private document creation/read/save and immutable revision core, actual complete group codec, safe links, version retention/restore/GC and quota validated before making user-facing history guarantees. R13 may start after basic R09/R11 subcontracts without waiting for all rich visual types, but don't open unverified functions. First editor may be dev-only on synthetic data until its recovery/compatibility gates complete.

### Этап 3 — главный учебный сценарий

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R13 — Card from selection | 079–084 | R09,R11 relevant anchor,R02,R04 | Actual Library CreateMaterial/templates/default folder/duplicate preview/ProgressInit. Own editable fields, source anchor, repeat create without leaving page. Note → select → independent card → existing training. Fresh ID and personal progress, source changes/deletes do not mutate copied answer. |
| R14 — Embedded learning | 047,085–089,092 | R10,R13,R04 | Typed card/folder placements, compact/detail, read-only self-check vs actual TrainingService launch, exercises with hidden solutions. No new scheduler. Actual grade/Undo/refill baseline, revoke vs grade, no write on preview/self-check, hidden answer withheld. Accepted adapter in R21. |
| R15 — Personal study layer | 090–091 | R11,R13,R14 | Private annotations/highlights/created-card markers and My Materials panel, independent custody and source anchor. Exact actor/session/context, no cross-account leaks or auto deletion; desktop/mobile. |

Gate G3: end-to-end личный сценарий на реальном Go+PG+React: создать конспект, выделить текст, создать карточку в существующей папке, пройти существующую тренировку, проверить сохранённый прогресс и обратную ссылку, восстановить версию без сброса карточки. English/interview/formula and other actual supported modes tested; no assumed algorithms. R12 and relevant R25 recovery must pass before exposing actual persistent user data under new version promises. Первый полезный milestone, not complete 153/153.

### Этап 4 — файлы и обмен данными

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R16 — Media | 043,137 | R09,R05,R06,R07 | Private MediaService, exact asset reservation, isolated scanner/decode+output, normalized previews/attachment and Range checkpoints, object attempt ledger/GC. GA09 count cap only after approved. Real provider conditional create/delete, sandbox/benign AV, late PUT, range/revoke, quota/GC, mobile seek. No real user media before verified R25. |
| R17 — JSON/schema/preview | 063–064,068,070–071,073,076 | R09,R11,R13 | Versioned external format independent of DB, schema + semantic validation, explicit selection/dependencies, report paths/reasons and selected-set revalidation. GPT instructions/download and examples checked against codec. Strict invalid/duplicate/unknown fields, no privilege injection, no persistence on preview. |
| R18 — Import/CopyGraph/export/update | 029,065–067,069,072,074–075,077–078 | R12,R17,R02; 069 after R16 | Two-pass fresh ID remap, exact source+destination permissions, graph plan+receipt atomic, existing templates/progress init, legacy quick import compatibility, safe export and explicit compare/update (no destructive omission). Media adapter staged separately. Test selected ref remap, 500/5MiB/2000 limits (exact profiles), revoke both orders, idempotency, rollback, legacy regression. |

Gate G4: round-trip canonical supported own payload, independent copy with exact links, manual exclusion/revalidation, no partial write, no legacy import regression, export current gate. R17 and non-media R18 may proceed while media safety being verified; unsupported media types are explicitly blocked until R16/R25 and full ADR069 acceptance.

### Этап 5 — Publishing, Articles и подписки

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R19 — Publishing core/author roles | 056,093–096,104–105,112–114 | R12,R18,R04,R06,R07 | Exact approved frozen manifest/holds separate from draft, ordinary folder publishing, notes selection/isolated scopes, author/trusted/moderator review gates and role epoch, current activation/withdraw/republish. Publication event/dirty, shared reviewer workload. Draft sentinel absent, exact approval, role loss not implicit withdraw, deny immediately with stopped worker. Public external flags off. |
| R20 — Articles/education | 109–111,120–121 | R19,R10,R13–R15 | Article root metadata/common DE+PE editor, draft/preview/current reader, private reader notes and create-card/training exact scope. No separate block store. Draft never changes live publication before approval; learning data private and independently owned. |
| R21 — Subscription | 097–103,106–108 | R19,R18,R14,R06; article scope R20 | Accepted exact tuple/holds and stable ProgressKey, initial explicit selection, auto-add, keep/reset/selective accept, copy removed if permitted, continuity/suspend, reconcile/inbox/outbox. Equivalent-version acceptance only per approved GA08. Current vs accepted distinct, ABA/remove-readd, revoke-grade/copy barrier, no forced update/reset, hold switched atomically, bounded fanout. |

Gate G5: exact published/accepted/draft isolation across API/DOM/export/media/link/grade, mandatory reviewer/sanction safety (R22 relevant sanction subset required before public), immutable version not released while referenced, subscriber progress preserved and independent import remains own. Publish/review/withdraw and update with workers stopped and resumed. No anonymous or real-user publication until applicable R25–R28 gates; internal synthetic testing only beforehand.

### Этап 6 — мастерская, социальные функции и поиск

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R22 — Profiles/taxonomy/social | 115–119,122,131 | R19,R20,R04,R07 | Opt-in public profile before follow, controlled taxonomy, comments/replies/likes/bookmarks/follow, reports/cases/sanctions/lift. Exact current context, caps and audit. Neutral hidden attribution, private follow, assigned review gate, sanction immediate, no hidden count or report identity. |
| R23 — Workshop | 123–126,132–133 | R19,R20,R21,R22 | Typed CatalogService, exact approved metadata, feed and article/folder/note views, ordered editorial scope refs, separate owned/shared/accepted/bookmarks contexts. Keyset bounded, hidden target omitted, no auto acquisition, browse independent of search, mobile. |
| R24 — FTS | 127–130 | R23,R06,R05 | RU/EN/simple + exact technical tokens; bounded authorized field segments, current auth/byte equality and rank verification, GIN and fenced dirty rebuild, exact filters and opaque dedup cursor. Metadata first then authorized body; generated vectors and public chronology only if GA16 approved. 60 labeled queries, C++/C#/context.Context, stale/hidden index fail closed, no hidden rank, measured quality/latency. |

Gate G6: all public surfaces same current authority; private library absent from Workshop and FTS; current pointer/revocation effect without async projection; catalog and search load bounded and correct under sparse access. Social UI is not a substitute for core educational value. Public flags still off until actual release gates.

### Этап 7 — эксплуатационные доказательства и администрирование

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R25 — Backup/restore | 147 | Start R00 before real migration; final R12,R16,R19,R21,R07 | Early actual local backup/restore rehearsal; production pgBackRest/WAL, independent verified media checkpoints, exact restrictive/erasure journal and restore fence, operator keys. Real isolated restore DB+media, no resurrected revoked account/permission, unknown evidence quarantines, measured RPO/RTO, not success timestamp. |
| R26 — Performance/capacity | 143 | R05,R07,R12,R21,R24 or explicitly enabled subset | Real k6/PG/config baseline and 50RPS target, mixed/step/steady/spike/soak/fault, offered/started/completed/valid/dropped, actual SQL/RAM/IO/WAL/worker/backup capacity. Feature-specific tests throughout. Zero integrity/access failure, p95 targets and \<=10% grade regression, demonstrated sustainable rate minus30% headroom; limits adjusted with owner approval. |
| R27 — Admin | 151 | R03,R07,R19,R22,R23; beta controls R28 | Explicit capability/MFA, minimal account metadata, assigned moderation, taxonomy/collections, quotas/jobs/replay/audit, safety disable. Operator recovery/keys/restore outside UI. God/admin private sentinel denied, protected role/last-admin, safe CAS/plan/audit, mobile, no arbitrary SQL/FS. |

Gate G7: PR-01–15 and ADR152 G0–G5 for exact enabled set, current compatible release digest/schema/flags, successful real security/integration/E2E/load/rollback/restore evidence, actual provider and host/cost/legal/privacy/operator coverage. 4vCPU/8GiB/100GiB SSD/50RPS/100 accounts/99.5% are reference targets, not verified procurement or capacity. R25 must start early, not defer all backup work to end. R07/148–150 cross-cutting complete here only on actual evidence.

### Этап 8 — закрытая бета и отдельное решение о публичном запуске

| Пакет | Первичные ADR | Зависимости | Deliverable и критерии завершения |
| --- | --- | --- | --- |
| R28 — Beta/go-no-go | 152–153 | G7; R25–R27 and selected enabled feature evidence | Default-off server flags, exact admission membership and invite caps, staged adult volunteer cohorts proposed owner+2–4→10→25→50→100 maximum, feedback/privacy/eligibility/support, no payments. Invite race/expiry, membership revoke vs write/media, actual recovery/monitoring/security. No auto growth or public rollout. |

Gate G8: distinct owner decision to invite real users and later separate go/no-go for public access after G6 beta evidence of ADR152. No fixed launch date. Deferred functions listed and unreachable, no claim of full scope or market fit based on small sample. Do not equate G labels here with ADR152 G0–G6; those remain exact release checklist.

## 3. R08 — Structural Sharing (GA-20): выбранная модель

<mention url="https://app.notion.com/p/42756bf1d038812c9babc20769b17bd0">Final Architecture Contract — GA-01–20 и Structural Sharing (v2)</mention>, §2 — единственный утверждённый итоговый выбор модели. Immutable relational chunks: SHA256(UUID) first byte→256 stable buckets→sort UUID→parts\<=64 members; complete immutable manifest mapping; exact same-root/kind/scope reuse from one eligible base, no delta chain or cross-owner reuse. Existing revision payload and typed holds preserved; current access before exact read, terminal redaction and reverse-FK GC. M2(n,s) worst-case credit=1536+384<i>n+128</i>s+640\*Pmax(n). Explicit draft rank/public dense ordinal and exact FK/lock contract in GA-20. R08 design approved; remaining work is R00 fact/compatibility audit and PG16 fixtures/measurements during R09/R12. No unapproved storage migration, no automatic fallback to flat manifests, no fake savings/performance claims.

## 4. Нормативный индекс (одна точка входа для Codex)

| ADR range | Latest approved module contract | Primary packages |
| --- | --- | --- |
| 001–008 | <mention url="https://app.notion.com/p/42356bf1d03881e59ba1e0dc1ed0bc09">1.02 — Границы модулей и их ответственность</mention>  • individual ADRs from Tracker | R00,R02 |
| 009–020 | <mention url="https://app.notion.com/p/42356bf1d0388100bdd2f6515996b276">Access Control — сверка ADR-009–020 и единый контракт</mention>  • <mention url="https://app.notion.com/p/42356bf1d038810fafdae229602d4929">Access Control — роли и полномочия (справочник)</mention> | R03,R04 |
| 021–032 | <mention url="https://app.notion.com/p/42356bf1d03881619577d63ef8589c12">Link Engine — итоговая сверка ADR-021–032 и единый контракт</mention> | R11,R18 |
| 033–049 | <mention url="https://app.notion.com/p/42456bf1d03881d69777c744bfbea7ff">Document Engine — итоговая сверка ADR-033–049 и единый контракт</mention> | R09,R10,R14,R16 |
| 050–062 | <mention url="https://app.notion.com/p/42456bf1d03881a1a774deaf5e3a7bb2">Version Engine — итоговая сверка ADR-050–062 и единый контракт</mention>; GA-20 required before storage implementation | R08,R09,R12,R19 |
| 063–078 | <mention url="https://app.notion.com/p/42456bf1d03881e1afdbd4be94f041c3">Import & Export — итоговая сверка ADR-063–078 и единый контракт</mention> | R17,R18 |
| 079–092 | <mention url="https://app.notion.com/p/42456bf1d03881e09835fb505e2fac4d">Learning Integration — итоговая сверка ADR-079–092 и единый контракт</mention> | R13,R14,R15 |
| 093–108 | <mention url="https://app.notion.com/p/42456bf1d0388132975fdf9fe002f014">Publishing Engine — итоговая сверка ADR-093–108 и единый контракт</mention> | R19,R21 |
| 109–122 | <mention url="https://app.notion.com/p/42456bf1d03881c88d0fcbf9b1ed5c66">Articles — итоговая сверка ADR-109–122 и единый контракт</mention> | R19,R20,R22 |
| 123–133 | <mention url="https://app.notion.com/p/42656bf1d0388177b982f6848d5aed64">Workshop — итоговая сверка ADR-123–133 и единый контракт</mention> | R22,R23,R24 |
| 134–153 | <mention url="https://app.notion.com/p/42656bf1d0388149b175febb7e7e8ac2">Production Readiness — итоговая сверка ADR-134–153 и единый контракт</mention> | R00,R01,R03,R05–R07,R16,R25–R28 |

Precedence: expressly approved GA amendments only for stated clauses → approved final module contracts + explicit supersession → individual ADR for remaining detail → Product Requirements for intent/extent. If conflict not explicitly resolved stop affected work, keep safe defaults, report decision request. Do not apply proposal because its date newer. <mention url="https://app.notion.com/p/42356bf1d03881899c51cd56f958f407">Database & API — предварительные модели</mention> and <mention url="https://app.notion.com/p/42356bf1d0388107bcf1e20b6ddeba67">Open Questions</mention> are historical/discovery input, NOT migration schema or new decisions; prior Roadmap below archival. This index covers all 153 numbers once via §2; individual ADR names/links remain in Tracker, no duplicate task database.

## 5. Codex execution model — small context packets, not 153 ADR in prompt

Notion is design workspace; repository must receive reviewed snapshot before execution (not done). Proposed logical paths, adapt to actual existing docs conventions:

- docs/architecture/[INDEX.md](http://INDEX.md) — normative precedence, stable ADR→module→R index and links, manifest revision/hash, unresolved gates. No copied 153-page text in [AGENTS.md](http://AGENTS.md).
- docs/architecture/contracts/ — approved module contracts and explicit GA amendments, shared canonical ReadContext, LockRank/FK matrix, Capability/Role, ChargePolicy/OperationBudget, Codec, Error/Receipt, WriterInventory, FeatureGate (only the relevant source files, no duplicate competing definitions). Actual code names and migrations from R00; no fabricated repo paths.
- docs/implementation/[ROADMAP.md](http://ROADMAP.md) — this plan, package dependency/acceptance ledger.
- docs/implementation/tasks/[Rxx-yy.md](http://Rxx-yy.md) — one scoped assignment; stable ID, objective/user-visible result, approved source clauses, dependencies and actual evidence, current file entrypoints, changes allowed/prohibited, exact invariants/data/API/tx/edge cases, migration compatibility, required RED→GREEN tests, browser/PG/security checks as relevant, stop conditions, final report.
- docs/implementation/evidence/ — small per-task completion record (commit, test commands+outcomes, migration state, changed files, limitations, links); avoid copying logs/private payloads. Task graph and evidence persist across new chats. If actual project already has equivalent architecture/docs/task conventions, reuse instead of creating parallel system.
- [AGENTS.md](http://AGENTS.md) — concise routing instructions only: read INDEX and scoped task, follow repo rules, no scheduler/ACL bypass, verify exact approved clauses, report contradictions. Scoped package instructions where genuinely needed. Do not turn docs into a skill without user request.

Execution cycle: (1) choose smallest coherent package subtask with prerequisites verified; prepare only relevant contracts and global invariants. (2) DISCOVER actual files/SQL/writers/legacy tests; report baseline and mismatches, do not redesign. (3) SPECIFY exact implementation plan and acceptance; stop material conflicts, no unrelated refactor. (4) TEST FIRST for behavior/invariant/regression incl PG barriers when needed, actual failing evidence; no fake RED from broken environment. (5) IMPLEMENT then minimal REFACTOR. (6) VERIFY relevant Go/TS/build/PG/Playwright/security/upgrade tests against actual commit, inspect browser for UI, no unsupported mock proof. (7) Acceptance check every requirement and explicit not-run reason. (8) Update evidence and next task context. No automatic mark of whole ADR from one successful patch; final acceptance owner package gathers cross-package evidence. This preserves current user's Codex master methodology without generating the actual execution prompt now.

Context budget rule: a task packet contains its objective, selected approved clauses, shared invariants relevant to touched path and exact tests. Link to authoritative documents for lookup, do not paste entire audit, every module, unrelated UX or whole repo. Start fresh task session after approved evidence checkpoint; keep compact state in Git, not chat memory alone. Small routine fix can use compact assignment; complex concurrency/migrations/security use detailed 14-section master prompt. If context becomes too large, split by independently safe subtask with same acceptance ledger; don't split an atomic UoW into unsafe partial release. No arbitrary line/token limit; acceptance coverage and risk determine depth. Parallel agents may research independent components, write conflicting authority paths sequentially and review integration.

Task completion definition: expected behavior implemented in actual source; tests actually run and pass; migration/rollback compatibility (if applicable); no scope creep; acceptance matrix and actual evidence linked; unresolved blockers explicit. Tracker Implemented/Verified only after corresponding proof. On unknown ACK/failed tests/missing repo evidence do not claim done. Each package can have states Planned, Ready, Blocked, Implementing, Implemented, Verified in execution ledger, not replacing existing ADR status. No actual tasks assigned or execution status changes today.

## 6. Next action and remaining decisions

R00 first: repository-local architecture snapshot and scoped execution plans; verify actual current commit, schema/FK/writers and learning baseline. Using approved <mention url="https://app.notion.com/p/42756bf1d038812c9babc20769b17bd0">Final Architecture Contract — GA-01–20 и Structural Sharing (v2)</mention>, import approved documentation into the existing harness and mechanically verify links, decision precedence and coverage; reuse existing CI/PG/OpenAPI/Playwright. GA-20 exact model selected, no further speculative design gate. R08 closed as design; R09/R12 must implement and prove the selected representation. No code, tests, migration, deploy, invites or purchases made; no invented schedule.

## Историческая последовательность (первоначальный план, не использовать как задания Codex)

1. Аудит и согласование технических решений.
2. Knowledge Core: реестр, идентификаторы, права, связи.
3. Document Engine: страницы, блоки, редактор, версии и история.
4. Knowledge Import & Export: формат, схема, инструкция GPT.
5. Learning Integration.
6. Publishing Engine: публичные папки и подписки, обновления.
7. Articles & Notes: модерация, публикации, образовательный слой.
8. Workshop: каталог, поиск, профили.
9. Production hardening: безопасность, квоты, мониторинг, CI/CD, backup/restore, нагрузка.
10. Закрытая бета и решение о публичном запуске.<br />На каждом этапе безопасность, регрессии и проверяемые критерии. Не один гигантский промпт. Окончательные Codex задания после технического согласования. Реализация не начата.
