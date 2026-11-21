Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d03881c0b8fdf0b128830e5a as of 2026-11-14T17:33:21.390Z:
<page url="https://app.notion.com/p/41856bf1d03881c0b8fdf0b128830e5a">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 07 — MIG-0031…MIG-0036"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
### MIG-0031 — Редактор формул и упражнений

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G4 / EDITORS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0014; <code>AC-0031</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0017, MIG-0027, MIG-0029. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/types.ts:192</code>, <code>web/src/editors.tsx:729</code>, <code>internal/core/training/handler/handler.go:32</code>. Donor: <code>src/model.ts:23</code>, <code>src/Editor.tsx:245</code>, <code>src/components.tsx:395</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Интегрировать exercises CRUD с отдельным API; отличать локальные exercises\[\] от server resource IDs.
- <b>Checkpoint gap:</b> Формулы/версии остались production; донорская редакторская композиция не подключена. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Встроить донорские editor/drawer/live preview в production materials, workshop, profiles, formulas, Markdown; поля/версии/nullable/enums из серверного DTO без потерь.
- <b>Неприкосновенно в production:</b> Field schema vs donor q/a/full/examples/source/code/exercises must be explicitly mapped and validated.
- <b>RED → GREEN:</b> RED: round-trip всех полей, invalid/empty/null, concurrent edit, wrong formula version, XSS/links. GREEN: server GET возвращает те же values/metadata.
- <b>Конкретный отрицательный сценарий:</b> Добавление/редактирование/удаление, отсутствие упражнений, ответ и подсказка; reload и ошибки. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0031 / наблюдаемый pass-fail:</b> Добавление/редактирование/удаление, отсутствие упражнений, ответ и подсказка; reload и ошибки. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy редактор, сохранить schema и уже записанные material changes, не запускать destructive migrations.

### MIG-0032 — Bulk copy/delete/metadata материалов с receipts

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G4 / EDITORS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0010; <code>AC-0032</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0017, MIG-0027, MIG-0029. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/material/bulk/service.go:54</code>, <code>internal/core/material/bulk/service.go:111</code>, <code>web/src/library/folder-bulk-actions.tsx:47</code>, <code>web/src/library/material-bulk-actions.tsx:36</code>, <code>web/src/library/library-page.tsx:320</code>. Donor: <code>src/store.tsx:176</code>, <code>src/Library.tsx:393</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Использовать только поддержанные server actions copy/delete/metadata, command\_id и ограничения max100; не притворяться, что move поддержан.
- <b>Checkpoint gap:</b> Реальный FolderBulkActions остался в LibraryPage, выделение/toolbar частично оформлены; реальные bulk limits/receipt/partial errors не менялись. (классы Stage2 presentation: <code>PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Встроить донорские editor/drawer/live preview в production materials, workshop, profiles, formulas, Markdown; поля/версии/nullable/enums из серверного DTO без потерь.
- <b>Неприкосновенно в production:</b> Material bulk server supports copy/delete/metadata with 1..100 unique IDs and command\_id; move не считать реализованным.
- <b>RED → GREEN:</b> RED: round-trip всех полей, invalid/empty/null, concurrent edit, wrong formula version, XSS/links. GREEN: server GET возвращает те же values/metadata.
- <b>Конкретный отрицательный сценарий:</b> 101 объект, дубликаты, повтор command\_id, неверная target folder/owner, частичный выбор. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0032 / наблюдаемый pass-fail:</b> 101 объект, дубликаты, повтор command\_id, неверная target folder/owner, частичный выбор. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy редактор, сохранить schema и уже записанные material changes, не запускать destructive migrations.

### MIG-0033 — Bulk move/пакетная обработка папок как отдельное решение

- <b>Статус/приоритет/срез:</b> checkpoint <code>BLOCKED</code>; <code>P1</code>; G4 / EDITORS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0009, DIFF-0010; <code>AC-0033</code>; blockers: <b>PENDING</b> DEC-0005. <b>Зависимости:</b> MIG-0017, MIG-0027, MIG-0032. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/material/bulk/service.go:54</code>, <code>web/src/library/material-bulk-actions.tsx:9</code>, <code>internal/core/material/bulk/service.go:111</code>, <code>web/src/library/folder-bulk-actions.tsx:47</code>, <code>web/src/library/material-bulk-actions.tsx:36</code>. Donor: <code>src/store.tsx:233</code>, <code>src/Library.tsx:1063</code>, <code>src/store.tsx:176</code>, <code>src/Library.tsx:393</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Сравнить UI move для материалов/папок с backend; move при отсутствии подтверждённого route — отдельный DEC или compose safe операций.
- <b>Checkpoint gap:</b> Операция move из donor store не интегрирована; bulk API production не расширялся. Нельзя имитировать move как локальную перестановку.; Реальный FolderBulkActions остался в LibraryPage, выделение/toolbar частично оформлены; реальные bulk limits/receipt/partial errors не менялись. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI, PARTIALLY_PORTED</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>SAFE SUBSCOPE ONLY</b>: реализовать независимую UI-композицию и поддержанные API действия; не вводить unsupported durable transitions. Неподтверждённую часть оставить PENDING и не выставлять полный AC PASS. Встроить донорские editor/drawer/live preview в production materials, workshop, profiles, formulas, Markdown; поля/версии/nullable/enums из серверного DTO без потерь.
- <b>Неприкосновенно в production:</b> Material bulk server supports copy/delete/metadata with 1..100 unique IDs and command\_id; move не считать реализованным.
- <b>RED → GREEN:</b> RED: round-trip всех полей, invalid/empty/null, concurrent edit, wrong formula version, XSS/links. GREEN: server GET возвращает те же values/metadata.
- <b>Конкретный отрицательный сценарий:</b> Запретить silent copy+delete без транзакции; отказ/повтор/частичная ошибка не теряют originals. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0033 / наблюдаемый pass-fail:</b> Запретить silent copy+delete без транзакции; отказ/повтор/частичная ошибка не теряют originals. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>BLOCKED</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy редактор, сохранить schema и уже записанные material changes, не запускать destructive migrations.

### MIG-0034 — Поддержать metadata, interview profile и copy question

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G4 / EDITORS; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0013, DIFF-0034; <code>AC-0034</code>; blockers: нет решения, блокирующего всю задачу. <b>Зависимости:</b> MIG-0017, MIG-0027. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>web/src/interview-types.ts:153</code>, <code>web/src/interview-editor.tsx:1</code>, <code>internal/core/interview/handler.go:22</code>, <code>web/src/library/copy-dialog.tsx:21</code>, <code>web/src/library/copy-dialog.tsx:54</code>. Donor: <code>src/model.ts:18</code>, <code>src/Editor.tsx:208</code>, <code>src/Sessions.tsx:594</code>, <code>src/store.tsx:243</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Встроить профиль вопроса/копирование в редактор, map source, concepts, deep metadata и owner guards.
- <b>Checkpoint gap:</b> Profile/concept/bank формы остались production; donor mock редактирование не подключено.; Copy Question production неизменён; UI donor action не подключён. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Встроить донорские editor/drawer/live preview в production materials, workshop, profiles, formulas, Markdown; поля/версии/nullable/enums из серверного DTO без потерь.
- <b>Неприкосновенно в production:</b> Profiles/concepts/copy/bulk question bank separate from material CRUD, with server ownership.
- <b>RED → GREEN:</b> RED: round-trip всех полей, invalid/empty/null, concurrent edit, wrong formula version, XSS/links. GREEN: server GET возвращает те же values/metadata.
- <b>Конкретный отрицательный сценарий:</b> Copy не перезаписывает target, profile сохраняется, чужой вопрос не доступен. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0034 / наблюдаемый pass-fail:</b> Copy не перезаписывает target, profile сохраняется, чужой вопрос не доступен. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy редактор, сохранить schema и уже записанные material changes, не запускать destructive migrations.

### MIG-0035 — Импорт папки JSON: проверка формата и preview

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G5 / IMPORT; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0020, DIFF-0051; <code>AC-0035</code>; blockers: <b>PENDING</b> DEC-0006, DEC-0011. <b>Зависимости:</b> MIG-0029. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/folder/importer/spec.go:18</code>, <code>internal/core/folder/importer/spec.go:68</code>, <code>internal/app/app.go:271</code>, <code>internal/core/folder/importer/service.go:51</code>, <code>internal/core/folder/importer/service.go:120</code>. Donor: <code>src/folder-import-model.ts:3</code>, <code>src/folder-import-model.ts:84</code>, <code>src/FolderImport.tsx:41</code>, <code>src/store.tsx:258</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> Подключить validate endpoint, format\_version=1, ограничения 10 MiB/5000, schema и конфликт дублей.
- <b>Checkpoint gap:</b> Server folder import validate/commit сохранён; полная донорская компоновка FolderImport не подключена.; Folder import не получил Quick Import receipt автоматически. Повтор после timeout должен требовать отдельной проверенной стратегии; DEC-0011 pending. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести UX source→review→validate→commit→result, оставив настоящий parser/draft/commit/receipt; source spans, duplicates, disabled submit, timeout recovery и Start Over.
- <b>Неприкосновенно в production:</b> JSON Folder Import format\_version=1, max 5000 items, max file 10 MiB; validation не равна commit.
- <b>RED → GREEN:</b> RED: bad line span, duplicate, 500 items, empty batch, double submit, timeout after server commit. GREEN: корректный receipt/DB и восстановление черновика.
- <b>Конкретный отрицательный сценарий:</b> Invalid JSON, extension/size, missing short\_answer, дубли, cancelled preview; ничего не сохраняется. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0035 / наблюдаемый pass-fail:</b> Invalid JSON, extension/size, missing short\_answer, дубли, cancelled preview; ничего не сохраняется. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Quick Import UI и серверные validate/commit; не пытаться «откатывать» частично принятый запрос через локальный reset.

### MIG-0036 — Импорт папки JSON: транзакционный commit

- <b>Статус/приоритет/срез:</b> checkpoint <code>NOT_RUN</code>; <code>P1</code>; G5 / IMPORT; <b>новый runtime результат:</b> <code>NOT_RUN</code>.
- <b>Связи:</b> DIFF-0020, DIFF-0051; <code>AC-0036</code>; blockers: <b>PENDING</b> DEC-0006, DEC-0011. <b>Зависимости:</b> MIG-0029, MIG-0035. Mapping: <code>STAGE2_CANDIDATE</code>.
- <b>Current code evidence:</b> production: <code>internal/core/folder/importer/spec.go:18</code>, <code>internal/core/folder/importer/spec.go:68</code>, <code>internal/app/app.go:271</code>, <code>internal/core/folder/importer/service.go:51</code>, <code>internal/core/folder/importer/service.go:120</code>. Donor: <code>src/folder-import-model.ts:3</code>, <code>src/folder-import-model.ts:84</code>, <code>src/FolderImport.tsx:41</code>, <code>src/store.tsx:258</code>. Source bounds checked, behavior needs call-chain review.
- <b>Цель / пользовательский исход:</b> После server validate выполнить import POST, получать реальные folder/material IDs и navigation; повтор не должен создавать дубли.
- <b>Checkpoint gap:</b> Server folder import validate/commit сохранён; полная донорская компоновка FolderImport не подключена.; Folder import не получил Quick Import receipt автоматически. Повтор после timeout должен требовать отдельной проверенной стратегии; DEC-0011 pending. (классы Stage2 presentation: <code>NOT_PORTED_OR_NO_NEW_UI</code>; не runtime доказательство).
- <b>Порядок реализации:</b> <b>IMPLEMENT & TEST</b>: новый UI-срез для этого checkpoint не подтверждён; выполнить полный тестируемый vertical integration, а не mock screenshot. Перенести UX source→review→validate→commit→result, оставив настоящий parser/draft/commit/receipt; source spans, duplicates, disabled submit, timeout recovery и Start Over.
- <b>Неприкосновенно в production:</b> JSON Folder Import format\_version=1, max 5000 items, max file 10 MiB; validation не равна commit.
- <b>RED → GREEN:</b> RED: bad line span, duplicate, 500 items, empty batch, double submit, timeout after server commit. GREEN: корректный receipt/DB и восстановление черновика.
- <b>Конкретный отрицательный сценарий:</b> Server reject/timeout/reload, counts после commit, отсутствуют частично созданные ресурсы. Кроме того — 401/403, empty/loading, cancel/reload, retry/double-submit, stale response, mobile keyboard и <code>prefers-reduced-motion</code> по применимости.
- <b>AC-0036 / наблюдаемый pass-fail:</b> Server reject/timeout/reload, counts после commit, отсутствуют частично созданные ресурсы. Oracle: server GET/DB fixture (если durable), текущий браузерный DOM+network trace (если UI), unit/contract tests (если static). PASS только при наблюдении; test source без запуска = <code>NOT_RUN</code>. Проверка реальным API/DB после reload для durable data; для pure visual — browser DOM + screenshot/video + keyboard/reduced motion. Предыдущий AC status <code>NOT_RUN</code> — заново не подтверждён.
- <b>Rollback:</b> Вернуть legacy Quick Import UI и серверные validate/commit; не пытаться «откатывать» частично принятый запрос через локальный reset.
</content>
</page>
