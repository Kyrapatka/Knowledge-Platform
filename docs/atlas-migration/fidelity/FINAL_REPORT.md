# Atlas → Knowledge Platform — итоговая приёмка

Статус: **COMPLETE в согласованных границах**. Пользователь2026-11-16 утвердил все11 DEC и6 исключений. Исходные84 AC:78 PASS/6 ACCEPTED_LIMITATION;15 UI AC:PASS для указанной области. Обязательных FAIL/PARTIAL/BLOCKED нет.

## Покрытие UI

PASS относится к поддерживаемой и утверждённой области, реальным проверенным состояниям. Исключённые API не считаются реализованными.

| Экран | Visual | Interaction | Настоящие данные/операции | Mobile |
|---|---|---|---|---|
| Shell | PASS | PASS | PASS: auth, routes, account | PASS |
| Home | PASS | PASS | PASS: totals/due, Continue с теми же session IDs | PASS |
| Library/Sections | PASS | PASS | PASS: CRUD/ownership; утверждённая local organization | PASS |
| Folder/Editors/Details | PASS | PASS | PASS: schema/meta/profile/progress/exercises/copy/delete | PASS |
| Quick Import/Folder Import | PASS | PASS | PASS: parser/validate/commit/readback/receipts и uncertain guard | PASS |
| Focus A | PASS | PASS | PASS: real session/grades/Undo/summary/Resume | PASS |
| Mock/Deep Interview | PASS | PASS | PASS: profiles/graph/depth/presets/bank/receipts | PASS |
| Statistics | PASS | PASS | PASS: реальные агрегаты, Moscow, периоды/фильтры | PASS |
| Settings/Appearance | PASS | PASS | PASS: реальный preview/account actions; preferences локальные | PASS |
| Shared UI/layers | PASS | PASS | PASS: прежние form/submit/validation контракты | PASS с утверждённым44px исключением |

## Изменения

- Переиспользованы donor composition/CSS/tokens/fonts, SoftWindText, source Select/DropdownOptions/segmented/carousel, folder-color-v6, Home chart, settings preview и motion patterns. Donor domain/mock store не переносился.
- Единственное приложение с прежними React routes/API. `web/src/atlas/*` — presentation/adapters; `library/*`, `editors.tsx`, `fields.tsx`, `training.tsx`, `mock-setup.tsx`, `interview.tsx`, `statistics.tsx`, `import-folder.tsx` и Quick Import связывают их с исходными DTO/actions.
- Все active Modal callers используют fidelity layer. Полный перечень146 изменённых code/test/helper файлов с текущими SHA256 — CHANGED_FILES.json (это не canonical ZIP checksum). Сохранены production-only schema/workshop/progress/profile/concepts/bank/formula fields и исходные команды. Чистый `initialConfig` выделен без изменения значений в `fields-config.ts`; fixtures не импортируют UI.
- Focus: сложность меняется напрямую; открытый Next пишет один correct; Finish показывает реальные итоги без server finish/grade/cancel, Resume/Undo/reload работают. Настройки и серверные планы сохранены.
- Исправлены реальная потеря списка при404 deep-link материала и падение Home/Focus при malformed local shortcut. Shared `readSavedTraining` проверяет только структуру локального navigation state; серверные данные не переписывает.
- Основной язык документа соответствует donor (`ru`), английская auth form помечена `en`. Это исправление семантики, не заявление о полной сертификации доступности.
- Единственная production Go-правка — явно разрешённая `validator.go: return p` (1 строка). API/SQL/auth/domain algorithms и зависимости не переписаны;77 HTTP method/path pairs совпадают с actual Gin/OpenAPI integration. Commit/push/deploy не выполнялись.

## Проверки и происхождение доказательств

- Итоговый полный `final-regression-9`: **174 PASS,2 SKIP,0 FAIL,176 случаев,14.0m**, после всех production правок на final-build-2. Два пропуска — opt-in Compose ClickHouse/Grafana. Набор смешивает actual API/browser, fixtures и небольшие unit cases; это не174 backend integrations. Предыдущие RED/ошибки окружения/collection исправлены, история сохранена; результаты разных прогонов не складывались.
- Последняя `npm run check`: final-build-2 PASS (TypeScript, весь Prettier, OpenAPI63 paths/77 operations, Vite/Swagger build). Сборка: index-Bu4QAcAp.js / index-CLpC9MGd.css. final-language-1 подтвердил побайтовый served HTML/dist и языковые атрибуты; served-final-4 —5/5 совпадений JS/CSS hash. Vite предупреждает о main chunk>500KB; сборка успешна, Markdown/KaTeX уже выделены отдельно. Ранее чистый isolated npm ci215/check и donor build PASS; новых зависимостей нет.
- Go: обычные fmt/vet/test-count1/race PASS; штатный `go run ./cmd/test-integration` —143 PASS,0 SKIP с изолированным PostgreSQL. Production parser —84/84,0 SKIP. Migration smoke —26 up и allowlisted26 down/up только в новой случайной schema; local owned DB guard.
- Реальные дополнительные runtime проверки:100 sources/100 sessions и201 server presets в двух browser contexts;10 auth/error/race состояний; Home Continue и5 malformed cache shapes;403/409 material draft/retry; Folder Import2 попытки/1 настоящий commit с потерей ответа и проверкой1 папки/2 материалов; пять deep-link/recovery состояний.
- Touch emulation, keyboard и reduced motion проверялись браузером; физические мобильные устройства отдельно не заявлены. Настоящий Chromium AX tree подтвердил имена controls, selected checkbox и единственную доступную ссылку после reflow; MutationObserver наблюдал aria-hidden декорацию. Внешний физический screen reader не запускался; full WCAG certification не заявляется.
- Контраст:28 theme/mode состояний,6 text samples>=4.5 и Select boundary>=3 с реальной alpha composition. Native browser zoom200%, включая phone363 CSSpx/forced colors; portrait/landscape и shrinking visual viewport проверены отдельно. Это проверенные условия, не гарантия всех произвольных цветов/устройств.
- Motion: strict shared48 states,21 tokens/8 contexts, Home2 tabs/400ms crossfade, Focus flip460ms, actual reflow/spatial/gooey/dropdown/highlight/hover/press/reduced/unmount. CPU4x/100 folders с raw RAF/long tasks; числа не выданы за60FPS. Production guarded180ms close не имитирует двойное donor fade.
- Два SKIP относятся к opt-in Compose ClickHouse/Grafana. Health200/503, log redaction, analytics-disabled и receipt/event dedup проверены существующими Go tests/integration; live Compose stack не объявлен проверенным. Hosted CI не запускался, его команды сопоставлены и выполнены локально.

## Визуальные артефакты

`../visual-evidence/comparison-final-4/index.json`:24 unscaled donor/production пары на375/1440 с SHA256 исходных PNG. Снимки остальных обязательных320/420/768/1024 сохранены в исходных каталогах; изображения не нормализованы подменой DOM/пикселей.

- Main: final-screen-states-4, folder-editor-states-final-6, home-states-final-4, focus-final-5, focus-finish-states-3, interview-final-6, importer-states-final-4, folder-import-final-2.
- Secondary: secondary-dialogs-green-2 (66 states/6 widths), green-3 (22 states/375+1440); importer-controls-final-1 и строгие red-2/green-3 дополнительные controls (full width/vertical gap/menu actions).
- Motion: shared-motion-final-4, home-motion-final-1, focus-questions-motion-1, motion-performance-final-2; zoom/orientation — соответствующие каталоги и результаты в EXECUTION_STATE.md.
- Полный разбор различий: `VISUAL_DIFF_REVIEW.md`; все55 исходных DIFF: `DIFF_REVIEW.md`. Build provenance каждого входного каталога сохранён; исторические изображения не названы снимками нового bundle автоматически.

## Принятые границы

Все11 DEC разрешены.6 AC отмечаются ACCEPTED_LIMITATION: недоступный повторный SHA канонических ZIP; отсутствующий global material search; copy-folder; atomic material move; donor40–42px вместо универсальных44px; новый general export/restore. Это явные исключения пользователя, а не реализованные функции. Секции/избранное/оформление остаются account-scoped local, статистика — фактическая серверная, Folder Import не обещает несуществующий receipt.

Подтверждения: `USER_DECISIONS.md`, `ACCEPTANCE_LIMITS.md`. Полные84 AC/15 UI AC и машиночитаемые связи: `AC_REVIEW.md`, `AC_STATUS.md`, `../00_TRACEABILITY.json`.

Секреты/credentials и Playwright traces остаются в игнорируемом tmp и не включаются в публичные артефакты. Рабочий donor и старые сервисы сохранены; проверки выполнялись на QA8089/отдельном PostgreSQL, без деплоя и изменения пользовательской БД.
