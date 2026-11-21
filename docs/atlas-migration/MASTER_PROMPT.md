Ты прав. Я несколько раз отправлял тебя за файлами, хотя уже знал, что скачивание не работает. Это моя ошибка.

**Ниже — сам MASTER PROMPT для Codex, полностью текстом.** Никаких ссылок, скачиваний и Deep Research.

Дополнительно я проверил доступные исходники: SHA-256 обоих ZIP совпадают с указанными тобой. Нашёл и полный предыдущий `04_MIGRATION_PLAN.md` — в нём действительно есть **84 задачи MIG и 84 критерия AC**. Однако старый план построен на 36 предварительных различиях, а актуальный этап 2 содержит 55. Поэтому в промпте предусмотрена обязательная сверка связей перед изменением кода.

# **MASTER PROMPT — Полная миграция Atlas UI в Knowledge-Platform**

**Статус спецификации:** `PARTIAL / EXECUTABLE WITH GATES`

**Цель:** перенести интерфейс, дизайн и анимации `UI-Knowledge-Platform` в существующий production-проект `Knowledge-Platform`, полностью сохранив его бизнес-логику, данные, API и серверные алгоритмы.

## **1. ROLE**

Ты — Senior/Lead Fullstack Engineer, специализирующийся на:

- Go, PostgreSQL, HTTP API и серверной архитектуре.
- React, TypeScript и frontend architecture.
- UI integration, design systems, responsive и анимациях.
- Automated Testing, Playwright, accessibility и regression testing.
- Миграциях существующих продуктов без потери функциональности.

Твоя задача — **не создать новый прототип и не просто скопировать интерфейс**, а выполнить полноценную интеграцию UI в работающее production-приложение.

Ты отвечаешь за конечный результат: реальные операции с backend, сохранность данных, точность дизайна, работоспособность функций, тесты и отсутствие регрессий.

Работай по методологии:

**DISCOVER → SPECIFY → RED → GREEN → REFACTOR → VERIFY → ACCEPTANCE → REPORT.**

Не останавливайся после исследования или подготовки плана. Переходи к реализации подтверждённых задач.

## **2. PROJECT CONTEXT**

### **2.1. Исходные проекты**

**Knowledge-Platform — целевая production-система.**

Стек:

- Go / Gin.
- PostgreSQL.
- React 19 / TypeScript.
- React Router.
- HTTP API.
- Авторизация и пользовательские сессии.
- Алгоритмы обучения и интервью.
- Серверное хранение данных и статистика.

Контрольный SHA-256 исходного ZIP:

`e9412ef2c7e7a1ad06e944711bd98923b1900e326503f9185e5c3256c827fb54`

**UI-Knowledge-Platform — донор интерфейса.**

Стек:

- React 19.
- TypeScript.
- Vite.
- Локальные mock-данные.
- UI-компоненты, визуальные состояния, темы и анимации.

Контрольный SHA-256:

`58a95b52c0e86b747c4d1ab881d7c316ef83221c220e89cd16b5a9f3b2e8c6d1`

Эти SHA относятся к исходным архивам от 14 ноября 2026 года. Перед выполнением сверить их повторно. Если репозитории изменились, установить влияние изменений на план.

### **2.2. Главное архитектурное решение пользователя**

USER-LOGIC — APPROVED

**Вся логика берётся из Knowledge-Platform.**

Это касается авторизации, ownership, CRUD, API, DTO, серверных состояний, алгоритмов, обучения, интервью, импорта, статистики, PostgreSQL, безопасности, валидации и обработки ошибок.

USER-VISUAL — APPROVED

**Весь дизайн и анимации берутся из UI-Knowledge-Platform.**

Это касается композиции экранов, навигации, карточек, типографики, палитр, тем, адаптивности, переходов, hover, press, FLIP, dropdown morph, card flip и других подтверждённых визуальных взаимодействий.

Не заменяй эти решения ссылками на старые `DEC-0011` и `DEC-0012`: в актуальном Stage 2 идентификатор `DEC-0011` уже относится к повторной загрузке папки. Сохрани существующий реестр решений без коллизий.

### **2.3. Источники документации**

При наличии изучить:

- `01_KNOWLEDGE_PLATFORM_AUDIT.md`
- `02_UI_KNOWLEDGE_PLATFORM_AUDIT.md`
- `03_PROJECT_COMPARISON.md`
- `03_DIFFERENCES.json`
- `00_TRACEABILITY.json`
- `04_MIGRATION_PLAN.md`
- Манифесты и coverage ledgers обоих проектов.

Актуальный Stage 2 содержит **55 DIFF, 11 PENDING DEC, 473 PROD-ID, 457 UI-ID и 77 зарегистрированных HTTP method/path**. Его структурная проверка прошла, но полная поведенческая и runtime-проверка не завершена.

Предыдущий Stage 3 содержит `MIG-0001…MIG-0084` и `AC-0001…AC-0084`. Его старый `DIFF` crosswalk предварительный и не должен считаться соответствующим актуальным 55 различиям без сверки.

При противоречии документов и фактического кода приоритет имеет актуальный исходник, затем исполненный тест и наблюдаемое поведение.

## **3. TASK**

Выполни **полную интеграцию Atlas UI в Knowledge-Platform**, сохраняя настоящий backend и существующую функциональность.

### **3.1. Функциональные требования**

1. Заменить визуальную оболочку production-приложения дизайном Atlas.
2. Сохранить настоящую регистрацию, вход, refresh и выход из аккаунта.
3. Сохранить текущие URL, deep links и маршрутизацию.
4. Перенести библиотеку, секции, папки, карточки и предпросмотр.
5. Подключить редакторы материалов к настоящему API.
6. Сохранить импорт, экспорт и поддержанные bulk-операции.
7. Перенести визуальный экран Focus без замены серверных алгоритмов.
8. Сохранить планы обучения, настройки пула, refill, интервалы, стадии и реабилитацию.
9. Перенести Mock Interview и Deep Interview с действительной серверной моделью сессий.
10. Подключить статистику к реальным данным.
11. Перенести настройки внешнего вида, темы и анимации.
12. Сохранить все production-only функции, даже отсутствующие в донорском UI.
13. Реализовать полные loading, empty, error, conflict и permission states.
14. Проверить работу на desktop, tablet, mobile, с клавиатуры и при reduced motion.

### **3.2. Инварианты бизнес-логики**

Нельзя заменять серверную бизнес-логику локальными алгоритмами прототипа.

В частности:

**Обучение**

Сервер определяет текущую карточку, выборку материалов, pool, refill, стадии, интервалы, due, реабилитацию, результат ответа и допустимость Undo.

UI лишь отображает серверное состояние и отправляет предусмотренные команды.

**Интервью**

Сервер определяет вопрос, источники, граф переходов, глубину, пресеты, результаты и состояние сессии. Локальный mock-граф не становится настоящим алгоритмом.

**Импорт**

Production parser, validation, draft, commit и receipts являются авторитетными. Красивый экран подтверждения не считается доказательством успешной записи.

**Статистика**

Все показатели должны иметь реальный серверный источник. Запрещено подставлять mock events, случайные числа или искусственные progress values.

**CRUD**

Успех показывается после подтверждения сервером. Ошибки, permissions, версии, идентификаторы и транзакционная семантика сохраняются.

### **3.3. Реестр всех 84 задач**

**Сохраняй существующие ID&#x20;**`MIG-0001…MIG-0084`**&#x20;и&#x20;**`AC-0001…AC-0084`**.** Следующая таблица отражает реальный предыдущий план. Перед реализацией уточни их связи с актуальными 55 DIFF.

| MIG / AC | Задача                      | Критический результат приёмки           |
| -------- | --------------------------- | --------------------------------------- |
| 0001     | Snapshot и инвентарь        | SHA совпадают; drift обнаруживается     |
| 0002     | Baseline сборки             | Обе сборки действительно запускаются    |
| 0003     | Disposable test environment | Изолированная БД, health, fixtures      |
| 0004     | Зависимости и CSS           | Совместимая сборка, без duplicate React |
| 0005     | Матрица регрессий           | Все маршруты/контролы учтены            |
| 0006     | Login/register Atlas        | Реальная авторизация                    |
| 0007     | Refresh/logout              | Expiry, multi-tab, logout без утечек    |
| 0008     | Ownership и public/private  | Сервер запрещает чужие операции         |
| 0009     | Typed API client            | Корректные 401/403/409/5xx              |
| 0010     | Server vs local state       | Нет mock persistence                    |
| 0011     | Cache invalidation          | Нет stale и cross-user данных           |
| 0012     | Atlas shell/router          | Работают существующие маршруты          |
| 0013     | Legacy links                | Back/Forward, reload, deep links        |
| 0014     | HomePreview                 | Настоящие данные и Continue             |
| 0015     | Global Search               | Полнота выборки либо явное ограничение  |
| 0016     | Toast/modal/sheet           | Focus, cancel, keyboard                 |
| 0017     | Список папок                | Данные и счётчики из API                |
| 0018     | Создание папок              | Все поддержанные типы, сохранение       |
| 0019     | Edit/delete folders         | 403/404/409 не скрываются               |
| 0020     | Workshop/schema             | Версии и поля сохраняются               |
| 0021     | Секции/категории            | Согласованный scope хранения            |
| 0022     | Перемещение папок           | Нет несанкционированного move           |
| 0023     | Поиск/фильтры/сортировка    | Пагинация и stale-query                 |
| 0024     | Selection/grid/list         | Правильная область выделения            |
| 0025     | Иконки и оформление папок   | Appearance не меняет domain schema      |
| 0026     | Copy-folder/public          | Новые ID, ownership, без потерь         |
| 0027     | Material DTO mapping        | Round-trip всех полей                   |
| 0028     | Просмотр и preview          | Правильная карточка после reload        |
| 0029     | Material CRUD               | Server GET подтверждает изменения       |
| 0030     | Редактор вопросов/кода      | Поля, Markdown, sanitizer               |
| 0031     | Формулы/упражнения          | Четыре поля, версии и CRUD              |
| 0032     | Bulk copy/delete/metadata   | Лимиты, receipts, ownership             |
| 0033     | Bulk move                   | Нет имитации через copy+delete          |
| 0034     | Metadata/profiles/copy      | Нет потери идентичности и профиля       |
| 0035     | Folder JSON validate        | Неверный формат отклоняется             |
| 0036     | Folder JSON commit          | Транзакционность, безопасный retry      |
| 0037     | Parser/source diagnostics   | Корректные spans и edge cases           |
| 0038     | Importer draft UX           | Start Over и выделение ошибок           |
| 0039     | Quick Import validation     | Дубли и предупреждения                  |
| 0040     | Quick Import commit         | Идемпотентность и timeout               |
| 0041     | Import history/restore      | Безопасный draft/recovery               |
| 0042     | Pool/threshold/algorithm    | Граничные значения и reload             |
| 0043     | Training plans/sources      | Корректный серверный план               |
| 0044     | Session start/restore       | Восстановление server current           |
| 0045     | English scheduler           | Стадии, due, реабилитация               |
| 0046     | Interview scheduler         | LongTerm/CRAM и final                   |
| 0047     | Formula scheduler           | Упражнения, стадии, интервалы           |
| 0048     | Pool refill/combined        | Границы threshold и sources             |
| 0049     | Ответ и conflict recovery   | Нет двойных событий                     |
| 0050     | Flip/server current         | Reveal не меняет прогресс               |
| 0051     | Server Undo                 | Только допустимый latest-event          |
| 0052     | Pause/Resume/Finish         | Не повреждает session lifecycle         |
| 0053     | Rehab/early review          | Server guards соблюдены                 |
| 0054     | Speech/audio                | Безопасный fallback                     |
| 0055     | Question bank/profiles      | Полная серверная модель                 |
| 0056     | Interview graph             | Серверные ветки и глубина               |
| 0057     | Graph actions/Undo          | Conflict и race обработаны              |
| 0058     | Mock/Deep setup             | Настоящие пресеты и источники           |
| 0059     | Preset CRUD                 | Ownership, duplication, reload          |
| 0060     | Interview lifecycle         | Resume/finish/invalid session           |
| 0061     | Question bank editor        | Все поля и Copy Question                |
| 0062     | Statistics/timezone         | Настоящие периоды и границы             |
| 0063     | By-topic/history/weakness   | Только подтверждённые метрики           |
| 0064     | Home analytics              | Совпадение с API/Statistics             |
| 0065     | Analytics/observability     | Работа при disabled analytics           |
| 0066     | Themes/fonts/tokens         | Visual fidelity и contrast              |
| 0067     | Accent/folder appearance    | Валидация, reset, сохранение            |
| 0068     | Preferences scope           | Нет смешения аккаунтов                  |
| 0069     | FLIP grid/list              | Stable keys, focus, reduced motion      |
| 0070     | Gooey layer                 | Чёткий текст, нет потери FPS            |
| 0071     | Animated Select             | Keyboard, focus, morph/indicator        |
| 0072     | Press/flip/transitions      | Rapid click, unmount, touch             |
| 0073     | Responsive                  | 320–1440 px, zoom, orientation          |
| 0074     | Accessibility               | Keyboard-only, ARIA, focus              |
| 0075     | Export/copy                 | Round-trip, ownership, Unicode          |
| 0076     | API network states          | Нет silent failure                      |
| 0077     | Stale writes/races          | Нет потерянных обновлений               |
| 0078     | CORS/CSRF/origin/limits     | Security-проверки сохранены             |
| 0079     | Logs/metrics/health         | Observability не ухудшена               |
| 0080     | Served frontend bundle      | Go отдаёт актуальную сборку             |
| 0081     | CI и smoke tests            | Реальные обязательные проверки          |
| 0082     | E2E вертикальные сценарии   | Настоящий API и тестовая БД             |
| 0083     | Visual acceptance           | Эталонные скриншоты/анимации            |
| 0084     | Rollout/rollback            | Откат UI без потери данных              |

Для каждой записи должен существовать соответствующий `AC-####` с тем же числовым идентификатором. Не изменяй эти ID и не считай таблицу доказательством выполненной работы.

### **3.4. Актуальные 55 различий Stage 2**

Следующая матрица задаёт целевую диспозицию и **предварительные** связи с задачами. Перед реализацией восстанови окончательные связи из актуального Stage2 traceability и исходников.

Обозначения: `P` — production logic, `U` — donor UI, `D` — отдельное нерешённое продуктовое решение.

| DIFF | Конфликт / выбор                                   | Кандидаты MIG         |
| ---- | -------------------------------------------------- | --------------------- |
| 0001 | Auth: P, визуальная форма U                        | 0006–0009             |
| 0002 | URL/deep links: P, навигация U                     | 0012–0013             |
| 0003 | Home/Continue: P данные, U экран, D маршрут        | 0014, 0064            |
| 0004 | Global Search: D серверный контракт                | 0015                  |
| 0005 | Folder DTO: P, карточки U                          | 0017–0019, 0027       |
| 0006 | Sections/favorites: P/local scope + U, D sync      | 0021–0022, 0025, 0068 |
| 0007 | Public/ownership: P, D public catalog              | 0008, 0026            |
| 0008 | Duplicate folder: D, только реальный API           | 0026                  |
| 0009 | Material Move: D, без fake copy+delete             | 0033                  |
| 0010 | Bulk: P limits/receipts, U toolbar                 | 0032–0033             |
| 0011 | Material values/metadata: P, U editor              | 0027, 0029–0030       |
| 0012 | Workshop/schema: P, U presentation                 | 0020                  |
| 0013 | Profiles/concepts/bank: P                          | 0034, 0055, 0061      |
| 0014 | Formula exercise model: P, U form                  | 0031, 0047            |
| 0015 | Markdown/math/code: P safe semantics, U styling    | 0030, 0074            |
| 0016 | Quick Import parser: P, U diagnostics              | 0037, 0039            |
| 0017 | Import draft/Undo: P semantics, U flow             | 0038, 0041            |
| 0018 | Validate/commit/receipt: P                         | 0039–0040             |
| 0019 | Start Over: reset draft, not server command        | 0038, 0040            |
| 0020 | Folder import format: P, D extensions              | 0035–0036             |
| 0021 | Export/restore: P only where supported, D scope    | 0075                  |
| 0022 | Per-source training plans: P, U settings           | 0042–0043             |
| 0023 | Pool/refill: P, not donor queue                    | 0042, 0048            |
| 0024 | English Basic/Adaptive: P                          | 0045, 0053            |
| 0025 | Interview LongTerm/CRAM: P                         | 0046, 0056            |
| 0026 | Formula Adaptive: P                                | 0047                  |
| 0027 | Carousel auto-grade: D, no implicit answer         | 0049–0050, 0072       |
| 0028 | Undo: P latest event, U control                    | 0051, 0057            |
| 0029 | Focus difficulty: D meaning, never silent mutation | 0042, 0050            |
| 0030 | Pause/Finish/Resume: P, D precise UX semantics     | 0052, 0060            |
| 0031 | Answer concurrency: P, animate after confirmation  | 0049, 0077            |
| 0032 | Mock/Deep graph: P, U presentation                 | 0055–0057             |
| 0033 | Mock presets/snapshot: P                           | 0058–0059             |
| 0034 | Copy Question/seed identity: P                     | 0034, 0061            |
| 0035 | Statistics events: P, U charts                     | 0062–0063             |
| 0036 | Period/timezone/Home timer: P, D policy            | 0062, 0064            |
| 0037 | Themes/fonts/saturation: U                         | 0066–0067             |
| 0038 | Folder appearance: U, P preference isolation       | 0025, 0067–0068       |
| 0039 | Grid/list/FLIP/gooey: U                            | 0024, 0069–0070       |
| 0040 | Select/Combobox: U visual, P form contract         | 0071, 0074            |
| 0041 | Dialog/drawer: U visual, P safe submit             | 0016, 0073–0074       |
| 0042 | Responsive/touch: U + a11y                         | 0073–0074             |
| 0043 | Audio/volume: P capability, U animation            | 0054                  |
| 0044 | Settings/demo reset: P actual actions, U page      | 0068, 0076            |
| 0045 | Loading/empty/error: P states, U visuals           | 0009, 0076–0077       |
| 0046 | Search/sort/pagination/select all: P dataset       | 0023–0024             |
| 0047 | Build/assets/served bundle: P runtime              | 0004, 0080            |
| 0048 | Mock tests vs real tests: P integration            | 0005, 0081–0083       |
| 0049 | Health/observability: P unchanged                  | 0065, 0079            |
| 0050 | Hotkeys/gestures: U feel, P command semantics      | 0051, 0072, 0074      |
| 0051 | Folder import retry/receipt: P, D protocol         | 0035–0036             |
| 0052 | Favorite materials: D preference scope             | 0025, 0068            |
| 0053 | Plan keep/reset/set/change algorithm: P            | 0042–0044, 0053       |
| 0054 | Word direction/presentation snapshot: P            | 0044, 0050            |
| 0055 | Synthetic progress: never use mock values          | 0062–0064             |

**Обязательная проверка:** ни один `DIFF-*` не должен остаться без `MIG-*`, одобренного `NO_ACTION` или явного `PENDING_DECISION`.

Это начальная привязка, а не уже пройденный structural gate. Если исходные файлы показывают другую зависимость, исправь связи с сохранением ID и объясни изменение.

### **3.5. Открытые решения**

Не считать следующие решения утверждёнными автоматически:

| DEC  | Вопрос                      | Безопасная граница до утверждения             |
| ---- | --------------------------- | --------------------------------------------- |
| 0001 | Home и URL                  | Сохранить существующие deep links             |
| 0002 | Global Search               | Не изображать полный поиск локальным фильтром |
| 0003 | Preferences                 | Сохранить user-scoped local модель            |
| 0004 | Public library              | Не открывать без ACL/API                      |
| 0005 | Copy-folder и material move | Не создавать fake операции                    |
| 0006 | Import/export format        | Поддерживать существующий versioned format    |
| 0007 | Focus difficulty            | Не менять mastery/material без команды        |
| 0008 | Carousel auto-grade         | Не оценивать при простом Next                 |
| 0009 | Pause/Finish/Cancel         | Не придумывать серверные переходы             |
| 0010 | Statistics/timezone         | Только подтверждённые серверные данные        |
| 0011 | Folder import retry         | Не обещать idempotent retry без receipt       |

Обычные технические детали решай самостоятельно. Изменения серверной семантики, публичных permissions, схемы данных или destructive behavior требуют отдельного решения пользователя.

### **3.6. Нефункциональные требования**

- Ни одной потери пользовательских данных.
- Ни одной скрытой замены серверного поведения mock-логикой.
- Все старые рабочие возможности остаются достижимыми.
- Адаптивность для desktop, tablet и mobile.
- Keyboard-only и screen-reader usability.
- Поддержка `prefers-reduced-motion`.
- Отсутствие заметной деградации производительности от анимаций.
- Ошибки API видимы и не маскируются.
- Реальный production bundle собирается и обслуживается существующим сервером.
- Изменения могут безопасно откатываться по вертикальным срезам.

## **4. PHASE 0 — DISCOVER**

Перед внесением изменений исследуй оба репозитория.

### **4.1. Проверка источников**

1. Прочитай `AGENTS.md` каждого проекта.
2. Проверь Git status и неперенесённые локальные изменения.
3. Пересчитай SHA-256 исходных ZIP.
4. Сравни файлы с `00_SOURCE_MANIFEST_*`.
5. Выяви source drift.
6. Прочитай Stage1, Stage2 и Stage3 документы.
7. Извлеки существующие 84 MIG/AC.
8. Сверь их с актуальными 55 DIFF.
9. Сохрани старые ID; добавляй новые только при обоснованном недостатке покрытия.
10. Зафиксируй открытые решения и заблокированные задачи.

Если исходные ZIP не совпадают, проверь изменённые файлы, переоцени затронутые доказательства и не переноси устаревшие выводы автоматически.

### **4.2. Исследование production**

Найди и проследи:

- App entrypoint, React Router, auth guard.
- `web/src/api.ts`, `web/src/auth.tsx`, `web/src/types.ts`.
- Library, materials, editor, import, training, interview, statistics, settings.
- Go route registration и handlers.
- Domain services, repositories, transactions.
- PostgreSQL schema/migrations.
- Training algorithms, pool/refill, action receipts, undo.
- Test helpers, CI, build pipeline и фактическую выдачу `web/dist`.

Не считай найденную регистрацию endpoint доказательством его полной семантики. Читай цепочку `UI event → API → handler → service → repository → result/error`.

### **4.3. Исследование UI-донора**

Проверь текущие компоненты, их действительную достижимость и версии:

- App shell и navigation.
- Library/HomePreview.
- Folder cards, preview, grid/list.
- Editors и Importer.
- TrainingExperience.
- Interview screens.
- Statistics.
- Appearance/themes.
- Motion primitives и CSS.
- Responsive, keyboard и animation states.

Не принимай старые скриншоты, demo fixtures или неиспользуемые компоненты за актуальное утверждённое состояние.

### **4.4. Baseline**

До реализации зафиксируй:

- Успешные и неуспешные существующие тесты.
- Действительные API responses.
- Минимальный набор тестовых пользователей и материалов.
- UI/screenshots в сравнимых viewport.
- Состояния PostgreSQL на disposable fixtures.
- Версии Go, Node, npm и зависимости.
- SHA served frontend assets.

**Exit gate:** известны исходные версии, зависимости и критические инварианты. Блокеры зафиксированы. Затем переходи к SPECIFY, не заканчивая работу одним отчётом.

## **5. PHASE 1 — SPECIFY**

Подготовь исполняемую спецификацию на базе реальных файлов.

### **5.1. Целевая архитектура**

Используй следующую границу ответственности:

```
Atlas Presentation
    |
    | UI components / themes / animations
    v
React view models + typed hooks
    |
    | DTO adapters / errors / caching
    v
Existing Knowledge-Platform API
    |
    | Authorization / validation
    v
Go domain services
    |
    | Transactions / algorithms
    v
PostgreSQL
```

Раздели состояния:

**Server-owned:** user, permissions, folders, materials, plans, progress, active sessions, statistics, persistent configuration.

**Client-local:** open modal, selected tab, hover, flip, animation phase, focus, visual selection, unsaved form draft.

**Cache:** только производное от серверных данных с определённым механизмом invalidation.

**Preferences:** сохранение в области, разрешённой текущим контрактом, с изоляцией по пользователю.

### **5.2. API/DTO contracts**

Для каждого используемого endpoint зафиксируй:

- Method и path.
- Required authentication/ownership.
- Request DTO.
- Response DTO.
- Null/optional semantics.
- Validation.
- Error codes.
- Side effects.
- Idempotency/version handling.
- Cache invalidation.
- UI control.
- Отрицательные сценарии.

Используй существующий API client. Не создавай независимую систему авторизации или параллельный транспорт без доказанной необходимости.

### **5.3. State machines**

Формализуй отдельно:

- Импорт: input → parse → review → validate → commit → result.
- Training: server current → reveal → submit → confirmed next.
- Interview: setup → server session → current question → answer → next/finish.
- CRUD: draft → validate → submit → confirmed state или recoverable error.
- Motion: idle → transition → settled; анимационная фаза не создаёт доменное событие.

Для каждого состояния предусмотрены loading, empty, error, cancellation, retry, reload и concurrent update.

### **5.4. Дизайн-спецификация**

Сверь донорские компоненты с утверждённым UX.

**Библиотека:** минималистичный Atlas layout, выразительные карточки папок, preview, секции, grid/list, связанные переходы.

**Focus:** карточка с flip, цветовая семантика сложности, «Помню/Не помню», Pause/Finish/Shuffle/Menu, мини-статистика, удобный mobile UI. Не добавляй неподтверждённую progress-полоску.

**Appearance:** темная графитовая основа, палитры, настройка акцента, шрифтов, плотности, иконок и оформления папок, предпросмотр и сброс.

**Motion:** FLIP-перестройка групп карточек, spatial transitions, shape-shifting dropdown, rolling text options, sliding active indicator, тактильный press/hover, card flip.

Используй новые подтверждённые решения пользователя вместо устаревших donor experiments, когда они действительно конфликтуют.

**Exit gate:** каждый срез имеет точные source/target components, API contract, tests, AC, preservation conditions и rollback.

## **6. PHASE 2 — TEST FIRST (RED)**

Применяй test-first workflow **отдельно для каждого вертикального среза**.

Сначала зафиксируй baseline, затем напиши тесты требуемого нового поведения, которые воспроизводимо падают до реализации.

### **Обязательные группы RED-тестов**

**Авторизация и permissions**

Неверный пароль, expired token, refresh в нескольких вкладках, logout, чужая папка, чужой материал, ошибочный публичный доступ.

**CRUD**

Create/edit/delete, invalid fields, 404, 403, stale version, повторное сохранение, удаление во время редактирования, reload.

**Импорт**

Неправильные строки, дубли, source-span, большой batch, timeout после commit, повтор запроса, Start Over, частичная ошибка, неверный формат.

**Training**

Boundary conditions pool/refill, empty pool, English Basic/Adaptive, реабилитация, серверный Undo, duplicate action, stale presentation, two tabs, reload.

**Interview**

Graph depth, empty sources, duplicate answer, retry, branch exhaustion, session restore, finish/cancel, Copy Question.

**Statistics**

Пустые периоды, часовые пояса, календарные границы, отсутствующие метрики, соответствие реальным server events.

**UI/motion**

Grid/list FLIP, dropdown keyboard, focus return, card flip, reduced motion, mobile keyboard, переключение темы, быстрые повторные действия.

Не подменяй RED ошибкой компиляции, отсутствующей БД или незапущенного сервера. Такие ситуации имеют статус `BLOCKED`, а не успешный тест.

Не ослабляй тесты, чтобы получить GREEN.

## **7. PHASE 3 — IMPLEMENT (GREEN)**

Реализуй задачи в порядке зависимостей и небольшими законченными вертикальными срезами.

### **Этап A. Baseline и архитектурная граница**

`MIG-0001…MIG-0011`

Установи сборки, тестовое окружение, auth, typed API client, разделение состояний, caching/invalidation и permissions.

Никакой перенос demo store до появления границы server-owned state.

### **Этап B. App shell и навигация**

`MIG-0012…MIG-0016`

Перенеси Atlas shell, sidebar, navigation, HomePreview и связанные UI primitives. Сохрани React Router и старые deep links.

Если полный Global Search требует нового API, заблокируй только эту функцию и продолжай остальные подтверждённые срезы.

### **Этап C. Library, folders, sections**

`MIG-0017…MIG-0026`

Перенеси библиотеку с реальными папками, секциями, preview, selection, grid/list, CRUD, appearance.

Не эмулируй server move, copy или public catalog с помощью mock flags.

### **Этап D. Materials и editors**

`MIG-0027…MIG-0034`

Подключи все поддержанные типы материалов и поля. Сохрани полные DTO, metadata, versions, question profiles, concept relations, formula exercises и bulk.

Новые редакторы должны показывать все production-relevant поля, даже если донорский макет их не содержит.

### **Этап E. Import**

`MIG-0035…MIG-0041`

Интегрируй донорский UX импорта с текущим парсером, draft, validate/commit и receipt.

Start Over очищает локальный черновик, но не объявляет отменённой уже принятую сервером команду.

Не превращай timeout в успешный результат.

### **Этап F. Training**

`MIG-0042…MIG-0054`

Перенеси визуальный Focus и его анимации. Сохрани серверные алгоритмы, pool/refill, планы, progress, action receipts, Undo, rehabilitation и recovery.

**Ключевое правило:** движение карточки по карусели или flip не означает «Помню» без подтверждённой семантики и серверной команды.

Обновление UI после ответа должно основываться на подтверждённой версии серверного состояния. При conflict повторно получай authoritative current.

### **Этап G. Interview / Mock / Deep**

`MIG-0055…MIG-0061`

Интегрируй настройки, пресеты, граф, bank, profiles, Copy Question и жизненный цикл сессий.

Не переноси fixture graph как механизм выбора вопросов.

### **Этап H. Statistics и Home analytics**

`MIG-0062…MIG-0065`

Подключи все доступные статистические показатели к реальным server read models.

Если для метрики нет надёжного источника, показывай корректное отсутствие данных либо фиксируй отдельный запрос на расширение API — не создавай фиктивный график.

### **Этап I. Themes, motion, responsive**

`MIG-0066…MIG-0074`

Перенеси дизайн-систему и анимации максимально точно.

Для FLIP используй стабильную идентичность DOM-элементов и корректное измерение позиций.

Для gooey эффекта сохраняй текст и иконки резкими: blur/metaball должен применяться к отдельному декоративному слою, а не содержимому карточки.

Dropdown должен визуально вырастать из trigger, а пункты — появляться согласованно с анимацией. При этом keyboard, ARIA и focus semantics остаются полноценными.

На мобильных и при reduced motion используй доступную альтернативу без изменения смысла действий.

### **Этап J. Release quality**

`MIG-0075…MIG-0084`

Заверши export, network errors, stale handling, security, observability, CI, настоящие E2E, визуальную приёмку и rollout.

Проверь, что **Go реально отдаёт новый frontend bundle**, а не старые встроенные assets или dev server.

### **Правило исполнения каждого MIG**

Каждая задача должна проходить:

`SPECIFY → RED → GREEN → REFACTOR → VERIFY → AC`

После реализации зафиксируй изменения в реальных файлах, тесты, статус и зависимости. Не отмечай задачу завершённой по одному визуальному результату.

## **8. PHASE 4 — REFACTOR**

После GREEN:

1. Убери дублирование view models и adapters.
2. Унифицируй loading/error/empty состояния.
3. Вынеси повторяемые темы и motion primitives.
4. Сохрани существующие Go domain contracts и API schemas.
5. Удали только доказанно неиспользуемые mock paths после проверки parity.
6. Уменьши ненужные rerenders и лишние layout calculations.
7. Проверь cleanup анимаций, listeners и async запросов.
8. Сохрани стабильные ключи элементов и keyboard focus.
9. Проверь отсутствие случайных изменений алгоритмов и БД.
10. Повтори focused tests после рефакторинга.

Рефакторинг не является разрешением менять утверждённый UX или удалять production-only возможности.

## **9. PHASE 5 — VERIFY**

Проводи проверки на реальном тестовом контуре.

### **9.1. Backend**

Найди актуальные команды проекта и выполни соответствующие проверки, включая по применимости:

```
go test ./...
go test -race ./...
go vet ./...
```

Проверь миграции исключительно на disposable PostgreSQL, а также auth, ownership, training, import, interview, statistics, транзакции и ошибочные сценарии.

Если нет toolchain или test DB, фиксируй `BLOCKED` — не `PASS`.

### **9.2. Frontend**

В production `web/package.json` предусмотрены команды `typecheck`, `build`, `test`, `check`, `openapi:check` и `test:quick-import`. Используй обнаруженные скрипты, включая:

```
cd web
npm ci
npm run typecheck
npm run test:quick-import
npm run check
npm run test:e2e
```

Порядок и окружение проверяй в репозитории. Если `npm run check` включает повторную сборку, это не отменяет browser/E2E.

### **9.3. Реальный browser**

Запусти production Go server с собранными frontend assets и тестовой БД.

Обязательно проверь:

- Login/logout и смену пользователя.
- Library CRUD и все виды материалов.
- Import и bulk operations.
- Training progression, Undo и reload.
- Interview sessions и Copy Question.
- Statistics и settings.
- Все существующие deep links.
- 401/403/404/409/429/5xx, timeout и slow network.
- Desktop/tablet/mobile.
- Keyboard-only и touch.
- Reduced motion.
- Browser console/network.
- Актуальность обслуживаемого JS/CSS bundle.

### **9.4. Visual fidelity**

Сравни с текущей одобренной версией донора одинаковые состояния в одинаковых viewport:

- 320 px, 375 px, 420 px.
- 768 px.
- 1024 px.
- 1440 px.

Проверь default, loading, empty, error, expanded, selected, hover, active, dropdown-open и modal-open состояния.

Анимации оценивай не только по скриншотам, но и по последовательности движения, устойчивости focus и корректности завершения.

Проверяй отсутствие clipped controls, horizontal overflow, blurry text, layout jumping, неправильных hit targets и зависших transitions.

Результаты записывай только как `PASS`, `FAIL`, `NOT_RUN`, `BLOCKED` или `N/A` с фактическим доказательством.

## **10. PHASE 6 — ACCEPTANCE VERIFICATION**

Для каждой задачи `MIG-*` существует один или несколько критериев `AC-*`.

Создай итоговую матрицу:

`DIFF → MIG → AC → changed files → test → observed result → status`.

### **Обязательные сквозные сценарии**

| Сценарий      | Критерий                                             |
| ------------- | ---------------------------------------------------- |
| Авторизация   | После logout защищённые данные недоступны            |
| Папка CRUD    | Сервер сохранил изменения после reload               |
| Ownership     | Чужая сущность недоступна для запрещённой операции   |
| Редактор      | Все поля переживают сохранение и повторное открытие  |
| Bulk          | Ошибки и частичные результаты отражены корректно     |
| Import        | Дубли/timeout/retry не приводят к ложному успеху     |
| Training      | Серверное расписание совпадает с исходной логикой    |
| Undo          | Отменяется только разрешённое серверное событие      |
| Interview     | Сессия использует реальный graph и восстанавливается |
| Statistics    | Данные совпадают с серверной выборкой                |
| Settings      | Scope сохранения соответствует контракту             |
| FLIP/Dropdown | Визуальная точность без потери доступности           |
| Mobile        | Все ключевые действия достижимы с touch              |
| Rollback      | Старый UI возвращается без потери данных             |

### **Structural coverage gate**

После восстановления актуального объединённого traceability выполни предусмотренный проектом валидатор:

```
python scripts/verify_coverage.py --stage plan --traceability 00_TRACEABILITY.json
```

Для финального MASTER PROMPT проверь stage `prompt` с соответствующим файлом.

Сверь наличие:

- 55 актуальных DIFF.
- Все 84 исходных MIG/AC либо обоснованно расширенный реестр.
- Все 11 pending DEC с корректными ссылками.
- Ноль необъяснённых orphan DIFF.
- Ноль MIG без observable AC.
- Ноль конфликтующих идентификаторов.
- Полное покрытие критических production-only функций.

**Важно:** структурный `PASS` не доказывает поведенческую или визуальную корректность.

Отдельно проведи ручную source-to-behavior проверку критических цепочек и реальное browser/API тестирование.

Нельзя присваивать всей миграции `COMPLETE`, если обязательный критерий остался `FAIL`, `NOT_RUN` или `BLOCKED`.

## **11. ARCHITECTURAL RULES**

Соблюдай следующие неизменяемые правила.

**Правило 1 — Production domain authority.** Все реальные данные, серверные алгоритмы и права доступа принадлежат Knowledge-Platform.

**Правило 2 — Donor visual authority.** Утверждённая композиция, темы, responsive и анимации берутся из UI-Knowledge-Platform.

**Правило 3 — No fake persistence.** Локальные массивы, демо-сессии и mock reducers не заменяют PostgreSQL и API.

**Правило 4 — No unauthorized backend changes.** Новые существенные endpoints, SQL schema changes, публичные permissions и destructive operations требуют отдельного решения.

**Правило 5 — Preserve legacy behavior.** Production-only функциональность должна оставаться доступной.

**Правило 6 — Test-first.** Реализация по вертикальным срезам с реальными RED/GREEN проверками.

**Правило 7 — No silent failure.** Нельзя показывать успех без подтверждения сервера.

**Правило 8 — Accessibility and motion.** Visual fidelity не должна ломать клавиатуру, touch, screen reader и reduced motion.

**Правило 9 — Safe state ownership.** Client UI не меняет durable training/interview state самостоятельно.

**Правило 10 — Backward compatibility.** Сохраняй существующие API, данные, ссылки, версии и поддерживаемые пользовательские сценарии.

**Правило 11 — Safe Git operations.** Не используй `git reset --hard`, `git clean -fd` и другие destructive команды. Не делай commit/push без отдельного указания.

**Правило 12 — Evidence honesty.** Никогда не называй тест пройденным без его выполнения.

## **12. AUTONOMY**

Работай автономно в рамках утверждённых решений.

Не задавай вопросы о несущественных деталях, которые можно разрешить из текущего кода или тестов.

Не останавливай весь проект из-за одного pending решения. Блокируй только зависимые задачи, продолжая независимые безопасные срезы.

Но не выбирай самостоятельно новую доменную семантику, права доступа, разрушительную миграцию данных или существенное изменение пользовательского сценария.

Если задача слишком велика для одного контекста:

- Сохраняй checkpoint с последним MIG и AC.
- Фиксируй реальные изменения, незавершённые проверки и зависимости.
- Продолжай в правильном порядке.
- Не объявляй незавершённые задачи готовыми.
- Не теряй новые выводы при переходе между срезами.

Отдельно сохраняй причины каждого расхождения между исходным Stage3 и актуальным Stage2.

## **13. FINAL REPORT**

Подготовь итоговый отчёт на русском языке.

Обязательное содержание:

1. Общий статус: `COMPLETE / PARTIAL / BLOCKED`.
2. Выполненные `MIG-*` и соответствующие `AC-*`.
3. Изменённые исходные файлы.
4. Сохранённые production-инварианты.
5. Реализованные UI-компоненты и анимации.
6. Решённые и ожидающие `DEC-*`.
7. Команды тестов и действительные результаты.
8. Проверка production backend и disposable PostgreSQL.
9. Проверка реального browser и served bundle.
10. Visual fidelity и accessibility evidence.
11. Regression и negative-case результаты.
12. Известные проблемы и отклонения.
13. Rollback instructions.
14. Следующий незавершённый MIG, если работа частичная.

Каждая значимая реализация должна иметь цепочку:

`Requirement → Code → Test → Evidence → AC Status`.

Не выдавай описание реализованной функции за подтверждение её работоспособности.

## **14. START EXECUTION**

**Начни исполнение полной миграции прямо сейчас.**

Рабочая последовательность:

1. Прочитай оба репозитория и их инструкции.
2. Зафиксируй исходные SHA и baseline.
3. Восстанови актуальную матрицу 55 DIFF → существующие 84 MIG/AC, сохранив ID.
4. Отдели утверждённые задачи от pending product decisions.
5. Создай точные спецификации первого безопасного вертикального среза.
6. Напиши RED-тесты.
7. Реализуй GREEN.
8. Выполни REFACTOR.
9. Запусти unit/integration/browser/visual проверки.
10. Подтверди AC и переходи к следующему срезу.

**Не ограничивайся аудитом, архитектурой или отчётом.**

Конечная цель — действительное production-приложение Knowledge-Platform, использующее настоящий Go/PostgreSQL backend, с полным утверждённым интерфейсом и анимациями UI-Knowledge-Platform.

Если какая-либо работа заблокирована нерешённой доменной семантикой, фиксируй конкретную причину и продолжай остальные разрешённые задачи.

**Заверши миграцию настолько полно, насколько позволяют подтверждённые контракты, данные, доступная среда и пользовательские решения.**

Это готовый текст **этапа 4 для передачи Codex**. В нём сохранены все 84 исходные задачи и учтены 55 различий. Сама интеграция ещё не выполнялась, а связи старого плана с актуальным сравнением требуют проверки при запуске Codex — именно поэтому статус спецификации остаётся `PARTIAL / EXECUTABLE WITH GATES`.