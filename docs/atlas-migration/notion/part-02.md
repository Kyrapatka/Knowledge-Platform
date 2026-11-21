Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d03881538f19f25f7d436363 as of 2026-11-14T17:33:05.487Z:
<page url="https://app.notion.com/p/41856bf1d03881538f19f25f7d436363">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 02 — MIG-0001…MIG-0006"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0001 — Фиксировать snapshot и инвентарь исходников

- <b>Статус/приоритет/срез:</b> checkpoint <code>PASS</code>; <code>P0</code>; G0 / BASELINE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0047; <code>AC-0001</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> независимый baseline. Mapping: <code>EXPLICIT_CROSSCUT_STAGE3</code>.
- <b>Current code evidence:</b> production: <code>web/package.json:1</code>, <code>web/src/main.tsx:1</code>, <code>internal/webui/webui.go:17</code>, <code>.github/workflows/ci.yml:1</code>, <code>web/src/App.tsx:1</code>. Donor: <code>package.json:1</code>, <code>src/App.tsx:684</code>, <code>src/appearance-bootstrap.ts:1</code>, <code>public/fonts/manifest.json:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Сверить SHA архивов, входные точки, source/legacy/historical и версии контрактов; закрепить допустимые изменения для каждого среза.
- <b>Checkpoint gap:</b> Донорский shell подключён к production entrypoint. В ZIP находятся tests и свидетельства bundle; Go served assets в checkpoint заявлены проверенными, в текущем сравнении сервер не запускался. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>VERIFY / PRESERVE</b>: уже выполнено по checkpoint; не переделывать. Запустить регрессию после изменения других экранов, при FAIL исправлять точечный дефект. Фиксировать hash-anchored source baseline, routes/control candidates, disposable QA data и отдельные исходные сбои Go/OpenAPI/CRAM; не менять production algorithms ради зелёной сводки.
- <b>Неприкосновенно в production:</b> Go webui serves web/dist; router fallback, cache and release rolling keep production available.
- <b>RED → GREEN:</b> RED: drift/missing feature ledger/неподнятый QA server обнаруживается проверкой. GREEN: snapshot, build и evidence reproduciable.
- <b>Конкретный отрицательный сценарий:</b> Повторный SHA совпадает; изменённый ZIP блокирует использование старых выводов. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0001 / наблюдаемый pass-fail:</b> Повторный SHA совпадает; изменённый ZIP блокирует использование старых выводов. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>PASS</code> — заново не подтверждён.
- <b>Rollback:</b> Не менять source/DB при аудите; удалить только созданные QA fixtures без затрагивания рабочей БД.

### MIG-0002 — Получить воспроизводимую baseline сборку двух приложений

- <b>Статус/приоритет/срез:</b> checkpoint <code>PASS</code>; <code>P0</code>; G0 / BASELINE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0047, DIFF-0048; <code>AC-0002</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> независимый baseline. Mapping: <code>EXPLICIT_CROSSCUT_STAGE3</code>.
- <b>Current code evidence:</b> production: <code>web/package.json:1</code>, <code>web/src/main.tsx:1</code>, <code>internal/webui/webui.go:17</code>, <code>.github/workflows/ci.yml:1</code>, <code>web/src/App.tsx:1</code>. Donor: <code>package.json:1</code>, <code>src/App.tsx:684</code>, <code>src/appearance-bootstrap.ts:1</code>, <code>public/fonts/manifest.json:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Собирать каждый проект в изолированном окружении, фиксировать Node/Go, статические ошибки, скриншоты и хэши assets.
- <b>Checkpoint gap:</b> Донорский shell подключён к production entrypoint. В ZIP находятся tests и свидетельства bundle; Go served assets в checkpoint заявлены проверенными, в текущем сравнении сервер не запускался.; Добавлены Playwright tests и QA helper. В предыдущем checkpoint заявлено 45/45, но только 4 real Go/PostgreSQL и 41 fixture; полная интеграционная regression не пройдена в этой работе. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>VERIFY / PRESERVE</b>: уже выполнено по checkpoint; не переделывать. Запустить регрессию после изменения других экранов, при FAIL исправлять точечный дефект. Фиксировать hash-anchored source baseline, routes/control candidates, disposable QA data и отдельные исходные сбои Go/OpenAPI/CRAM; не менять production algorithms ради зелёной сводки.
- <b>Неприкосновенно в production:</b> Go webui serves web/dist; router fallback, cache and release rolling keep production available.
- <b>RED → GREEN:</b> RED: drift/missing feature ledger/неподнятый QA server обнаруживается проверкой. GREEN: snapshot, build и evidence reproduciable.
- <b>Конкретный отрицательный сценарий:</b> Не объявлять PASS без реального выполнения; фиксировать missing toolchain как BLOCKED. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0002 / наблюдаемый pass-fail:</b> Не объявлять PASS без реального выполнения; фиксировать missing toolchain как BLOCKED. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>PASS</code> — заново не подтверждён.
- <b>Rollback:</b> Не менять source/DB при аудите; удалить только созданные QA fixtures без затрагивания рабочей БД.

### MIG-0003 — Поднять одноразовую тестовую серверную среду

- <b>Статус/приоритет/срез:</b> checkpoint <code>PASS</code>; <code>P0</code>; G0 / BASELINE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0048, DIFF-0049; <code>AC-0003</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> независимый baseline. Mapping: <code>EXPLICIT_CROSSCUT_STAGE3</code>.
- <b>Current code evidence:</b> production: <code>web/playwright.config.ts:1</code>, <code>.github/workflows/ci.yml:1</code>, <code>internal/core/training/handler/pool_threshold_test.go:1</code>, <code>internal/core/importing/material/service_integration_test.go:1</code>, <code>web/tests/atlas-migration.spec.ts:1</code>. Donor: <code>playwright.config.ts:1</code>, <code>tests/core.test.ts:1</code>, <code>tests/run-core.mjs:1</code>, <code>package.json:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Запустить только disposable PostgreSQL с тестовыми миграциями, фикстурами и учётными записями; проверить веб-происхождение и health.
- <b>Checkpoint gap:</b> Добавлены Playwright tests и QA helper. В предыдущем checkpoint заявлено 45/45, но только 4 real Go/PostgreSQL и 41 fixture; полная интеграционная regression не пройдена в этой работе.; Go health/observability unchanged; донорский mock telemetry не перенесён. Не объявлять полную runtime parity без тестов. (классы Stage2 presentation: <code>PARTIALLY_PORTED, NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>VERIFY / PRESERVE</b>: уже выполнено по checkpoint; не переделывать. Запустить регрессию после изменения других экранов, при FAIL исправлять точечный дефект. Фиксировать hash-anchored source baseline, routes/control candidates, disposable QA data и отдельные исходные сбои Go/OpenAPI/CRAM; не менять production algorithms ради зелёной сводки.
- <b>Неприкосновенно в production:</b> Go webui serves web/dist; router fallback, cache and release rolling keep production available.
- <b>RED → GREEN:</b> RED: drift/missing feature ledger/неподнятый QA server обнаруживается проверкой. GREEN: snapshot, build и evidence reproduciable.
- <b>Конкретный отрицательный сценарий:</b> Проверить пустого и заполненного пользователя, /live,/ready; не обращаться к пользовательской БД. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0003 / наблюдаемый pass-fail:</b> Проверить пустого и заполненного пользователя, /live,/ready; не обращаться к пользовательской БД. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>PASS</code> — заново не подтверждён.
- <b>Rollback:</b> Не менять source/DB при аудите; удалить только созданные QA fixtures без затрагивания рабочей БД.

### MIG-0004 — Сверить зависимые библиотеки и конфликты CSS

- <b>Статус/приоритет/срез:</b> checkpoint <code>PASS</code>; <code>P1</code>; G0 / BASELINE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0047; <code>AC-0004</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> независимый baseline. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/package.json:1</code>, <code>web/src/main.tsx:1</code>, <code>internal/webui/webui.go:17</code>, <code>.github/workflows/ci.yml:1</code>, <code>web/src/App.tsx:1</code>. Donor: <code>package.json:1</code>, <code>src/App.tsx:684</code>, <code>src/appearance-bootstrap.ts:1</code>, <code>public/fonts/manifest.json:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Сопоставить React/TS/Vite, router, animation/icon libraries; выбрать единую версионную матрицу, сохранить lockfile и порядок import CSS.
- <b>Checkpoint gap:</b> Донорский shell подключён к production entrypoint. В ZIP находятся tests и свидетельства bundle; Go served assets в checkpoint заявлены проверенными, в текущем сравнении сервер не запускался. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>VERIFY / PRESERVE</b>: уже выполнено по checkpoint; не переделывать. Запустить регрессию после изменения других экранов, при FAIL исправлять точечный дефект. Фиксировать hash-anchored source baseline, routes/control candidates, disposable QA data и отдельные исходные сбои Go/OpenAPI/CRAM; не менять production algorithms ради зелёной сводки.
- <b>Неприкосновенно в production:</b> Single React/DOM runtime, locked dependencies and ordered CSS cascade, no forgotten legacy routes.
- <b>RED → GREEN:</b> RED: drift/missing feature ledger/неподнятый QA server обнаруживается проверкой. GREEN: snapshot, build и evidence reproduciable.
- <b>Конкретный отрицательный сценарий:</b> Проверить чистую install/build и отсутствие duplicate React/DOM runtime. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0004 / наблюдаемый pass-fail:</b> Проверить чистую install/build и отсутствие duplicate React/DOM runtime. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>PASS</code> — заново не подтверждён.
- <b>Rollback:</b> Не менять source/DB при аудите; удалить только созданные QA fixtures без затрагивания рабочей БД.

### MIG-0005 — Создать тестовую матрицу регрессий и feature parity

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G0 / BASELINE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0048; <code>AC-0005</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> независимый baseline. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/playwright.config.ts:1</code>, <code>.github/workflows/ci.yml:1</code>, <code>internal/core/training/handler/pool_threshold_test.go:1</code>, <code>internal/core/importing/material/service_integration_test.go:1</code>, <code>web/tests/atlas-migration.spec.ts:1</code>. Donor: <code>playwright.config.ts:1</code>, <code>tests/core.test.ts:1</code>, <code>tests/run-core.mjs:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Зафиксировать на двух snapshot список пользовательских путей, API, controls, отрицательных состояний, контрольных снимков до изменений.
- <b>Checkpoint gap:</b> Добавлены Playwright tests и QA helper. В предыдущем checkpoint заявлено 45/45, но только 4 real Go/PostgreSQL и 41 fixture; полная интеграционная regression не пройдена в этой работе. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Фиксировать hash-anchored source baseline, routes/control candidates, disposable QA data и отдельные исходные сбои Go/OpenAPI/CRAM; не менять production algorithms ради зелёной сводки.
- <b>Неприкосновенно в production:</b> Server errors/timeout/abort, draft preservation, safe retry, dedup and concurrency.
- <b>RED → GREEN:</b> RED: drift/missing feature ledger/неподнятый QA server обнаруживается проверкой. GREEN: snapshot, build и evidence reproduciable.
- <b>Конкретный отрицательный сценарий:</b> Каждый route/контрол имеет будущий AC или documented NO\_ACTION; фиксируется покрытие и нерешённые требования. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0005 / наблюдаемый pass-fail:</b> Каждый route/контрол имеет будущий AC или documented NO\_ACTION; фиксируется покрытие и нерешённые требования. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Не менять source/DB при аудите; удалить только созданные QA fixtures без затрагивания рабочей БД.

### MIG-0006 — Встроить реальную login/register форму в оболочку Atlas

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P0</code>; G1 / AUTH+STATE; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0001; <code>AC-0006</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0001, MIG-0002, MIG-0003, MIG-0005. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/auth.tsx:34</code>, <code>web/src/api.ts:44</code>, <code>internal/auth/handler/browser.go:29</code>, <code>web/src/atlas/shell.tsx:26</code>, <code>web/src/atlas/shell.tsx:153</code>. Donor: <code>src/App.tsx:352</code>, <code>src/App.tsx:595</code>, <code>src/store.tsx:346</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Использовать existing auth Provider и browser auth endpoints; демонстрационный вход заменить реальным session gate без подмены демо-пользователем.
- <b>Checkpoint gap:</b> AtlasShell и AppearanceProvider используют production useAuth; mock login не внедрён. Форма/полный auth UX донора не перенесены; все auth negative cases не подтверждены. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Использовать существующие web/src/auth.tsx и web/src/api.ts; разделить server authoritative данные и локальный view-state, устранить stale/out-of-order ответы, проверять permissions и user cache isolation.
- <b>Неприкосновенно в production:</b> JWT access хранится в памяти API-клиента; браузерный refresh использует cookie. Не дублировать секреты в localStorage.
- <b>RED → GREEN:</b> RED: wrong/expired credentials, refresh race, чужие ID, 401/403/409, stale reply. GREEN: реальная API сеть, отсутствие чужих данных, сохранность draft.
- <b>Конкретный отрицательный сценарий:</b> Отказ при неправильном пароле; refresh после reload; по logout нет доступа к защищённым данным. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0006 / наблюдаемый pass-fail:</b> Отказ при неправильном пароле; refresh после reload; по logout нет доступа к защищённым данным. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Сохранить прежний AuthProvider/transport; откатить только оболочку, adapters и query hooks без logout-all пользователей.
</content>
</page>
