# Atlas: исполнение мастер-промпта

Контур: основной Knowledge Platform. Изменяется существующая рабочая копия, UI-only остаётся визуальным источником. Данные, алгоритмы, ACL и API принадлежат production. Источник требований: MASTER_PROMPT_COMPLETION.md и полные 16 страниц в notion/. Предыдущие отчёты сохранены в history/.

## Решение пользователя о сложности

DEC-0007 утверждён 2026-11-14: сложность — свойство материала; её можно менять в редакторе, тренировке и интервью, без дополнительного подтверждения. Используется прежний difficulty-only PATCH материала. Изменение не отправляет оценку, не подменяет presentation snapshot, streak, stage или graph локальным состоянием.

`MaterialDifficulty` загружает актуальный материал, блокирует повторное сохранение и ответы на время PATCH, показывает подтверждение только после ответа сервера. Ошибка оставляет прежнее значение. Unmount прерывает чтение и исключает позднее обновление UI. Изменённое значение восстанавливается через GET после reload. Две вкладки сохраняют существующую серверную семантику последней записи для metadata: версия, которой нет в этом контракте, не придумана.

## Представление и состояние

| Область | Реализация | Авторитетный источник состояния |
|---|---|---|
| Вход | Центральная Atlas-панель с прежней формой | browser auth endpoints, memory access token, httpOnly refresh cookie |
| Выход | Прежний logout и действующий logout-all, уведомление других вкладок | server confirmation; logout-all отзывает refresh sessions, уже выпущенный access JWT живёт до expiry |
| Shell | Существующая Atlas-основа и маршруты; Home добавлен как /home | React Router, существующий AuthProvider; / остаётся Library |
| Библиотека | Четыре вида, секции, selection, поиск/фильтры, правый preview | /library и текущие library query endpoints; categories и appearance остаются user-scoped local preferences |
| Preview папки | Настоящие первые 10 материалов; desktop aside / mobile modal | GET /library/folders/:id/materials; abort при смене папки, retry при ошибке |
| Материалы | Список/таблица и preview всех активных полей, real stage/date | MaterialPage и текущий progress DTO; selection только текущей страницы |
| Редакторы | Sidebar свойств материала, preview папки, schema/workshop | Прежние CRUD/workshop/profile/exercise endpoints и validation |
| Импорт | Source/guide, review, validation, commit, recovery/result | Прежний parser, source spans, local draft, backend validation/receipt; пользовательские правки Start Again сохранены |
| Focus | Flip, краткий/полный ответ, сложность, две оценки, mini-stats | Server-selected presentation, session receipts/current, существующий Undo |
| Пауза Focus | Модальная пауза отображения | Только локальный UI. Due и серверное расписание продолжаются; это написано в интерфейсе |
| Интервью | Прежние setup/presets/graph/commands; Atlas flip и сложность | Реальный graph/session snapshot, review credit и allowed server commands |
| Статистика | Обзор/направления/история, существующие периоды | GET /statistics с прежней Europe/Moscow policy; неподдерживаемые тематические агрегаты не имитируются |
| Home | Продолжение, due, активность и папки | Реальные Library totals и Statistics daily; resume проверяется backend на /train |
| Оформление | Навигация настроек, палитры, шрифты, density/motion, folder standards, preview/reset | Изолированное по user.id локальное appearance store; серверные preferences не добавлялись |

Существующие редакторы сохраняют content/metadata, short/full answers, Markdown/code, question profiles/concepts, formula exercises, schema и настройки планов. Native select в формах сохранены там, где замена могла бы изменить required/validation или существующие пользовательские сценарии. Animated Select используется для визуальных preferences и сложности.

## Движение

- Стабильные React keys и существующий FLIP/gooey сохранены. Фильтр размытия принадлежит только декоративному SVG, текст и контролы не входят в него.
- Sliding selection indicator перенесён из motion-ui без donor store.
- Связанное открытие/возврат папки адаптировано из spatial-motion: нативный View Transition перемещает значок между карточкой и заголовком. Модификаторы ссылки и обычный URL сохраняются. Смена маршрута/resize прерывают старую анимацию; отсутствие API и reduced motion дают обычную навигацию.
- Modal использует донорский вход и существующий native dialog/focus management. Закрытие не задерживает проверки несохранённых данных.
- Flip учебной карточки не отправляет оценку. Новый server presentation начинается с вопроса. Интервью использует 3D flip с inert/aria-hidden для скрытой стороны.

Полный профиль FPS на слабых физических устройствах и проверка screen reader не выводятся из факта прохождения Playwright. Их статус указан отдельно в REPORT.md и traceability.

## Исправленные исходные failures

1. OpenAPI: исправлены префиксы mock-presets и описан уже существующий bulk endpoint. Handler, request semantics и миграции не изменены. В coverage validator path-level parameters больше не считаются HTTP operation; обе стороны сравнения сохранены.
2. Pool threshold: фикстуры задают easy явно, чтобы проверять уход из пула, а не случайный streak другой сложности. CRAM проверяется допустимой командой Correct; отдельно проверяется, что Advance отвергается с 400 и не меняет presentation/version/pool. Запрет CRAM не снят.
3. E2E locators: material row отделён от новой preview-кнопки; мобильный сценарий открывает off-canvas меню; старый bank scenario использует существующие manual sources/Continue/Start Mock и групповой checkbox; Swagger проверяет status cell, исключая заголовок Code. Серверные assertions сохранены.

## Границы открытых решений

DEC-0001…0011 сохранены с исходными ID; только DEC-0007 получил новое явное approval. /home не заменяет /. Поиск остаётся scoped. Публичный каталог, copy-folder, bulk move, новый backup/export формат, auto-grade при Next, новые durable pause/shuffle/finish и тематические агрегаты не заменены mock-действиями. Существующий server End/Resume интервью сохранён. При ambiguous folder-import timeout нет обещания receipt, которого нет в контракте.

## Воспроизведение

Frontend: `npm --prefix web ci`, затем `npm --prefix web run check` и `npm --prefix web run test:quick-import`. Для Playwright необходимы Go API, собранный web/dist и отдельная QA PostgreSQL; `E2E_BASE_URL` указывает на этот Go origin. Default Playwright обнаруживает только *.spec.ts; Node parser tests выполняются отдельной командой.

`scripts/atlas-test-env` читает локальную конфигурацию, разрешает только localhost и создаёт отдельную случайную atlas_qa_* базу. Его приватный tmp/atlas-test-env.json нельзя включать в архив или отчёт. Миграции применяются только к этой базе. `go run ./cmd/test-integration` должен завершаться без skips. Analytics/Grafana E2E требуют отдельного Compose stack и не считаются пройденными при его отсутствии.

Откат фронтенда проверяется отдельным Go origin с предыдущим bundle и той же одноразовой QA-базой/JWT. Это репетиция совместимости, а не развёртывание или откат пользовательского production.
