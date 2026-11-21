Исторический первый checkpoint; текущий результат см. FINAL_REPORT.md.

# Atlas → Knowledge Platform: отчёт первого checkpoint

**Общий статус: PARTIAL. Полная миграция не завершена.**

## Что реализовано

- AtlasShell: логотип и геометрия sidebar/topbar из актуального донора, существующие production-ссылки, профиль с настоящим nickname, выход через текущий AuthProvider. Мобильное off-canvas меню с inert, Escape, focus return и ограничением Tab.
- Семь палитр и OKLCH/contrast primitives, локальные Inter/Manrope/IBM Plex Sans с лицензиями; режим system, акцент, насыщенность/яркость, плотность и motion preference. Реальные данные не хранятся в этом appearance store. Ключ preferences изолирован по user.id; storage failure видим; logout сбрасывает DOM appearance.
- Donor ThemePicker/presence и Select/DropdownOptions с morph/rolling/highlight. Select подключён только к локальным appearance-полям. Редакторы и учебные настройки сохраняют прежние native controls и validation.
- Grid/list библиотеки и donor FLIP/gooey. React keys и DOM карточек сохраняются, Favorites получают отдельную scope-идентичность, выбор не сбрасывается. SVG blur затрагивает только декорацию. Есть reduced-motion, large-library/slow-frame fallback и cleanup.
- Go-served `web/dist` собран. Новый runtime не добавлялся. API transport, маршруты, auth/session commands, CRUD, импорт, алгоритмы и PostgreSQL schema не изменялись.
- Добавлен `scripts/atlas-test-env`: создаёт только отдельную случайную локальную QA-базу, не мигрирует рабочую БД; секреты не выводятся. Миграции 1–26 применялись только к этой новой базе.

## Что ещё не перенесено

Это пока foundation и два среза. Library overview, папочные/материальные редакторы, Workshop/schema, Quick Import layout, Focus, Mock/Deep Interview, Statistics и Home не приведены полностью к композиции донора. Их текущая production-логика и контролы сохранены.

Appearance — частичный production adapter проверенных visual controls; его композиция и preview пока отличаются от полного donor Settings. Folder appearance defaults/standards, все насыщенности папок и полный каталог компонентов ещё требуют переноса. Визуальную приёмку всей миграции это не закрывает.

## Источники и drift

Оба ZIP SHA-256 совпали с мастер-промптом. Сверены 616 production и 1302 donor файла; `source-manifests.json` хранит исходные/current hashes. Исходные файлы донора не изменены. Существующие незакоммиченные изменения Quick Import сохранены и совпадают с предоставленным production ZIP.

Stage 1–3 audits/manifests, исходный `00_TRACEABILITY.json`, `04_MIGRATION_PLAN.md` и `scripts/verify_coverage.py` отсутствуют. Восстановлены **55 DIFF / 84 MIG / 84 AC / 11 DEC из текста промпта**, без подмены их оригинальным Stage 2. Все связи отмечены PROVISIONAL; реестры PROD-ID/UI-ID не выдумывались. Custom structural validator проходит, но не заменяет исходный coverage gate.

Из реально напечатанных Gin registrations выделены 73 API method/path и 78 маршрутов всего (`http-routes.json`). В промпте заявлено 77 API registrations. Причину различия без Stage 2 установить нельзя. Текущий OpenAPI содержит 62 path и 76 operation, что также не является runtime inventory.

## MIG/AC

Полностью закрыты в границах их наблюдаемого критерия: **MIG/AC-0001, 0002, 0003, 0004, 0069, 0080**.

Частично реализованы/проверены: 0012, 0013, 0024, 0066–0068, 0070–0074, 0082–0083. Их полные AC имеют NOT_RUN с указанием частичного прогресса. Остальные задачи не объявлены выполненными. Машиночитаемая матрица с файлами, тестами, evidence и status — `00_TRACEABILITY.json`.

Все DEC-0001…0011 остаются PENDING. Использованы только безопасные границы промпта: `/` по-прежнему библиотека, Global Search/public catalog/fake move/copy не добавлены, Next не оценивает ответ, неизвестные Pause/Finish semantics не изобретены.

## Проверки

| Проверка | Результат | Доказательство / ограничение |
|---|---|---|
| SHA ZIP + source manifests | PASS | `source-manifests.json` |
| Donor `npm run build` | PASS | Исходная сборка донора; предупреждение chunk >500kB |
| Production `npm run check` | PASS | `evidence/frontend-check.log`: typecheck, formatting, OpenAPI syntax/ref validation, build |
| `npm run test:quick-import` | PASS | 84/84, `evidence/quick-import.log` |
| Итоговый Playwright через Go :8086 | PASS | 45/45, `evidence/browser-final.log` |
| Responsive после последней CSS правки | PASS | 6/6, 320/375/420/768/1024/1440 |
| Реальные Go/PostgreSQL browser сценарии | PASS | 4 из 45: Atlas smoke + 3 MVP; остальные 41 используют fixtures |
| Served JS/CSS/fonts + CSP | PASS | `atlas-production.spec.ts`: hash HTTP body = disk; реальные auth/папка/reload/logout/401 |
| Initial shell/dropdown/grid-list tests | FAIL → PASS | Реальные RED до реализации, сохранены `*-red.log`; итоговый GREEN 45/45 |
| `go vet ./...` | PASS | `tmp/atlas-go-vet.log`, без диагностик |
| `go test ./...` с QA PostgreSQL | FAIL | OpenAPI route coverage и 2 Interview CRAM expectations, ниже |
| `go run ./cmd/test-integration` | FAIL | Те же исходные серверные несовпадения; это не PASS |
| `go test -race ./...` | FAIL | Те же OpenAPI/CRAM assertions. Сообщений DATA RACE в этом прогоне нет; вся проверка не считается пройденной |
| Полная визуальная/WCAG 2.2 AA/gesture/FPS приёмка | NOT_RUN | Проверены отдельные focus/keyboard/reduced-motion/narrow states; полный аудит не выполнен |
| Rollback rehearsal | NOT_RUN | Инструкции ниже; реальный откат не выполнялся |

После последней сборки отдельно повторены: real Go-served assets/auth/CRUD smoke — 1/1 PASS; library list/focus — 2/2 PASS, включая 320/375/768/1440. Эти целевые прогоны дополняют итоговые 45/45 и сохранены в evidence. `go vet ./...` повторён после финального изменения QA helper.

Изначальный frontend `check` останавливался на generated `.cache`: добавлено только исключение `.cache` в `.prettierignore`. Затем весь check прошёл. В старом MVP E2E обнаружен устаревший locator `Train together`; исходный toolbar уже называл действие `Train`. Исправлен locator с привязкой к Folder bulk actions, сами ожидания training/persistence не ослаблены.

Промежуточный browser run имел ENOENT из-за параллельных Playwright runs в одном output directory. После изоляции output и последовательного итогового прогона все 45 тестов прошли. Это ошибка организации проверки, не доказательство продуктовой регрессии.

## Незакрытые backend проверки

1. `TestOpenAPICoversRegisteredRoutes`: mock-presets пути в spec не согласованы с `/api/v1`, bulk route отсутствует; validator также считает path-level `parameters` HTTP method. Syntax validation OpenAPI проходит, runtime coverage — нет.
2. `TestTrainingPoolThresholdAndEligibility/interview_cram-extra1` и `interview_cram-extra6`: сервер возвращает 400 с запретом данного перехода, тест ожидает 200. Handler/service/algorithm/test исходники совпадают с ZIP; менять серверную семантику в UI-переносе нельзя.

Эти сбои впервые проверены с доступной QA-БД; baseline без test DB пропускал соответствующие integration cases. Факт неизменности исходников подтверждён manifests, но успешного baseline этих сценариев нет.

## Изменённые исходники

- `web/src/App.tsx`, `main.tsx`, `ui.tsx`, `styles.css`: shell/provider/route/semantic color aliases.
- `web/src/atlas/*`: визуальные modules, appearance adapter, shell и ограниченная settings page.
- `web/src/library/library-page.tsx`, `folder-card.tsx`, `folder-section.tsx`: presentation-only view toggle и layout identity.
- `web/public/atlas-fonts/*`: локальные donor fonts, исходные licenses/manifest; URL CSS адаптирован к `/atlas-fonts`.
- `web/tests/atlas-migration.spec.ts`, `atlas-production.spec.ts`, `mvp.spec.ts`: новые проверки и актуальный bulk locator.
- `web/.prettierignore`, `web/scripts/verify-atlas-traceability.mjs`, `scripts/atlas-test-env/main.go`, `docs/atlas-migration/*`.

Новых npm dependencies нет, React deduplicated. Production Go handlers/services/repos, migrations, API/auth transport, пользовательские Quick Import файлы не изменялись этим переносом. Commit/push/deploy не выполнялись.

## Откат

1. Сохранить текущие пользовательские незакоммиченные Quick Import изменения отдельно.
2. Вернуть только перечисленные tracked frontend файлы из `Knowledge-Platform-2026-11-14.zip`, не делать reset/clean всего репозитория.
3. Убрать новые Atlas imports/routes/provider; затем удалить только добавленные Atlas visual modules/assets при отсутствии ссылок.
4. `npm --prefix web run check`, собрать `web/dist` и проверить старые URL. Go читает assets с диска, миграция БД для этого не нужна.
5. Локальный `knowledge:appearance:v1:<id>` безопасно оставить: старый UI его не читает. Исторические данные не откатывать.

## Продолжение

Следующий незавершённый foundation MIG — **MIG-0005** (полная маршрутная/control regression matrix), затем оставшаяся auth/permission parity MIG-0006…0011. Следующий визуальный срез — MIG-0017…0025, точная библиотека и папки с существующими DTO. Home/Global Search/unsupported copy-move и новые server transitions требуют соответствующего DEC, независимо от прогресса остальных задач.
