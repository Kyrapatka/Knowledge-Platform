# Quick Import: explicit Start again

Scope: allow deliberate local abandonment of an ordinary or unconfirmed import without changing server data, duplicate policy, parser or API.

FR-01..10: Start again is available on recovery and active import screens. Confirmation is required. Unconfirmed operations explicitly warn that server work may already have completed, deleting the local draft does not cancel it or remove materials, and importing the same materials again can create duplicates. Cancel changes nothing. Confirm serializes behind in-flight local storage writes, discards only the exact observed user/folder revision, then resets source/type/cards/diagnostics/history/preview/selection/navigation and opens empty text Input. A storage failure retains the old state and offers retry. A new operation gets its own command ID.

Storage: introduce an explicit `discardDraft(key, expectedRevision)` path in the existing storage module; normal `deleteDraft` and safe retry retain their existing pending guards. Revision comparison remains atomic, including protection from another tab's newer draft.

Async safety: a generation token invalidates previous load/file/parse/preview/commit callbacks before discard. Queued autosaves skip invalid generations; in-flight writes finish before deletion. Every old catch/finally and post-await mutation checks the token. Failure keeps the old draft recoverable; success resets all import-owned state. Unmount also invalidates callbacks. Client-side abandonment never implies cancellation of server work.

RED: add browser behavior tests for ordinary and pending confirmations/cancel, storage deletion failure, stale preview and commit success/error, autosave race, scoped deletion and independent new ID; add storage CAS discard tests before implementation. GREEN: run these plus existing Quick Import/IndexedDB/editor/parser regressions, typecheck, formatting and production build. Check 320/360/390/430 px.

## Итоговый отчёт — 26 октября 2026

Статус: **COMPLETE** в пределах frontend-задачи Start again.

### Что исправлено

Кнопка доступна для обычного и незавершённого импорта, как на экране восстановления, так и в активном импорте. Раньше JSX отключал её через `disabled={!!restore.draft?.pending}`, а `deleteDraft` отдельно запрещал удалять неподтверждённую команду.

Теперь используется существующий Modal с настоящим подтверждением. Для обычного черновика сообщается о потере несохранённых исправлений; для незавершённой операции — о возможном сохранении на сервере, невозможности отменить её удалением черновика и риске повторов. Cancel оставляет данные без изменений. После подтверждения открывается пустой Input в режиме Text.

`discardDraft` — отдельный явно вызываемый путь в существующем модуле хранения. Удаление выполняется атомарно только для ключа текущих пользователя/папки и ожидаемой ревизии. Обычный `deleteDraft` и Retry same import сохраняют прежнюю защиту. Новая команда получает новый UUID. Запросов удаления серверных материалов нет.

Перед очисткой меняется поколение сессии. Все старые load/upload/parse/preview/commit, их catch/finally и отложенные автосохранения проверяют поколение. Начатые записи IndexedDB и очистка подтверждённой операции сериализованы; Start again ждёт их перед удалением. При ошибке удаления старое состояние сохраняется, ошибка видна в подтверждении, повторная попытка доступна. После успеха сбрасываются источник, тип ввода, draft, pending, диагностики, preview, результат, Undo/Redo и ссылки навигации; Review размонтируется, поэтому выбор/фильтры/страницы также сбрасываются. Размонтирование компонента инвалидирует callbacks и останавливает parser worker.

### Файлы

- `web/src/features/quick-import/components/quick-import.tsx` — подтверждение, сброс состояния, generation guards и очередь очистки.
- `web/src/features/quick-import/model/storage.ts` — явный discard с проверкой ревизии; существующее защищённое удаление сохранено.
- `web/src/features/quick-import/quick-import.css` — только локальные стили подтверждения, перенос текста, кнопки не меньше 44 px.
- `web/tests/quick-import-start-again.spec.ts` — 14 новых браузерных сценариев.
- `web/tests/quick-import/storage.test.mjs` — 2 новых проверки удаления и изоляции.
- `web/tests/quick-import-editor.spec.ts` — исправлено ожидание регрессии: исправленная карточка покидает Issues; тест возвращается в All и проверяет сохранённое значение.
- `web/tests/quick-import-ux.spec.ts` — только форматирование для успешной общей проверки исходников.
- `docs/quick-import-start-again.md` — спецификация и этот отчёт.

### Проверки и команды

Команды ниже выполнялись из корня репозитория, кроме отдельно указанной проверки форматирования.

| Проверка                         | Команда / результат                                                                                                                                                                                                                              | Статус  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| RED                              | Новые storage-тесты: 2 ожидаемых падения до добавления discard. На исходной production-сборке 2 E2E подтвердили отсутствие подтверждения обычного удаления и disabled при pending. Первую попытку с выключенным preview-сервером не считали RED. | PASS    |
| TypeScript                       | `node web/node_modules/typescript/bin/tsc --noEmit -p web/tsconfig.json`                                                                                                                                                                         | PASS    |
| Unit / parser regression         | `node web/node_modules/typescript/bin/tsc -p web/tsconfig.quick-import.json`, затем `node --test web/tests/quick-import/*.test.mjs web/tests/quick-import/reference/*.test.mjs` — 84/84                                                          | PASS    |
| Форматирование                   | Из `web`: `node node_modules/prettier/bin/prettier.cjs --check . --ignore-path ../.gitignore --ignore-path .prettierignore`                                                                                                                      | PASS    |
| OpenAPI                          | `node web/scripts/check-openapi.mjs` — 62 пути, 76 операций, ссылки разрешены                                                                                                                                                                    | PASS    |
| Production bundle                | `node web/node_modules/vite/bin/vite.js build web --config web/vite.config.ts --configLoader runner --outDir ../testAPI/start-again-build --emptyOutDir` — 1929 модулей, успешная сборка                                                         | PASS    |
| E2E / компоненты                 | Playwright + Edge, production preview на `http://127.0.0.1:18083`; 38 уникальных сценариев подтверждены, детали ниже                                                                                                                             | PASS    |
| Whitespace                       | `git diff --check`                                                                                                                                                                                                                               | PASS    |
| Отдельный ESLint                 | В package.json нет такого скрипта; используется Prettier и TypeScript                                                                                                                                                                            | NOT RUN |
| Реальный PostgreSQL / deployment | Для этой frontend-задачи не запускались                                                                                                                                                                                                          | NOT RUN |

Общий E2E-прогон: `node web/node_modules/@playwright/test/cli.js test quick-import.spec.ts quick-import-ux.spec.ts quick-import-storage.spec.ts quick-import-editor.spec.ts quick-import-start-again.spec.ts --config=web/playwright.config.ts --reporter=line --output=testAPI/start-again-final` с `E2E_BASE_URL=http://127.0.0.1:18083`.

Первый полный прогон дал 35/38: один старый тест ожидал поле уже исключённой из Issues карточки, два измеряли кнопку посреди анимации (43.95 px вместо окончательных 44 px). Исправлены только эти тестовые ожидания: возврат в All и polling окончательной геометрии. Повторно выполнены оба затронутых файла (`quick-import-editor.spec.ts`, `quick-import-start-again.spec.ts`): **16/16 PASS**. Все 3 первоначальных падения закрыты, суммарно подтверждены все 38 уникальных сценариев. Регрессии включают исходник, Undo/Redo, merge/split, дубликаты, восстановление, неизменную команду retry, 500 карточек и старый Folder Import.

Общая команда форматирования без ignore-path первоначально включала сгенерированный `.cache`; в итоговой проверке использованы существующие правила исключения репозитория. Исходники проходят проверку. Никакие новые зависимости не добавлялись.

### Browser verification

Настоящий браузер Edge и настоящий IndexedDB; HTTP API замокан. Проверены обычное удаление/отмена, предупреждение при незавершённом импорте, новое независимое command_id, сохранение материалов в API-фикстуре и отсутствие DELETE-запросов, перезагрузка после очистки, изоляция пользователя/папки, ошибка удаления и retry, поздние success/422/preview, сброс JSON/истории/диагностик/подтверждения, начатое автосохранение и одновременная очистка подтверждённого импорта. Подтверждение проверено при 320/360/390/430 px, включая размер кнопок и отсутствие горизонтального переполнения. Desktop/mobile screenshots просмотрены визуально.

Скриншоты: `.cache/start-again-desktop.png`, `.cache/start-again-mobile.png`. Временные сборки и результаты этого запуска перемещены в игнорируемую `.cache/start-again-validation/`; ранее существовавшие файлы testAPI не удалялись.

### Acceptance matrix

| Requirement                 | Implementation                                   | Test / Verification                                       | Result |
| --------------------------- | ------------------------------------------------ | --------------------------------------------------------- | ------ |
| AC-01 — обычный draft       | Доступная Start again                            | ordinary recovery                                         | Passed |
| AC-02 — pending             | Убрана блокировка; явный discard                 | pending recovery + 4 mobile cases                         | Passed |
| AC-03 — подтверждение       | Modal перед удалением                            | ordinary recovery, Cancel                                 | Passed |
| AC-04 — предупреждение      | Возможное сохранение, отсутствие отмены, повторы | pending recovery: проверка текста                         | Passed |
| AC-05 — Cancel              | Закрывается только подтверждение                 | Сравнение записей IndexedDB до/после                      | Passed |
| AC-06 — только нужный draft | storageKey + atomic revision check               | 2 storage unit, scoped browser deletion                   | Passed |
| AC-07 — React state         | Полный reset после await discard                 | новый Input, новые cards и default filter                 | Passed |
| AC-08 — IndexedDB           | removeDraft в readwrite transaction              | отсутствие ключа и reload                                 | Passed |
| AC-09 — история/диагностики | Пустая history, server/prepared, новый Review    | validation race + JSON/prepared reset                     | Passed |
| AC-10 — пустой Input        | source='', kind=text                             | ordinary/pending/mobile/JSON cases                        | Passed |
| AC-11 — новый ID            | Старый pending удалён; новый command()           | Сравнение двух command_id                                 | Passed |
| AC-12 — поздний ответ       | generation guards после await и в catch/finally  | late success/422/validation, новая проверка остаётся busy | Passed |
| AC-13 — старое autosave     | generation + ожидание storage queue              | delayed autosave и concurrent cleanup                     | Passed |
| AC-14 — серверные материалы | Только локальное удаление                        | Нет DELETE; созданные материалы остаются в фикстуре       | Passed |
| AC-15 — Restore/Retry       | Прежняя команда до явного отказа                 | существующий uncertain commit regression                  | Passed |
| AC-16 — телефон             | Локальные адаптивные стили Modal                 | 320, 360, 390, 430 px                                     | Passed |
| AC-17 — сборка/проверки     | TS, Prettier, Vite, unit/E2E                     | Команды и результаты выше                                 | Passed |

### Ограничения и ручная проверка

Браузерные проверки с моками не доказывают реальную запись в PostgreSQL. Backend и API не изменялись, приложение не развёртывалось. Незавершённая серверная операция может закончиться после отказа от локального черновика — это ожидаемое поведение, явно объяснённое пользователю.

1. Открыть Import, создать карточки, изменить перевод, закрыть окно с сохранением и открыть снова.
2. Нажать Start again → Cancel; восстановить черновик и убедиться, что перевод сохранён.
3. Повторить Start again и подтвердить: открывается пустой Text Input; после reload старый черновик не предлагается.
4. Для незавершённой операции (в тестовом окружении потерять ответ commit) проверить предупреждение и возможность отказа; повторное добавление материалов будет отдельной командой.
5. До отказа Restore draft → Retry same import продолжает безопасно повторять прежнюю команду.
6. Повторить шаги на мобильной ширине; при ошибке локального удаления проверить видимую ошибку и повторную попытку.
