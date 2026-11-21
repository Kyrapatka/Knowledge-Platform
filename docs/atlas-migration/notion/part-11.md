Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d038817c8355faec4b16f250 as of 2026-11-14T17:33:21.458Z:
<page url="https://app.notion.com/p/41856bf1d038817c8355faec4b16f250">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 11 — MIG-0055…MIG-0060"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0055 — Сопоставить банк вопросов, concepts и profiles

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0013, DIFF-0032; <code>AC-0055</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0034, MIG-0043. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/interview-types.ts:153</code>, <code>web/src/interview-editor.tsx:1</code>, <code>internal/core/interview/handler.go:22</code>, <code>internal/core/training/service/interview_graph.go:34</code>, <code>internal/core/training/service/mock_interview.go:17</code>. Donor: <code>src/model.ts:18</code>, <code>src/Editor.tsx:208</code>, <code>src/Sessions.tsx:594</code>, <code>src/Sessions.tsx:557</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Использовать реальные seed/concepts/profiles; не считать локальные tags/concepts авторизованными server identities.
- <b>Checkpoint gap:</b> Profile/concept/bank формы остались production; donor mock редактирование не подключено.; Mock/Deep server graph unchanged; donor fixtures не подключены. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Interview graph root/branch/eligible/depth from backend, not random local queue.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Missing profile/archived, edit/copy, duplicate question, server ownership, 404. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0055 / наблюдаемый pass-fail:</b> Missing profile/archived, edit/copy, duplicate question, server ownership, 404. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0056 — Встроить серверный граф интервью в Atlas UI

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0025, DIFF-0032; <code>AC-0056</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/algorithm/interview.go:21</code>, <code>internal/core/training/algorithm/schedule.go:20</code>, <code>internal/core/training/service/final.go:1</code>, <code>internal/core/training/service/interview_graph.go:34</code>, <code>internal/core/training/service/mock_interview.go:17</code>. Donor: <code>src/training-config.ts:26</code>, <code>src/model.ts:503</code>, <code>src/Sessions.tsx:603</code>, <code>src/Sessions.tsx:557</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Server определяет eligible root/branch/depth/frontier, UI показывает текущий граф, не генерирует local random branching.
- <b>Checkpoint gap:</b> Interview LongTerm/CRAM сохранён; donor scheduling не подключён. Из отчёта о прошлом запуске известны failing CRAM expectations; семантика не менялась.; Mock/Deep server graph unchanged; donor fixtures не подключены. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Interview graph root/branch/eligible/depth from backend, not random local queue.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Depth 1–3, no eligible question, repeated concept, branch exhausted, resume. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0056 / наблюдаемый pass-fail:</b> Depth 1–3, no eligible question, repeated concept, branch exhausted, resume. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0057 — Корректно отправлять graph actions и graph Undo

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0028, DIFF-0032; <code>AC-0057</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055, MIG-0056. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/service/undo.go:21</code>, <code>internal/core/training/service/undo.go:44</code>, <code>web/src/training.tsx:585</code>, <code>internal/core/training/service/interview_graph.go:34</code>, <code>internal/core/training/service/mock_interview.go:17</code>. Donor: <code>src/training-ledger.ts:145</code>, <code>src/training-ledger.ts:219</code>, <code>src/store.tsx:291</code>, <code>src/Sessions.tsx:557</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Проверять графовый presentation/command/version; отдельная server graph undo вместо generic local undo.
- <b>Checkpoint gap:</b> Серверный Undo latest-event неизменён; donor локальный replay не перенесён.; Mock/Deep server graph unchanged; donor fixtures не подключены. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Interview graph root/branch/eligible/depth from backend, not random local queue.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Multiple fast answers, stale graph node, two tabs, Undo after branch, late response. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0057 / наблюдаемый pass-fail:</b> Multiple fast answers, stale graph node, two tabs, Undo after branch, late response. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0058 — Экран подготовки Mock/Deep и подбор пресетов

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0033; <code>AC-0058</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/service/mock_preset.go:16</code>, <code>web/src/mock-setup.tsx:105</code>, <code>web/src/mock-setup.tsx:181</code>. Donor: <code>src/Sessions.tsx:68</code>, <code>src/Sessions.tsx:695</code>, <code>src/training-config.ts:20</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Связать UI modes/short/full/deep с server preview и start; не смешивать обычный interview и Mock runtime.
- <b>Checkpoint gap:</b> Donor presets UI не интегрирован; MockSetup production без изменений. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Preset storage/ownership is server; local preset limits cannot silently become backend policy.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Source empty, quota, depth, questionLimit, custom preset, preview error. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0058 / наблюдаемый pass-fail:</b> Source empty, quota, depth, questionLimit, custom preset, preview error. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0059 — CRUD пресетов и duplicate с owner checks

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0033; <code>AC-0059</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055, MIG-0058. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/service/mock_preset.go:16</code>, <code>web/src/mock-setup.tsx:105</code>, <code>web/src/mock-setup.tsx:181</code>. Donor: <code>src/Sessions.tsx:68</code>, <code>src/Sessions.tsx:695</code>, <code>src/training-config.ts:20</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Использовать API mock-presets (GET/POST/PUT/DELETE/duplicate), не локальную коллекцию как истину.
- <b>Checkpoint gap:</b> Donor presets UI не интегрирован; MockSetup production без изменений. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Preset storage/ownership is server; local preset limits cannot silently become backend policy.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> 200 локальных vs серверные лимиты, duplicate, stale/removed preset, cross-device. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0059 / наблюдаемый pass-fail:</b> 200 локальных vs серверные лимиты, duplicate, stale/removed preset, cross-device. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0060 — Активное интервью, resume/finish и navigation

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0030; <code>AC-0060</code>; blockers: <b>PENDING</b> DEC-0009. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055, MIG-0056, MIG-0058. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/training.tsx:402</code>, <code>web/src/training.tsx:435</code>, <code>internal/core/training/handler/handler.go:54</code>. Donor: <code>src/store.tsx:316</code>, <code>src/store.tsx:356</code>, <code>src/training-persistence.ts:118</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Получать active session из API, сохранять finish reason/state, корректно отображать short/full и progress.
- <b>Checkpoint gap:</b> Новые Pause/Finish/Resume переходы не внедрены; pending DEC-0009. Существующие серверные команды сохранены. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Session identity/resume/finish server authoritative; old local snapshot cannot become durable state.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Reload, abort, end, limited root pool, 409, duplicate session. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0060 / наблюдаемый pass-fail:</b> Reload, abort, end, limited root pool, 409, duplicate session. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.
</content>
</page>
