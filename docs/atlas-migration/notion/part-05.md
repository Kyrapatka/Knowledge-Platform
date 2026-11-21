Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d03881dd835ecd6f19f65d55 as of 2026-11-14T17:33:21.353Z:
<page url="https://app.notion.com/p/41856bf1d03881dd835ecd6f19f65d55">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 05 — MIG-0019…MIG-0024"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0019 — Реализовать редактирование/удаление папок и защиту

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0005; <code>AC-0019</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016, MIG-0017. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/types.ts:23</code>, <code>internal/core/folder/model/folder.go:10</code>, <code>web/src/editors.tsx:81</code>, <code>web/src/library/library-page.tsx:38</code>, <code>web/src/library/folder-card.tsx:11</code>. Donor: <code>src/model.ts:27</code>, <code>src/FolderEditor.tsx:55</code>, <code>src/store.tsx:122</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Привязать PATCH/DELETE к серверу, сохранять server config\_version, подтверждения, защиту от двойного клика.
- <b>Checkpoint gap:</b> LibraryPage и FolderCard получили часть Atlas-композиции и grid/list, но FolderEditor, FolderPage и полноценный preview не заменены донорскими экранами. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> OwnerID, template\_key, config\_version, training\_config\_version; server validates schema, errors, delete.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> При 404/403/409 нет локального удаления; отсутствие удаления чужой папки. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0019 / наблюдаемый pass-fail:</b> При 404/403/409 нет локального удаления; отсутствие удаления чужой папки. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0020 — Сохранить настройку workshop и card schema

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0012; <code>AC-0020</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016, MIG-0019. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/fields.tsx:77</code>, <code>web/src/editors.tsx:81</code>, <code>internal/core/folder/workshop/service/service.go:69</code>. Donor: <code>src/FolderEditor.tsx:126</code>, <code>src/Editor.tsx:215</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Разделить оформление UI и изменение server schema, использовать workshop валидатор, обновлять config\_version.
- <b>Checkpoint gap:</b> Workshop/schema из production сохранён без нового donor FolderEditor; нельзя упростить сохранение полей конфигурации. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> OwnerID, template\_key, config\_version, training\_config\_version; server validates schema, errors, delete.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Не потерять card fields/metadata при смене schema; конфликт версий сообщается явно. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0020 / наблюдаемый pass-fail:</b> Не потерять card fields/metadata при смене schema; конфликт версий сообщается явно. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0021 — Секции и категории: адаптер данных и решение о хранении

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0006; <code>AC-0021</code>; blockers: <b>PENDING</b> DEC-0003. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/library/preferences.ts:43</code>, <code>web/src/library/preferences.ts:141</code>, <code>web/src/library/folder-bulk-actions.tsx:175</code>, <code>web/src/library/library-page.tsx:184</code>, <code>web/src/library/library-page.tsx:207</code>. Donor: <code>src/model.ts:40</code>, <code>src/store.tsx:107</code>, <code>src/Library.tsx:1237</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Разделить существующие production sections/topics и donor Section.sectionId; определить есть ли durable CRUD до реализации backend changes.
- <b>Checkpoint gap:</b> All/Sections и Favorites сохранили production local preferences; Atlas-композиция секций и стандарты оформления не завершены, cross-device semantics не утверждена. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> Локальное sectionId donor не доказывает существование server-managed sections CRUD; нужны контракт и решение.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Проверить создание/переименование/удаление секций, orphan folders и reload; недоказанный server CRUD требует DEC. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0021 / наблюдаемый pass-fail:</b> Проверить создание/переименование/удаление секций, orphan folders и reload; недоказанный server CRUD требует DEC. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0022 — Перемещение папок между секциями и breadcrumbs

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0006; <code>AC-0022</code>; blockers: <b>PENDING</b> DEC-0003. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016, MIG-0021. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/library/preferences.ts:43</code>, <code>web/src/library/preferences.ts:141</code>, <code>web/src/library/folder-bulk-actions.tsx:175</code>, <code>web/src/library/library-page.tsx:184</code>, <code>web/src/library/library-page.tsx:207</code>. Donor: <code>src/model.ts:40</code>, <code>src/store.tsx:107</code>, <code>src/Library.tsx:1237</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Согласовать допустимую server модель секций; при отсутствии endpoint блокировать fake move и запросить решение.
- <b>Checkpoint gap:</b> All/Sections и Favorites сохранили production local preferences; Atlas-композиция секций и стандарты оформления не завершены, cross-device semantics не утверждена. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> Локальное sectionId donor не доказывает существование server-managed sections CRUD; нужны контракт и решение.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> После переезда deep-link, back и selected state корректны; чужие папки нельзя перемещать. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0022 / наблюдаемый pass-fail:</b> После переезда deep-link, back и selected state корректны; чужие папки нельзя перемещать. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0023 — Поиск, фильтры и сортировка материалов

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0046; <code>AC-0023</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/library/folder-page.tsx:117</code>, <code>internal/core/dashboard/handler.go:68</code>, <code>web/src/library/material-bulk-actions.tsx:36</code>, <code>web/src/library/library-page.tsx:232</code>, <code>web/src/library/library-page.tsx:268</code>. Donor: <code>src/Library.tsx:369</code>, <code>src/Library.tsx:385</code>, <code>src/MaterialWorkspace.tsx:1</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Отобразить UI search/sort в GET /library/folders/:id/materials с проверкой server enums/limit/offset; различить клиентский фильтр.
- <b>Checkpoint gap:</b> Production search/sort/filter и bulk selection остались в LibraryPage; алгоритм поиска и select-all не должен превращаться в donor in-memory filter. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> Server paging limit 1..200; offset max 1e6; sort whitelist и ownership, abort stale запросов.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Быстрая смена сортировки, 200+ записей, пустой результат, stale request и неверные query. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0023 / наблюдаемый pass-fail:</b> Быстрая смена сортировки, 200+ записей, пустой результат, stale request и неверные query. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.

### MIG-0024 — Пагинация, selection и grid/list представления

- <b>Статус/приоритет/срез:</b> checkpoint <code>PARTIAL</code>; <code>P1</code>; G3 / LIBRARY; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0039, DIFF-0046; <code>AC-0024</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0009, MIG-0010, MIG-0012, MIG-0016, MIG-0023. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/library/library-page.tsx:35</code>, <code>web/src/library/folder-card.tsx:1</code>, <code>web/src/library/folder-page.tsx:45</code>, <code>web/src/library/library-page.tsx:38</code>, <code>web/src/library/library-page.tsx:281</code>. Donor: <code>src/Library.tsx:98</code>, <code>src/spatial-motion.ts:49</code>, <code>src/spatial-motion.ts:139</code>, <code>src/gooey-layout.ts:23</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Связать selection с server-page IDs, хранить view state отдельно; сохранить FLIP layout для grid/list.
- <b>Checkpoint gap:</b> Реализованы grid/list (2 вида) и reused gooey-layout; донор имеет 4 вида и несколько переходов, полная motion parity не показана. Focus/selection и reduced-motion учтены в коде.; Production search/sort/filter и bulk selection остались в LibraryPage; алгоритм поиска и select-all не должен превращаться в donor in-memory filter. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>FINISH CURRENT SLICE</b>: сохранённая база уже содержит часть Atlas; дописать недостающие контролы/экраны, не заменяя working foundation. Перенести полный визуальный workspace донора (4 вида, sections, preview, toolbar, FLIP/spatial) поверх реального LibraryContext и DTO; серверные CRUD и permission checks не менять.
- <b>Неприкосновенно в production:</b> Server paging limit 1..200; offset max 1e6; sort whitelist и ownership, abort stale запросов.
- <b>RED → GREEN:</b> RED: create/edit/delete, 403/404/409, 200+ folders, filters, section move, grid↔list, missing preview. GREEN: same authoritative IDs after reload.
- <b>Конкретный отрицательный сценарий:</b> Выделение не применяется к скрытым/чужим IDs; reflow не ломает порядок и доступность. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0024 / наблюдаемый pass-fail:</b> Выделение не применяется к скрытым/чужим IDs; reflow не ломает порядок и доступность. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Library/Folder страницы по route/feature flag, не отменяя успешные CRUD-записи.
</content>
</page>
