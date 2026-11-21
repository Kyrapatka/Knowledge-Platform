Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d0388174abcffb6979c7b6bf as of 2026-11-14T17:33:21.425Z:
<page url="https://app.notion.com/p/41856bf1d0388174abcffb6979c7b6bf">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 09 — MIG-0043…MIG-0048"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0043 — Создание/выбор плана и источников

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0022, DIFF-0053; <code>AC-0043</code>; blockers: <b>PENDING</b> DEC-0007. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0042. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/training.tsx:90</code>, <code>web/src/training.tsx:127</code>, <code>internal/core/folder/config/training.go:9</code>, <code>internal/core/training/service/change.go:19</code>, <code>web/src/settings.tsx:69</code>. Donor: <code>src/training-config.ts:25</code>, <code>src/TrainingSettingsV52.tsx:203</code>, <code>src/appearance.ts:235</code>, <code>src/TrainingSettingsV52.tsx:201</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Использовать /training/plans и config, строгую selection eligibility, полученный plan ID и version.
- <b>Checkpoint gap:</b> Серверные per-source планы сохранены; TrainingSettingsV52 и donor настройка не интегрированы.; Планы keep/reset/set и change algorithm неизменны; UI donor не мигрирован. Не менять алгоритм ради прохождения CRAM теста. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> PoolSize 1..100, threshold 0..pool-1; defaults depend on template; plan server version.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> Duplicate submit, пустые источники, неверные алгоритмы, stale version, restart. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0043 / наблюдаемый pass-fail:</b> Duplicate submit, пустые источники, неверные алгоритмы, stale version, restart. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.

### MIG-0044 — Старт/восстановление сессии из backend

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0053, DIFF-0054; <code>AC-0044</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0042, MIG-0043. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/service/change.go:19</code>, <code>web/src/settings.tsx:69</code>, <code>web/src/training.tsx:809</code>, <code>internal/core/training/service/early.go:18</code>, <code>internal/core/training/service/english_card.go:12</code>. Donor: <code>src/TrainingSettingsV52.tsx:201</code>, <code>src/Sessions.tsx:148</code>, <code>src/TrainingExperience.tsx:190</code>, <code>src/training-navigation.ts:119</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Не восстанавливать истинный progress из sessionStorage demo; server current/resume по plan/session IDs, UI presentation state отдельно.
- <b>Checkpoint gap:</b> Планы keep/reset/set и change algorithm неизменны; UI donor не мигрирован. Не менять алгоритм ради прохождения CRAM теста.; Production word-direction/presentation snapshot неизменён; donor TrainingExperience не интегрирован. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> PoolSize 1..100, threshold 0..pool-1; defaults depend on template; plan server version.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> После reload открывается действительная серверная карточка, без дублирующего ответа. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0044 / наблюдаемый pass-fail:</b> После reload открывается действительная серверная карточка, без дублирующего ответа. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.

### MIG-0045 — Сохранить English Basic/Adaptive scheduler

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0024; <code>AC-0045</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0042, MIG-0044. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/algorithm/english.go:47</code>, <code>internal/core/training/model/recovery.go:22</code>, <code>internal/core/training/model/schedule.go:7</code>. Donor: <code>src/model.ts:503</code>, <code>src/training-ledger.ts:205</code>, <code>src/model.ts:4</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Не переносить demo grade/replay; сервер определяет stages/intervals/correct streak/due/rehab; UI отправляет разрешённые действия.
- <b>Checkpoint gap:</b> English scheduler сохранён; donor progression не перенесён. Focus/flip визуально не завершён. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> English basic 3; adaptive 3/4/5; server timing & stages, not donor counter.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> Threshold Basic=3 Adaptive=3/4/5, last stage, wrong>=7, due and not due, timezone. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0045 / наблюдаемый pass-fail:</b> Threshold Basic=3 Adaptive=3/4/5, last stage, wrong>=7, due and not due, timezone. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.

### MIG-0046 — Сохранить interview LongTerm/CRAM scheduler

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0025; <code>AC-0046</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0042, MIG-0044. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/algorithm/interview.go:21</code>, <code>internal/core/training/algorithm/schedule.go:20</code>, <code>internal/core/training/service/final.go:1</code>. Donor: <code>src/training-config.ts:26</code>, <code>src/model.ts:503</code>, <code>src/Sessions.tsx:603</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Показывать server algorithm, horizon и target; не подменять абсолютные schedule markers локальным таймером.
- <b>Checkpoint gap:</b> Interview LongTerm/CRAM сохранён; donor scheduling не подключён. Из отчёта о прошлом запуске известны failing CRAM expectations; семантика не менялась. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> English basic 3; adaptive 3/4/5; server timing & stages, not donor counter.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> Horizon границы 1..7/7..365, final, rollback prohibition, rehab after wrong. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0046 / наблюдаемый pass-fail:</b> Horizon границы 1..7/7..365, final, rollback prohibition, rehab after wrong. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.

### MIG-0047 — Сохранить formula schedule и доступность упражнений

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0014, DIFF-0026; <code>AC-0047</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0031, MIG-0042, MIG-0044. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/types.ts:192</code>, <code>web/src/editors.tsx:729</code>, <code>internal/core/training/handler/handler.go:32</code>, <code>internal/core/training/algorithm/formula.go:15</code>, <code>internal/core/training/service/pool.go:284</code>. Donor: <code>src/model.ts:23</code>, <code>src/Editor.tsx:245</code>, <code>src/components.tsx:395</code>, <code>src/model.ts:457</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Прогресс формул остаётся серверным; исключение без exercises применяется на сервере и объясняется UI.
- <b>Checkpoint gap:</b> Формулы/версии остались production; донорская редакторская композиция не подключена.; Formula Adaptive неизменён, визуальная учебная карточка ещё не перенесена. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> Formula schedule + separate exercises API; no-exercise materials can be ineligible.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> 1/2/3 streak, stages/intervals, no exercises, hard wrong, rehab. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0047 / наблюдаемый pass-fail:</b> 1/2/3 streak, stages/intervals, no exercises, hard wrong, rehab. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.

### MIG-0048 — Довести pool refill и mixed/combined sessions

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G6 / FOCUS+TRAINING; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0023; <code>AC-0048</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0017, MIG-0028, MIG-0042, MIG-0043, MIG-0044. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/training/model/pool.go:23</code>, <code>internal/core/training/service/pool.go:179</code>, <code>internal/core/folder/config/training.go:9</code>. Donor: <code>src/model.ts:457</code>, <code>src/training-ledger.ts:222</code>, <code>src/training-config.ts:131</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Показывать server active/refill status; реализовать combined actions только отдельными endpoints и source locks.
- <b>Checkpoint gap:</b> Серверный pool/refill сохранён без изменений; finite queue донорского mock не используется. Focus UI пока старый. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести Focus flip/card/toolbar/color/motion, привязать к server current/plan/scheduler/receipts и строгой последовательности команда→подтверждение→анимация; local carousel не начисляет знания.
- <b>Неприкосновенно в production:</b> English basic 3; adaptive 3/4/5; server timing & stages, not donor counter.
- <b>RED → GREEN:</b> RED: \<= threshold boundary, Basic/Adaptive/rehab, duplicate action, stale version, Undo latest, pause, no auto-grade. GREEN: persisted stage/due неизменны относительно baseline.
- <b>Конкретный отрицательный сценарий:</b> Active 0/threshold/threshold+1, duplicate sources, 100 folders, no due items, revive. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0048 / наблюдаемый pass-fail:</b> Active 0/threshold/threshold+1, duplicate sources, 100 folders, no due items, revive. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Training view, сохранить планы/этапы/receipt/event history; не сбрасывать прогресс.
</content>
</page>
