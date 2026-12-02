# R00 - Repository and architecture baseline

Статус **завершён 29.11.2026**. Проверенная ревизия `668326d0157b90a76fc24cdb718bbd7178721083`. Основной результат в [отчёте R00](../evidence/R00-baseline.md). GA-01–20 и выбор дизайна R08 утверждены. Проверка совместимости R08 и доказательства R09/R12 относятся к отдельным пакетам. Первичные ADR-001/002/006/134 сохранены в [архитектурном снимке](../../architecture/INDEX.md).

## Objective and allowed scope

Establish the exact current baseline before any new domain implementation. After explicit R00 authorization, integrate the reviewed architecture docs and run only non-destructive tests in an isolated test environment. Read the current AGENTS instructions and existing harness. Preserve user changes and existing UI migration records. No app logic changes, no fixing failed tests silently, no real-data migrations, no deployment, no commits/push without authorization. If infrastructure or a test is unavailable, record the blocker instead of faking results.

## Required work

1. Record actual Git HEAD, branch, dirty status, source/test/toolchain versions. Never substitute archive history for live Git evidence. Inspect repo layout and actual routes/services/jobs/CLI. Find current schema/migrations/constraints/indices, ownership, UUIDs, version storage, auth/roles and every writer relevant to the foundation. Record file/line evidence, not assumed names.
2. Freeze actual Library/TrainingService behavior: template codec, ProgressKey/track, intervals, pools/refill, Undo and current API behavior with real fixtures when possible. Do not change semantics. Identify missing source adapters and actual invariants.
3. Review the current Makefile, docs/ci.md, OpenAPI, scripts/atlas-test-env, cmd/test-integration, web tests and GitHub Actions. Use safe current commands. In the archived docs/harness-audit.md, make check could format files; verify before invoking. Recheck earlier failures only if still relevant. Use disposable PG16, isolated browser session and synthetic data; never real credentials. Record command, exit result, scope and environment. Historical test passes and static inspection are not current passes.
4. Verify architecture snapshot paths, 153 unique ADRs, exact source manifests, active package and approved GA; preserve existing AGENTS.md through a targeted reviewed navigation addition. Record real repository docs collisions and stop on conflicting content instead of overwriting.
5. Produce docs/implementation/evidence/R00-baseline.md: commit/worktree fingerprint, inventory of schema/constraints/writers/routes/learning facts, test matrix (passed/failed/not run), material gaps ranked by impact with exact evidence, safe next R01/R02 scope, unresolved decisions and blockers. Separate existing defects from new work. No implementation/verification flags on ADRs merely because this report exists.

## Exit criteria

All required baseline evidence is recorded, or its absence explicitly blocks the dependent work. Baseline tests actually run and their outcomes are saved; no unacknowledged failure or source gap. Docs-only diff and baseline report reviewed. Next smallest implementation task identified, not automatically started. Existing feature code unchanged. Before first real migration, actual backup/restore and safe rollback evidence per R25/PR contract. No public activation or release implied.

## Progress and decision log

- Семь пакетов экспортированы из handoff. Проверены 153 уникальных ADR, все первичные оригиналы R00 и 25 хешей локальных исходников и индекса. Параметр просмотра Notion потребовал поправки во временной копии валидатора. Байты источников сохранены.
- Фактические схема, пути записи, Library и TrainingService зафиксированы на HEAD. Каталог снят с PostgreSQL 16.16 после миграции 26. Для каждого существенного расхождения в [отчёте](../evidence/R00-baseline.md) есть ссылка на исходник и обозначен зависимый пакет.
- Формат, Go, race, frontend, OpenAPI и 84 Quick Import теста прошли. Строгая PG16 интеграция прошла 144 теста без пропусков. Пустая миграция и повтор down/up 26 прошли. Desktop и mobile Playwright прошли в отдельном Harness. [Команды и исходы](../evidence/R00-checks.json) · [Браузер](../evidence/R00-browser.json).
- Изменения ограничены документацией. Следующий минимальный пакет для согласования — R01, проверка неизменности применённых SQL и миграционных checksum. R02 зависит от R01. Начать R01–R28 можно только после отдельного согласования области. Перед первой миграцией реальных данных нужны доказательства безопасного backup/restore и отката.

## Продолжение программы

[План реализации R01–R28 и готовые задания `/goal`](ATLAS-execution.md) развивают следующий шаг R00. В плане указаны зависимости срезов, критерии приёмки и порядок передачи состояния между сессиями.
