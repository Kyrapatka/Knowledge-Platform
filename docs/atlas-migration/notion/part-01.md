Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d038815e8042f57bd03d3d24 as of 2026-11-14T17:33:05.471Z:
<page url="https://app.notion.com/p/41856bf1d038815e8042f57bd03d3d24">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 01 — Введение, архитектура, решения и API"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
> <b>ЭТАП 3 · 2026-11-14 · PARTIAL (план работ оформлен; полнота поведения и 11 DEC остаются открыты).</b><br /><b>Цель:</b> завершить ВСЕ оставшиеся подтверждённые UI-пути в уже существующем Atlas-PARTIAL. Не заменять его новым приложением. Никакой код из двух архивов при составлении плана не изменён.

| Исходник | SHA-256 | Назначение |
| --- | --- | --- |
| <code>Knowledge-Platform-Atlas-PARTIAL-2026-11-14.zip</code> | <code>71edca12e1e3e85ccc2b729731e354d6e2ba1feaec88e59d2dcd8c75200bbca8</code> | <b>Текущая база для следующего Codex</b> |
| <code>Knowledge-Platform-2026-11-14.zip</code> | <code>e9412ef2c7e7a1ad06e944711bd98923b1900e326503f9185e5c3256c827fb54</code> | Сохранённые domain/server инварианты |
| <code>UI-Knowledge-Platform-2026-11-14.zip</code> | <code>58a95b52c0e86b747c4d1ab881d7c316ef83221c220e89cd16b5a9f3b2e8c6d1</code> | Донор UI/animations |
| Предыдущий <code>04_MIGRATION_PLAN.md</code> | <code>64015b53fbc54dbaad67e6f4ff3a9c85825c3a1108c19a8024079789df2a3dfd</code> | Сохранены original <code>MIG-0001…0084</code> и <code>AC-0001…0084</code> |

<b>Источники:</b> новые Stage1 source audits и Stage2 <code>03_PROJECT_COMPARISON.md</code>, <code>03_DIFFERENCES_ATLAS_PARTIAL.json</code>, <code>00_TRACEABILITY_STAGE2_ATLAS_PARTIAL.json</code>; текущий ZIP с <code>docs/atlas-migration/00_TRACEABILITY.json</code>; старый Stage3 план для идентичностей задач. <b>Полный runtime build/Go/DB/browser сейчас НЕ запускался.</b> PASS первого checkpoint не подтверждается этим документом заново.

## Содержание

1. Цель и правила; 1. Source baseline; 2. Архитектура; 3. Decision registry; 4. Карта экранов/компонентов; 5. API/DTO; 6. Алгоритмы; 7. Приоритеты и dependency DAG; 8. <b>Подробные MIG-0001…0084</b>; 9. E2E; 10. Release; 11. DIFF→MIG→AC; 12. Gates/передача Codex.

## 0. Цель, область, результат

Нужна <b>одна</b> полноценная production-система Knowledge-Platform в точной визуальной композиции Atlas, с исходными Go/PostgreSQL, auth, CRUD, scheduling, interview, parser, statistics, user-owned data и support для desktop/mobile. Уже перенесённые AtlasShell, темы, grid/list FLIP, gooey и appearance Select НЕ переносить заново; развивать и тестировать, сохранив working code и незакоммиченные Quick Import изменения.

<b>USER-LOGIC — APPROVED:</b> Knowledge-Platform authoritative для алгоритмов, DB/API/DTO, auth/permissions, persisted state и business outcomes. <b>USER-VISUAL — APPROVED:</b> UI-Knowledge-Platform authoritative для дизайна, компонентов, тем, responsive, motion; анимации не меняют серверную семантику. Это <i>политики</i>, не новые <code>DEC-####</code> — не занимать IDs у прежних 11 PENDING.

<b>Не делать:</b> не подменять backend Store/fixtures; не копировать mock training/interview graph; не переписывать Go алгоритмы ради устаревшего UI; не додумывать public endpoints, move/copy, export, аудиозапись, account-level prefs или fake charts; не удалять production-only функции; не делать destructive migrations; не объявлять готовность по 45 fixture browser tests.

<b>Готовность означает:</b> каждая поддерживаемая функция доступна в Atlas, server mutations подтверждаются реальными response и reload, все критические негативные пути проверены; визуальные states сравнены с донором на одинаковом viewport; актуальный Go server реально обслуживает собранный bundle; Go/TS/API/DB/browser/security/rollback gates PASS либо явный approved exception с точной областью, а не молчаливый <code>PARTIAL</code>.

## 1. Исходное состояние, evidence и блокеры

- Source/hash: все три исходных ZIP SHA сопоставлены с текущим Stage2 и содержимым ZIP. Snapshot drift <b>для этой версии</b> не обнаружен; после Codex изменений нужно повторно проверить source fingerprints.
- Current checkpoint: <b>BLOCKED 5, NOT\_RUN 60, PARTIAL 13, PASS 6</b> задач; AC: <b>BLOCKED 5, NOT\_RUN 73, PASS 6</b>. Статусы взяты из текущего файла <code>docs/atlas-migration/00_TRACEABILITY.json</code>; это историческая отчётность, не runtime-прогон Stage3.
- Stage1: source inspections PARTIAL: production 22 ANALYZED, 558 NOT\_REVIEWED, 88 EXCLUDED; donor 6 ANALYZED, 266 NOT\_REVIEWED, 1030 EXCLUDED. Полная поштучная semantic parity не доказана.
- Stage2: <b>55 DIFF</b>, 11 DEC pending, 1056 feature IDs (в том числе 12 Atlas checkpoint кандидатов), source anchors синтаксически проверены; Stage2 PARTIAL.
- <code>03_STATUS_MATRIX.csv</code> — источник stage2 кандидатов MIG; связи к исходным 84 MIG/AC здесь дополнены ровно 8 явно обоснованными поперечными связями. Это mapping for execution, а не гарантия семантической эквивалентности.
- Упомянутые в checkpoint <code>frontend-check.log</code>, <code>browser-final.log</code>, <code>quick-import.log</code> не подтверждены текущим независимым запуском; браузерные 45/45 имели <b>41 fixture и 4 real-API</b> случаев по отчёту пользователя.
- <b>Открытый baseline:</b> <code>TestOpenAPICoversRegisteredRoutes</code> и <code>TestTrainingPoolThresholdAndEligibility/interview_cram-extra1|extra6</code> падали в первом checkpoint. В Phase G0 получить воспроизводимую классификацию: baseline test outdated vs spec error vs real bug. Не менять scheduler semantics до диагностики.
- Текущий серверный маршрутный inventory: из checkpoint <code>docs/atlas-migration/http-routes.json</code> — <b>78</b> зарегистрированных method/path всего. Старые <b>77</b> Stage2 покрываются; дополнительный <code>GET /work</code> — не следует считать потерей API. Это регистрация, не proof endpoint behavior.

### Статусы доказательств

<code>SOURCE</code>: видно в коде данного snapshot. <code>CHECKPOINT_REPORTED</code>: прежний Codex сообщил тест PASS, Stage3 не повторял. <code>STRUCTURAL_PASS</code>: прошли схемные связи. <code>NOT_RUN</code>: нет нового запуска. <code>PENDING</code>: требуется решение пользователя или подтверждение серверного контракта. При появлении drift пересчитать stale anchors, не подменять ссылку на старый путь.

## 2. Архитектура интеграции — продолжать, не переписывать

```txt
 UI-Knowledge-Platform donor                           Knowledge-Platform-Atlas-PARTIAL (target)
  Settings/Library/Importer/Focus/...        ──adapt─→ web/src/atlas + web/src/{library,editors,training,interview,statistics}
   appearance CSS/motion                      ──reuse─→ AtlasShell + AppearanceProvider + shared primitives
   mock store / local permissions / queue     ──DROP──→ (не внедрять в production)
                                                         ↓ typed DTO/hook/cache
                                                   existing web/src/api.ts + auth.tsx
                                                         ↓ existing HTTP contracts
                                                   Go handlers/services + PostgreSQL
```

<b>Server-owned:</b> user/ACL, folder/material IDs, metadata/exercises, plan/snapshot, training stage/due/receipt/Undo, graph state, import committed receipt, statistics/events. <b>UI-only:</b> modal/dropdown state, selected tab, hover/focus/flip/animation, unsent draft/selection; preferences только user-scoped, как сейчас. Query cache не смешивает accounts, инвалидируется по server mutation; нельзя выдавать устаревший ответ за авторитетный.

<b>Snapshot current source anchors:</b> <code>web/src/App.tsx:1,65-110</code> (AtlasShell + old routes), <code>web/src/atlas/shell.tsx:18-28</code> (auth-driven navigation), <code>web/src/atlas/appearance-page.tsx:16-30</code> (упрощённая appearance), <code>web/src/library/library-page.tsx:1-30,266-315</code> (production folders + native sort), <code>web/src/training.tsx:1-30</code>, <code>web/src/interview.tsx:17-30</code>, <code>web/src/api.ts:1-30</code>. <b>Donor:</b> <code>src/App.tsx:295-312</code>, <code>src/Library.tsx:1-30</code>, <code>src/TrainingExperience.tsx:20-30</code>, <code>src/Settings.tsx:1-30</code>, <code>src/Importer.tsx:1-30</code>. Это ориентиры проверки source, не доказательство runtime parity.

<b>Срезы:</b> реализовать полную UI-композицию донора поверх уже существующего API/серверных алгоритмов. Legacy screens доступны как rollback и для сравнения. Снимки UI, фокус/ARIA, reduced-motion и точный keyboard behavior — часть функциональной приёмки.

## 3. Decision registry (значимые решения пользователя)

<b>Ни одно из </b><b><code>DEC-0001…0011</code></b><b> не стало APPROVED лишь из-за пользовательского правила «логика production, визуал donor».</b> Отдельно сохраняем две утверждённые политики USER-LOGIC и USER-VISUAL.

| DEC | Конфликт | Сохранение/безопасное продолжение | Что нельзя делать без approval |
| --- | --- | --- | --- |
| DEC-0001 | Home и URL | <code>"/"</code> оставить Library; добавить Home без ломки deep links если совместимо | менять root/navigation/Continue semantics |
| DEC-0002 | Global Search | локальный scoped search только с честной меткой; без fake-global | full cross-entity search без server contract |
| DEC-0003 | Preferences | user-scoped local appearance, как в checkpoint | cross-device/persistent server preferences и чужие данные |
| DEC-0004 | Public library | только действующий ACL/ownership | публичный каталог по donor <code>public=true</code> |
| DEC-0005 | Copy folder/Move | реально поддержанные bulk copy/delete/metadata | fake folder copy, move через copy+delete, новые server endpoints |
| DEC-0006 | Import/export format | исходный versioned формат | обещать backup/restore неподтверждённым экспортом |
| DEC-0007 | Focus difficulty/plan | separate UI filter vs authoritative material difficulty, server plans | silent grade/изменение algorithm по локальному select |
| DEC-0008 | Carousel auto-grade | Next = navigation; «Помню» = server command | auto-grade без явно утверждённой семантики |
| DEC-0009 | Pause/Finish/Cancel | local pause допускается только без durable side effects | server lifecycle transitions, не проверенные по API |
| DEC-0010 | Новая статистика/timezone | реальные текущие метрики/текущая timezone политика | синтетические числа, SQL/API расширение без approval |
| DEC-0011 | Folder import retry | показывать ambiguous timeout, обновлять state/check server | объявлять receipt/idempotency существующим без доказательства |

<b>Влияние на выполнение:</b> задачам назначены <code>blocked_decision_ids</code> отдельно от <code>decision_ids</code> в traceability. Это позволяет проверить структурные связи, <b>не объявляя PENDING как APPROVED</b>. Реализовать весь безопасный визуальный путь и legacy behavior, не блокировать другие независимые экраны.

## 4. Карта донорских компонентов и их disposition

| Текущий production (Atlas-PARTIAL) | UI donor | Решение | Инвариант | MIG |
| --- | --- | --- | --- | --- |
| Production <code>web/src/App.tsx</code>  • <code>web/src/atlas/shell.tsx</code> | Donor <code>src/App.tsx</code> | PRESERVE+FINISH | React Router/auth stays; donor layout and navigation finish | MIG-0012, MIG-0013, MIG-0016 |
| Production <code>web/src/atlas/appearance-page.tsx</code> | Donor <code>src/Settings.tsx</code>, <code>src/ThemeControls.tsx</code> | EXTEND | Add secondary settings navigation, full preview/folder standards; preserve local isolation | MIG-0066…0068 |
| Production <code>web/src/atlas/Select.tsx</code>, <code>DropdownOptions.tsx</code> | Donor <code>src/Controls.tsx</code>, <code>src/Combobox.tsx</code> | REUSE+ADAPT | Today appearance-only; use only after preserving required/form semantics | MIG-0071, MIG-0074 |
| Production <code>web/src/library/library-page.tsx</code> | Donor <code>src/Library.tsx</code> | REBUILD PRESENTATION | Finish 4 modes, actual preview/sections while retaining real Folder DTO | MIG-0017, MIG-0023, MIG-0024, MIG-0028 |
| Production <code>web/src/library/folder-card.tsx</code>, <code>folder-section.tsx</code> | Donor <code>src/FolderBreadcrumb.tsx</code>, <code>src/spatial-motion.ts</code> | EXTEND | Spatial navigation, stable IDs/focus, folder appearance; no demo data | MIG-0024, MIG-0025, MIG-0069, MIG-0070 |
| Production <code>web/src/library/folder-page.tsx</code> | Donor <code>src/MaterialWorkspace.tsx</code> | REBUILD PRESENTATION | Preserve server materials, profiles and exercise metadata | MIG-0027…0031 |
| Production <code>web/src/editors.tsx</code> | Donor <code>src/Editor.tsx</code> | REBUILD PRESENTATION | Field-complete real material CRUD; validation and version guards | MIG-0020, MIG-0027, MIG-0029, MIG-0030 |
| Production <code>web/src/import-folder.tsx</code> | Donor <code>src/FolderImport.tsx</code> | ADAPT | Real versioned validate/commit, partial error and receipt restrictions | MIG-0035, MIG-0036 |
| Production Quick Import modules (discover imports) | Donor <code>src/Importer.tsx</code>, <code>src/import-model.ts</code> | ADAPT UI ONLY | Server parser and IDB draft own state; donor visual wizard only | MIG-0037…0041 |
| Production <code>web/src/training.tsx</code>, <code>settings.tsx</code> | Donor <code>src/TrainingExperience.tsx</code>, <code>src/LearningCard.tsx</code> | REBUILD PRESENTATION | Real plans, current, grading/Undo, scheduler; donor Focus flip/toolbar | MIG-0042…0054 |
| Production <code>web/src/interview.tsx</code>, <code>mock-setup.tsx</code> | Donor <code>src/Sessions.tsx</code>, <code>src/TrainingExperience.tsx</code> | REBUILD PRESENTATION | Server GraphConfig, session snapshots, presets, question profiles | MIG-0055…0061 |
| Production <code>web/src/statistics.tsx</code> | Donor <code>src/Statistics.tsx</code> | REBUILD PRESENTATION | Real metrics; no synthetic progress/events | MIG-0062…0065 |
| Production <code>/</code> LibraryPage in <code>App.tsx</code> | Donor <code>src/HomePreview.tsx</code> | ADD WITH COMPATIBILITY | New route without breaking <code>/</code>/deep links while DEC-0001 PENDING | MIG-0014, MIG-0064 |
| Production <code>web/src/atlas/gooey-layout.ts</code> | Donor <code>src/spatial-motion.ts</code>, motion components | EXTEND | Current list/grid motion retained; add shared folder transition with crisp text | MIG-0069, MIG-0070, MIG-0072 |
| Production <code>web/src/ui.tsx</code>  • modal helpers | Donor dialogs/overlays/controls | MERGE | Donor visual + native form semantics, focus management, errors | MIG-0016, MIG-0071, MIG-0074 |

## 5. API/DTO contract crosswalk

Для <b>каждого</b> маршрута ниже до реализации открыть handler, прочитать payload/status/permissions/errors/side effects/transactions и UI consumer; названия/методы из printed Gin inventory, они сами не доказывают работающий endpoint. Не переносить маршрут как fetch stub. Полный машиночитаемый перечень — <code>04_ENDPOINT_CROSSWALK.csv</code>.

| Семейство | Контракт и проверка |
| --- | --- |
| Auth | <code>web/src/api.ts</code> и <code>auth.tsx</code>: Bearer в памяти, refresh cookie; 401/403, multi-tab/logout; no local fake login |
| Folders/Library | DTO <code>id</code>, template, totals, ownership, folder CRUD; sorting/filter/sections vs server/local prefs; 404/409/permissions |
| Materials/Exercises | values/metadata/formulas/versions, PATCH/DELETE semantics, partial failures и bulk limits |
| Import | реальный parse/draft/validate/commit; separate folder import vs Quick Import receipt; timeout/double submit |
| Training/Interview | plans, current, command\_id/version/receipts/Undo, GraphConfig, preset/session lifecycle |
| Statistics | фактические read models/event history/timezone, null/empty, exclusion undone |
| Operations | health/live/ready/metrics, CI/served bundle/CSP и совместимый web route fallback |

### Регистрации checkpoint: method/path → ответственная проверка

| Method | Path | Область | MIG |
| --- | --- | --- | --- |
| <code>GET</code> | <code>/metrics</code> | Health/Observability | MIG-0079 |
| <code>GET</code> | <code>/health</code> | Health/Observability | MIG-0079 |
| <code>GET</code> | <code>/live</code> | Health/Observability | MIG-0079 |
| <code>GET</code> | <code>/ready</code> | Health/Observability | MIG-0079 |
| <code>POST</code> | <code>/api/v1/auth/register</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/login</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/refresh</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/logout</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/browser/login</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/browser/register</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/browser/refresh</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/browser/logout</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/auth/logout-all</code> | Auth | MIG-0006…0009 |
| <code>POST</code> | <code>/api/v1/folders</code> | Folders | MIG-0017…0026 |
| <code>POST</code> | <code>/api/v1/folders/import/validate</code> | Import | MIG-0035…0041 |
| <code>POST</code> | <code>/api/v1/folders/import</code> | Import | MIG-0035…0041 |
| <code>GET</code> | <code>/api/v1/folders</code> | Folders | MIG-0017…0026 |
| <code>GET</code> | <code>/api/v1/folders/:folderID</code> | Folders | MIG-0017…0026 |
| <code>PATCH</code> | <code>/api/v1/folders/:folderID</code> | Folders | MIG-0017…0026 |
| <code>DELETE</code> | <code>/api/v1/folders/:folderID</code> | Folders | MIG-0017…0026 |
| <code>PATCH</code> | <code>/api/v1/folders/:folderID/workshop</code> | Folders | MIG-0017…0026 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/materials</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/folders/:folderID/materials</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/folders/:folderID/materials/:materialID</code> | Materials | MIG-0027…0034 |
| <code>PATCH</code> | <code>/api/v1/folders/:folderID/materials/:materialID</code> | Materials | MIG-0027…0034 |
| <code>DELETE</code> | <code>/api/v1/folders/:folderID/materials/:materialID</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/training/mock-presets</code> | Interview presets | MIG-0058…0060 |
| <code>POST</code> | <code>/api/v1/training/mock-presets</code> | Interview presets | MIG-0058…0060 |
| <code>GET</code> | <code>/api/v1/training/mock-presets/:presetID</code> | Interview presets | MIG-0058…0060 |
| <code>PUT</code> | <code>/api/v1/training/mock-presets/:presetID</code> | Interview presets | MIG-0058…0060 |
| <code>DELETE</code> | <code>/api/v1/training/mock-presets/:presetID</code> | Interview presets | MIG-0058…0060 |
| <code>POST</code> | <code>/api/v1/training/mock-presets/:presetID/duplicate</code> | Interview presets | MIG-0058…0060 |
| <code>POST</code> | <code>/api/v1/training/combined</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/combined/current</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/combined/undo</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/materials/:materialID/exercises</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/materials/:materialID/exercises</code> | Materials | MIG-0027…0034 |
| <code>PUT</code> | <code>/api/v1/materials/:materialID/exercises/:exerciseID</code> | Materials | MIG-0027…0034 |
| <code>DELETE</code> | <code>/api/v1/materials/:materialID/exercises/:exerciseID</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/folders/:folderID/training-config</code> | Training | MIG-0042…0053 |
| <code>PATCH</code> | <code>/api/v1/folders/:folderID/training-config</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/plans</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/plans</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/plans/:planID</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/plans/:planID/cancel</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/plans/:planID/algorithm</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/plans/:planID/changes</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/plans/:planID/sessions</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/plans/:planID/interview-graph</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/interview-graph/config</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/mock-interviews</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/mock-interviews/active</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/mock-interviews/preview</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/undo</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/sessions/:sessionID</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/sessions/:sessionID/current</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/sessions/:sessionID/result</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/finish</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/cancel</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/actions</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/materials/:materialID/skip-rehab</code> | Training | MIG-0042…0053 |
| <code>POST</code> | <code>/api/v1/training/sessions/:sessionID/materials/:materialID/start-final</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/training/sessions/:sessionID/materials/:materialID/progress</code> | Training | MIG-0042…0053 |
| <code>GET</code> | <code>/api/v1/library</code> | Library/Statistics | MIG-0017, MIG-0062…0064 |
| <code>GET</code> | <code>/api/v1/library/folders/:folderID/materials</code> | Materials | MIG-0027…0034 |
| <code>GET</code> | <code>/api/v1/statistics</code> | Statistics | MIG-0062…0065 |
| <code>GET</code> | <code>/api/v1/interview/seed</code> | Interview | MIG-0055…0061 |
| <code>POST</code> | <code>/api/v1/interview/seed/import</code> | Import | MIG-0035…0041 |
| <code>GET</code> | <code>/api/v1/interview/concepts</code> | Interview | MIG-0055…0061 |
| <code>PUT</code> | <code>/api/v1/interview/concepts/:slug</code> | Interview | MIG-0055…0061 |
| <code>GET</code> | <code>/api/v1/folders/:folderID/interview/questions/:materialID/profile</code> | Folders | MIG-0017…0026 |
| <code>PUT</code> | <code>/api/v1/folders/:folderID/interview/questions/:materialID/profile</code> | Folders | MIG-0017…0026 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/interview/questions/:materialID/copy</code> | Folders | MIG-0017…0026 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/interview/questions:bulk</code> | Folders | MIG-0017…0026 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/materials/bulk</code> | Materials | MIG-0027…0034 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/materials/import/validate</code> | Import | MIG-0035…0041 |
| <code>POST</code> | <code>/api/v1/folders/:folderID/materials/import</code> | Import | MIG-0035…0041 |
| <code>GET</code> | <code>/work</code> | Other/verify | MIG-0005 |

## 6. Серверные алгоритмы: запреты и конкретные отрицательные проверки

1. <b>English Basic/Adaptive</b> (<code>DIFF-0023/24</code>, <code>MIG-0042/45/48/53</code>): pool/refill threshold, stage, due, rehabilitation, answer history из Go. Донорские <code>training-navigation</code>/local reducer не являются алгоритмом. RED на границах pool\<=threshold, empty/underfilled, repeated/wrong, reload, same command twice.
2. <b>Interview LongTerm/CRAM</b> (<code>DIFF-0025/32/33</code>, <code>MIG-0046/55…60</code>): GraphConfig/selection/deep, snapshots, final review, branch graph и authoritatively chosen question. Не менять Go-правило ради двух падающих CRAM expectations без исходного контракта; различить stale test vs bug vs unsupported transition.
3. <b>Formula Adaptive</b> (<code>DIFF-0014/26</code>, <code>MIG-0031/47</code>): четыре поля упражнения, версия, стадия/interval, empty exercise. Не сводить формулу к q/a.
4. <b>Training answers</b> (<code>DIFF-0027/28/31</code>, <code>MIG-0049…52</code>): Next и Flip — не Grade; серверный latest-event Undo, command receipt/version, disable duplicate submit, stale-state recovery before motion. Haptics/animation после acknowledgement.
5. <b>Quick Import</b> (<code>DIFF-0016…20/51</code>, <code>MIG-0035…41</code>): production parser/IndexedDB/draft/source-span/validation/commit, versioned format. <code>Start Over</code> стирает только draft; после timeout нельзя обещать откат уже accepted commit; folder import не наследует quick-import receipt автоматически.
6. <b>Statistics</b> (<code>DIFF-0035/36/55</code>, <code>MIG-0062…64</code>): server training\_events/read model/timezone; no fake dates/counts/presentation snapshots; visual charts только из настоящих response. Пустой период показывается empty, а не random bars.
7. <b>Material/bulk/ownership</b> (<code>DIFF-0005…15</code>, <code>MIG-0017…34</code>): immutable IDs, versions, workshop schema, question profiles, formula exercises, ACL; copy new identity и очищение seed key только по production contract; bulk Move до DEC запрещён.

## 7. Порядок исполнения и зависимость срезов

<b>Главная зависимость:</b> baseline G0 → auth/state G1 → \{Library G2 → Editor G3 → Import G4; Training G5; Interview G6; Home/Stats G7; Appearance G8\} → QA/rollout G9. Appearance/motion prerequisites могут идти параллельно с библиотекой; финальная acceptance только после всех экранов. Сохраняются исходные per-MIG dependencies, проверки на циклы — ниже.

| Wave | Задачи | Действия | Exit gate |
| --- | --- | --- | --- |
| G0 | MIG-0005; revisit 0001–0004/0069/0080 | Source baseline, legacy/Atlas controls; diagnose OpenAPI + CRAM fail | full inventory + classified blocker list; baseline tests |
| G1 | MIG-0006…0013, 0016, 0076–0078 | Auth transport/guards/client state; shell deep links | real login/expiry/logout/ownership, route reload |
| G2 | MIG-0017…0026, 0028, 0069/0070 | Library + folder/section/preview and spatial motion | server CRUD + donor full workspace + screenshot |
| G3 | MIG-0027…0034 | Materials/editor/workshop/formulas/bulk | all DTO fields round-trip with real API and conflict checks |
| G4 | MIG-0035…0041 | Folder/Quick Import donor layout integrated | real parser/receipt, source spans, retry/timeout evidence |
| G5 | MIG-0042…0054 | Training/Focus finished | real stage/due/undo + visual Focus; no auto-grade |
| G6 | MIG-0055…0061 | Mock/Deep Interview finished | server graph/session/presets, negative E2E |
| G7 | MIG-0014,0015,0062…0065 | Home/Statistics real models | time boundary, no mocked analytics; pending DEC scopes explicit |
| G8 | MIG-0025, 0066…0074 | Settings/full appearance; motion/a11y | donor Settings composition; mobile/WCAG/reduced-motion |
| G9 | MIG-0075…0084 | All-scene parity, CI/served bundle, rollback | real-API E2E and regression, visual/perf acceptance |

<b>Для следующего единого Codex запуска:</b> выполнить все безопасные срезы в этой последовательности, сохраняя checkpoint и продолжая после смены контекста. Не заканчивать заданием «начальные foundation улучшения»; target — полноценно интегрированные конечные экраны. Нет разрешения имитировать серверные unsupported функции ради <code>COMPLETE</code>.

## 8. Полный реестр работ MIG-0001…MIG-0084 с сохранением AC

<b>Общие для каждой MIG правила:</b> до изменения прочитать указанные current+donor source цепочки; <code>path:line</code> — кандидатный статический anchor, не runtime proof. Написать meaningful RED test (не environment failure), получить GREEN только через реальный API если операция persisted; сравнить визуальные состояния с donor; обеспечить 401/403/409/5xx, cancel/retry/reload/duplicate и keyboard/mobile/reduced motion по применимости; rollback только frontend без отката удавшихся server mutations. Если <code>PASS</code> в checkpoint — проверить регрессию и не переписывать без причины. Если <code>BLOCKED</code> — завершить разрешённый presentation slice и сохранить несогласованное доменное действие явным блокером.
</content>
</page>
