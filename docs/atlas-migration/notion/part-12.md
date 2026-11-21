Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d03881618f83ec50ca3cfa2c as of 2026-11-14T17:33:21.475Z:
<page url="https://app.notion.com/p/41856bf1d03881618f83ec50ca3cfa2c">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 12 — MIG-0061…MIG-0066"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0061 — Редактор question bank, профилей и copy

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G7 / INTERVIEW; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0013, DIFF-0034; <code>AC-0061</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0043, MIG-0055. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/interview-types.ts:153</code>, <code>web/src/interview-editor.tsx:1</code>, <code>internal/core/interview/handler.go:22</code>, <code>web/src/library/copy-dialog.tsx:21</code>, <code>web/src/library/copy-dialog.tsx:54</code>. Donor: <code>src/model.ts:18</code>, <code>src/Editor.tsx:208</code>, <code>src/Sessions.tsx:594</code>, <code>src/store.tsx:243</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Связать отдельные profile, concepts, copy и bulk questions с authoritative endpoints, проверить ACL и model IDs.
- <b>Checkpoint gap:</b> Profile/concept/bank формы остались production; donor mock редактирование не подключено.; Copy Question production неизменён; UI donor action не подключён. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить server GraphConfig, банковские источники/профили/пресеты/сессии, перенести визуальные setup/runtime/deep состояния; недоступные команды явно отображать без fake success.
- <b>Неприкосновенно в production:</b> Profiles/concepts/copy/bulk question bank separate from material CRUD, with server ownership.
- <b>RED → GREEN:</b> RED: empty source, graph branching, preset snapshot, duplicate answer, deep level, invalid resume, copy ID/seed. GREEN: серверный граф и session state после reload.
- <b>Конкретный отрицательный сценарий:</b> Смена target folder, no profile, invalid concepts, duplicate copy, edit after start. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0061 / наблюдаемый pass-fail:</b> Смена target folder, no profile, invalid concepts, duplicate copy, edit after start. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Interview UI, не удаляя active sessions и presets.

### MIG-0062 — Реальная статистика периодов и таймзон

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G8 / STATS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0035, DIFF-0036, DIFF-0055; <code>AC-0062</code>; blockers: <b>PENDING</b> DEC-0010. <b>Зависимости:</b> MIG-0009, MIG-0017, MIG-0049. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/dashboard/query.go:236</code>, <code>web/src/types.ts:201</code>, <code>web/src/statistics.tsx:24</code>, <code>internal/core/dashboard/query.go:241</code>, <code>web/src/types.ts:57</code>. Donor: <code>src/Statistics.tsx:93</code>, <code>src/StatisticsPeriods.tsx:48</code>, <code>src/home-data.ts:15</code>, <code>src/StatisticsPeriods.tsx:9</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Подключить /statistics days(1..366), валидные IANA timezones, reconciled calendar widgets; не использовать Moscow TZ из demo как источник.
- <b>Checkpoint gap:</b> StatisticsPage production сохраняет реальные read models; donor вкладки/сетка графиков не перенесены.; Server periods/timezone unchanged; донорские Home timer и StatisticsPeriods не интегрированы, DEC-0010 pending.; Production progress остаётся server-backed; demo charCode synthetic progress donor не переносился. Новый statistics UI не реализован. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Построить donor Home/Overview/Topics/History на существующих server read models; карточки без агрегата обозначать no-data/not-supported, не использовать fixture events.
- <b>Неприкосновенно в production:</b> Statistics SQL/period days 1..366 and IANA timezone; demo fixed timezone must not leak into production.
- <b>RED → GREEN:</b> RED: empty/null, timezone boundary, Undo excluded, real event sums, no server aggregation. GREEN: UI numbers equal real server responses.
- <b>Конкретный отрицательный сценарий:</b> Leap day, timezone boundary, empty data, invalid days, 366, 401/500. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0062 / наблюдаемый pass-fail:</b> Leap day, timezone boundary, empty data, invalid days, 366, 401/500. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть прежнюю read-only Statistics страницу без модификации event data.

### MIG-0063 — Статистика по направлениям, история, слабые темы

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G8 / STATS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0035, DIFF-0055; <code>AC-0063</code>; blockers: <b>PENDING</b> DEC-0010. <b>Зависимости:</b> MIG-0009, MIG-0017, MIG-0049, MIG-0062. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/dashboard/query.go:236</code>, <code>web/src/types.ts:201</code>, <code>web/src/statistics.tsx:24</code>, <code>web/src/types.ts:57</code>, <code>internal/core/dashboard/query.go:101</code>. Donor: <code>src/Statistics.tsx:93</code>, <code>src/StatisticsPeriods.tsx:48</code>, <code>src/home-data.ts:15</code>, <code>src/MaterialWorkspace.tsx:29</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Сверить каждую UI-метрику с существующей SQL aggregation; при отсутствии endpoint выбирать approved implementation или честную недоступность.
- <b>Checkpoint gap:</b> StatisticsPage production сохраняет реальные read models; donor вкладки/сетка графиков не перенесены.; Production progress остаётся server-backed; demo charCode synthetic progress donor не переносился. Новый statistics UI не реализован. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Построить donor Home/Overview/Topics/History на существующих server read models; карточки без агрегата обозначать no-data/not-supported, не использовать fixture events.
- <b>Неприкосновенно в production:</b> Statistics SQL/period days 1..366 and IANA timezone; demo fixed timezone must not leak into production.
- <b>RED → GREEN:</b> RED: empty/null, timezone boundary, Undo excluded, real event sums, no server aggregation. GREEN: UI numbers equal real server responses.
- <b>Конкретный отрицательный сценарий:</b> Created count/train/reviews/topics нельзя подменять local event count; сохранение period filter. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0063 / наблюдаемый pass-fail:</b> Created count/train/reviews/topics нельзя подменять local event count; сохранение period filter. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть прежнюю read-only Statistics страницу без модификации event data.

### MIG-0064 — Домашняя аналитика и карточки активности

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G8 / STATS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0003, DIFF-0036, DIFF-0055; <code>AC-0064</code>; blockers: <b>PENDING</b> DEC-0001, DEC-0010. <b>Зависимости:</b> MIG-0009, MIG-0014, MIG-0017, MIG-0049, MIG-0062. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/App.tsx:90</code>, <code>web/src/training.tsx:435</code>, <code>web/src/App.tsx:71</code>, <code>web/src/library/library-page.tsx:107</code>, <code>internal/core/dashboard/query.go:241</code>. Donor: <code>src/App.tsx:307</code>, <code>src/HomePreview.tsx:344</code>, <code>src/home-data.ts:15</code>, <code>src/StatisticsPeriods.tsx:9</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Переиспользовать server totals и доступные events; отделить client derived от durable; общие time periods.
- <b>Checkpoint gap:</b> В App.tsx корень всё ещё LibraryPage. Донорский HomePreview не подключён; «Продолжить» отображается в production-версии Library/TrainingHome. DEC-0001 остаётся открытым.; Server periods/timezone unchanged; донорские Home timer и StatisticsPeriods не интегрированы, DEC-0010 pending.; Production progress остаётся server-backed; demo charCode synthetic progress donor не переносился. Новый statistics UI не реализован. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Построить donor Home/Overview/Topics/History на существующих server read models; карточки без агрегата обозначать no-data/not-supported, не использовать fixture events.
- <b>Неприкосновенно в production:</b> Statistics SQL/period days 1..366 and IANA timezone; demo fixed timezone must not leak into production.
- <b>RED → GREEN:</b> RED: empty/null, timezone boundary, Undo excluded, real event sums, no server aggregation. GREEN: UI numbers equal real server responses.
- <b>Конкретный отрицательный сценарий:</b> Несогласованность totals между Home/Library/Stats, stale login, empty account. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0064 / наблюдаемый pass-fail:</b> Несогласованность totals между Home/Library/Stats, stale login, empty account. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть прежнюю read-only Statistics страницу без модификации event data.

### MIG-0065 — Проверить analytics/observability без зависимости UI

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G8 / STATS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0049; <code>AC-0065</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0017, MIG-0049, MIG-0062. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/app/app.go:169</code>, <code>internal/app/app.go:178</code>, <code>internal/app/health.go:1</code>, <code>internal/platform/analytics/event.go:1</code>. Donor: <code>package.json:1</code>, <code>src/store.tsx:78</code>, <code>src/Statistics.tsx:93</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Сохранить Prometheus/ClickHouse NoopPublisher и не обращаться к ClickHouse напрямую из browser.
- <b>Checkpoint gap:</b> Go health/observability unchanged; донорский mock telemetry не перенесён. Не объявлять полную runtime parity без тестов. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Построить donor Home/Overview/Topics/History на существующих server read models; карточки без агрегата обозначать no-data/not-supported, не использовать fixture events.
- <b>Неприкосновенно в production:</b> Prometheus/ClickHouse Noop mode remains independent of UI presentation.
- <b>RED → GREEN:</b> RED: empty/null, timezone boundary, Undo excluded, real event sums, no server aggregation. GREEN: UI numbers equal real server responses.
- <b>Конкретный отрицательный сценарий:</b> ANALYTICS\_ENABLED=false не ломает API; отсутствующие агрегаты не измышляются. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0065 / наблюдаемый pass-fail:</b> ANALYTICS\_ENABLED=false не ломает API; отсутствующие агрегаты не измышляются. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть прежнюю read-only Statistics страницу без модификации event data.

### MIG-0066 — Перенести палитры, шрифты и семантические токены

- <b>Статус/приоритет/срез:</b> checkpoint <code>PARTIAL</code>; <code>P2</code>; G9 / APPEARANCE+MOTION; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0037; <code>AC-0066</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0012, MIG-0017, MIG-0028. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/styles.css:1</code>, <code>web/src/main.tsx:1</code>, <code>web/src/library/preferences.ts:3</code>, <code>web/src/atlas/appearance.ts:1</code>, <code>web/src/atlas/provider.tsx:32</code>. Donor: <code>src/appearance.ts:78</code>, <code>src/appearance.ts:185</code>, <code>src/Settings.tsx:113</code>, <code>src/appearance-bootstrap.ts:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Atlas theme tokens как visual layer; зафиксировать 7 текущих палитр, 3 font families, density и roots; не ломать legacy CSS.
- <b>Checkpoint gap:</b> Семь палитр, локальные шрифты, system mode и акценты перенесены; донорский полноценный Settings/preview не достигнут, visual review неполный. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>FINISH CURRENT SLICE</b>: сохранённая база уже содержит часть Atlas; дописать недостающие контролы/экраны, не заменяя working foundation. Развить уже внедрённые themes/tokens/select/FLIP до полного donor Settings, folder appearance, linked motion, keyboard/touch/reduced-motion; не переустанавливать рабочий foundation.
- <b>Неприкосновенно в production:</b> Appearance has 7 palettes, 3 fonts and local preferences; persistence scope must be explicit.
- <b>RED → GREEN:</b> RED: 320/375/420/768/1024/1440, keyboard focus, reduced motion, blur text, stale component, low FPS. GREEN: browser screenshots/video donor parity + accessible controls.
- <b>Конкретный отрицательный сценарий:</b> Theme switch/reload/light/dark, forced colors, contrast, unknown old prefs. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0066 / наблюдаемый pass-fail:</b> Theme switch/reload/light/dark, forced colors, contrast, unknown old prefs. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Отключить неисправный visual primitive с сохранением semantic control; оставить действующий user-scoped appearance state.
</content>
</page>
