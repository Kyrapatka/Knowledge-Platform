Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d0388155bd69c26567e65f9a as of 2026-11-14T17:33:21.332Z:
<page url="https://app.notion.com/p/41856bf1d0388155bd69c26567e65f9a">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 04 — MIG-0013…MIG-0018"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0013 — Сохранить legacy маршруты и возвратный контекст

- <b>Статус/приоритет/срез:</b> checkpoint <code>PARTIAL</code>; <code>P1</code>; G2 / SHELL+HOME; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0002; <code>AC-0013</code>; blockers: <b>PENDING</b> DEC-0001. <b>Зависимости:</b> MIG-0006, MIG-0009, MIG-0010, MIG-0011. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/App.tsx:83</code>, <code>web/src/library/folder-page.tsx:86</code>, <code>internal/webui/webui.go:17</code>, <code>web/src/App.tsx:65</code>, <code>web/src/App.tsx:71</code>. Donor: <code>src/library-navigation.ts:12</code>, <code>src/App.tsx:359</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Составить таблицу URL→screen, адаптер старых путей/параметров/секции, scroll restoration и безопасную адресацию folder ID.
- <b>Checkpoint gap:</b> Сохранён React Router и исходные пути; Atlas sidebar использует Link/NavLink. Hash route донора не перенесён; полнота Back/Forward/deep link пока частично проверена. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>FINISH CURRENT SLICE</b>: сохранённая база уже содержит часть Atlas; дописать недостающие контролы/экраны, не заменяя working foundation. Сохранить React Router и реальные URL/guard, адаптировать донорскую композицию к AtlasShell и server-derived Home/Continue; modal/sheet должны иметь cancel/focus restore/dirty state.
- <b>Неприкосновенно в production:</b> Действующие production routes и authentication flow не должны исчезнуть из-за hash routing donor.
- <b>RED → GREEN:</b> RED: deep link/reload/back, empty Home, canceled modal, focus trap, mobile navigation. GREEN: один текущий route и реальный server state.
- <b>Конкретный отрицательный сценарий:</b> URL из закладок и browser history открываются после login, invalid ID не ломает shell. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0013 / наблюдаемый pass-fail:</b> URL из закладок и browser history открываются после login, invalid ID не ломает shell. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть предыдущий route/shell компонент; не удалять deep links и сохранённые серверные сессии.

### MIG-0014 — Интегрировать HomePreview с настоящими данными

- <b>Статус/приоритет/срез:</b> checkpoint <code>BLOCKED</code>; <code>P1</code>; G2 / SHELL+HOME; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0003; <code>AC-0014</code>; blockers: <b>PENDING</b> DEC-0001. <b>Зависимости:</b> MIG-0006, MIG-0009, MIG-0010, MIG-0011. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/App.tsx:90</code>, <code>web/src/training.tsx:435</code>, <code>web/src/App.tsx:71</code>, <code>web/src/library/library-page.tsx:107</code>. Donor: <code>src/App.tsx:307</code>, <code>src/HomePreview.tsx:344</code>, <code>src/home-data.ts:15</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Питание recent/due/continue и actions только из доступных GET и active server session; не использовать фальшивые events/fixtures.
- <b>Checkpoint gap:</b> В App.tsx корень всё ещё LibraryPage. Донорский HomePreview не подключён; «Продолжить» отображается в production-версии Library/TrainingHome. DEC-0001 остаётся открытым. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>SAFE SUBSCOPE ONLY</b>: реализовать независимую UI-композицию и поддержанные API действия; не вводить unsupported durable transitions. Неподтверждённую часть оставить PENDING и не выставлять полный AC PASS. Сохранить React Router и реальные URL/guard, адаптировать донорскую композицию к AtlasShell и server-derived Home/Continue; modal/sheet должны иметь cancel/focus restore/dirty state.
- <b>Неприкосновенно в production:</b> Due/recent/active не брать из mock state; неверный next action может испортить training progress.
- <b>RED → GREEN:</b> RED: deep link/reload/back, empty Home, canceled modal, focus trap, mobile navigation. GREEN: один текущий route и реальный server state.
- <b>Конкретный отрицательный сценарий:</b> Новый пользователь видит empty, due корректен, continue ведёт в реальную сессию. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0014 / наблюдаемый pass-fail:</b> Новый пользователь видит empty, due корректен, continue ведёт в реальную сессию. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>BLOCKED</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть предыдущий route/shell компонент; не удалять deep links и сохранённые серверные сессии.

### MIG-0015 — Подключить глобальный поиск и переходы из Home

- <b>Статус/приоритет/срез:</b> checkpoint <code>BLOCKED</code>; <code>P1</code>; G2 / SHELL+HOME; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0004; <code>AC-0015</code>; blockers: <b>PENDING</b> DEC-0002. <b>Зависимости:</b> MIG-0006, MIG-0009, MIG-0010, MIG-0011. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/search/handler.go:1</code>, <code>internal/search/service.go:1</code>, <code>internal/core/dashboard/handler.go:74</code>, <code>web/src/library/folder-page.tsx:117</code>. Donor: <code>src/App.tsx:622</code>, <code>src/App.tsx:638</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Выполнить реальный поиск по API при наличии нужного endpoint; debounce, контролируемое abort, ownership, роль клавиатуры.
- <b>Checkpoint gap:</b> Global Search донора в production не появился; существующие search contracts не заменены локальными демо-результатами. DEC-0002 pending. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>SAFE SUBSCOPE ONLY</b>: реализовать независимую UI-композицию и поддержанные API действия; не вводить unsupported durable transitions. Неподтверждённую часть оставить PENDING и не выставлять полный AC PASS. Сохранить React Router и реальные URL/guard, адаптировать донорскую композицию к AtlasShell и server-derived Home/Continue; modal/sheet должны иметь cancel/focus restore/dirty state.
- <b>Неприкосновенно в production:</b> Due/recent/active не брать из mock state; неверный next action может испортить training progress.
- <b>RED → GREEN:</b> RED: deep link/reload/back, empty Home, canceled modal, focus trap, mobile navigation. GREEN: один текущий route и реальный server state.
- <b>Конкретный отрицательный сценарий:</b> Смена запроса/таймаут/нет результатов/большой ответ не выдаёт stale выдачу. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0015 / наблюдаемый pass-fail:</b> Смена запроса/таймаут/нет результатов/большой ответ не выдаёт stale выдачу. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>BLOCKED</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть предыдущий route/shell компонент; не удалять deep links и сохранённые серверные сессии.

### MIG-0016 — Унифицировать toast, modal, sheet и подтверждения

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G2 / SHELL+HOME; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0041; <code>AC-0016</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0006, MIG-0009, MIG-0010, MIG-0011. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/ui.tsx:88</code>, <code>web/src/editors.tsx:330</code>, <code>web/src/features/quick-import/components/quick-import.tsx:226</code>, <code>web/src/atlas/shell.tsx:92</code>, <code>web/src/atlas/shell.tsx:162</code>. Donor: <code>src/components.tsx:87</code>, <code>src/components.tsx:118</code>, <code>src/Editor.tsx:27</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Оставить дизайн Atlas, но сделать единые async состояния, focus-return, блокировку повтора, confirm destructive actions.
- <b>Checkpoint gap:</b> AtlasShell умеет off-canvas mobile menu с inert; донорские editor/workspace dialog/dirty-close ещё не интегрированы. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Сохранить React Router и реальные URL/guard, адаптировать донорскую композицию к AtlasShell и server-derived Home/Continue; modal/sheet должны иметь cancel/focus restore/dirty state.
- <b>Неприкосновенно в production:</b> ARIA, keyboard, focus trap/return, labels, Errors live regions, Escape/Enter, touch semantics.
- <b>RED → GREEN:</b> RED: deep link/reload/back, empty Home, canceled modal, focus trap, mobile navigation. GREEN: один текущий route и реальный server state.
- <b>Конкретный отрицательный сценарий:</b> Esc, Tab, Enter, click outside и мобильный sheet не теряют фокус или введённые данные. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0016 / наблюдаемый pass-fail:</b> Esc, Tab, Enter, click outside и мобильный sheet не теряют фокус или введённые данные. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть предыдущий route/shell компонент; не удалять deep links и сохранённые серверные сессии.

### MIG-0017 — Подключить реальный список папок и агрегаты

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0005; <code>AC-0017</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/types.ts:23</code>, <code>internal/core/folder/model/folder.go:10</code>, <code>web/src/editors.tsx:81</code>, <code>web/src/library/library-page.tsx:38</code>, <code>web/src/library/folder-card.tsx:11</code>. Donor: <code>src/model.ts:27</code>, <code>src/FolderEditor.tsx:55</code>, <code>src/store.tsx:122</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Загружать folder counts/plan status с GET /library; маппить id/title/template\_key и totals, не из fixture.
- <b>Checkpoint gap:</b> LibraryPage и FolderCard получили часть Atlas-композиции и grid/list, но FolderEditor, FolderPage и полноценный preview не заменены донорскими экранами. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> OwnerID, template\_key, config\_version, training\_config\_version; server validates schema, errors, delete.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Empty/success/loading/error и повторная загрузка корректны, counts совпадают с API. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0017 / наблюдаемый pass-fail:</b> Empty/success/loading/error и повторная загрузка корректны, counts совпадают с API. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0018 — Реализовать создание папок по типам шаблонов

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0005; <code>AC-0018</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/types.ts:23</code>, <code>internal/core/folder/model/folder.go:10</code>, <code>web/src/editors.tsx:81</code>, <code>web/src/library/library-page.tsx:38</code>, <code>web/src/library/folder-card.tsx:11</code>. Donor: <code>src/model.ts:27</code>, <code>src/FolderEditor.tsx:55</code>, <code>src/store.tsx:122</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Привязать Atlas FolderEditor к server create; подставлять server template defaults; не выдавать локально созданный UUID за persisted.
- <b>Checkpoint gap:</b> LibraryPage и FolderCard получили часть Atlas-композиции и grid/list, но FolderEditor, FolderPage и полноценный preview не заменены донорскими экранами. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> OwnerID, template\_key, config\_version, training\_config\_version; server validates schema, errors, delete.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Созданная папка доступна после reload; недопустимый template/title возвращает field errors. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0018 / наблюдаемый pass-fail:</b> Созданная папка доступна после reload; недопустимый template/title возвращает field errors. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.
</content>
</page>
