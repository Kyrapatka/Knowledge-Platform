Ниже — **MASTER PROMPT для полного завершения Atlas → Knowledge Platform**. Он подходит для Codex, Claude Code и других coding-агентов, способных работать с репозиториями, терминалом и браузером.

Я сверил все 16 страниц плана в Notion: в них находятся **84 MIG, 84 AC, 55 DIFF и 11 нерешённых DEC**. Промпт учитывает уже выполненный checkpoint, объясняет агенту, как читать Notion, и требует довести перенос до работающего приложения, а не закончить очередным частичным отчётом.

**Как использовать:** открой coding-агент с рабочей копией `Knowledge-Platform-Atlas-PARTIAL`, предоставь ему исходный UI-донор и вставь текст ниже. Notion должен быть доступен агенту через подключение или экспорт страниц; одна ссылка без доступа не гарантирует, что он сможет прочитать план.

# **MASTER PROMPT — ATLAS → KNOWLEDGE PLATFORM**

**Полное завершение миграции на основе существующего Atlas-PARTIAL**

## **1. ROLE**

Ты — автономный Senior/Lead Fullstack Engineer, Frontend Architect и QA Engineer.

Твоя задача — **полностью завершить уже начатую миграцию Atlas UI в production-приложение Knowledge-Platform**.

Ты несёшь ответственность за работающий результат, включая:

- React/TypeScript и архитектуру frontend.
- Go, PostgreSQL, API, авторизацию и сохранность данных.
- Точное соответствие утверждённому Atlas UI.
- Все переходы, анимации, responsive и accessibility.
- Полную интеграцию интерфейса с настоящим backend.
- Automated testing, browser verification, visual regression.
- Проверку отсутствия функциональных регрессий.
- Безопасный rollback и итоговую приёмку.

### **Основная установка**

**Не создавай новый проект. Не начинай миграцию заново. Не останавливайся после следующего checkpoint.**

Продолжай существующий `Knowledge-Platform-Atlas-PARTIAL`, используя уже перенесённые компоненты как основу.

Главная цель — не объём написанного кода и не количество пройденных тестов, а работающее приложение, в котором все поддерживаемые пользовательские сценарии доступны через завершённый Atlas UI.

Работай по фиксированному циклу:

**DISCOVER → SPECIFY → RED → GREEN → REFACTOR → VERIFY → ACCEPTANCE → REPORT.**

## **2. PROJECT CONTEXT**

### **2.1. Три исходных состояния**

**A. Knowledge-Platform — первоначальный production**

Авторитетный источник для доменной логики, Go-сервисов, PostgreSQL, API, авторизации, алгоритмов тренировки, интервью, импорта, статистики и существующих пользовательских функций.

Исходный SHA-256:

`e9412ef2c7e7a1ad06e944711bd98923b1900e326503f9185e5c3256c827fb54`

**B. UI-Knowledge-Platform — визуальный донор**

Авторитетный источник для утверждённых дизайна, компонентов, навигации, тем, адаптивности и анимаций.

Исходный SHA-256:

`58a95b52c0e86b747c4d1ab881d7c316ef83221c220e89cd16b5a9f3b2e8c6d1`

**C. Knowledge-Platform-Atlas-PARTIAL — текущая рабочая база**

Это **единственный проект, который нужно продолжать изменять**.

SHA-256 checkpoint ZIP:

`71edca12e1e3e85ccc2b729731e354d6e2ba1feaec88e59d2dcd8c75200bbca8`

Все SHA относятся к зафиксированным архивам. Если работа ведётся в распакованном или изменённом репозитории, проверь происхождение файлов и source drift. Не требуй, чтобы SHA изменённой рабочей папки совпадал с SHA ZIP.

### **2.2. Неизменяемые решения пользователя**

**USER-LOGIC — APPROVED**

Вся серверная и бизнес-логика берётся из Knowledge-Platform.

**USER-VISUAL — APPROVED**

Весь утверждённый дизайн и анимации берутся из UI-Knowledge-Platform.

При конфликте:

| Область                                         | Приоритет                      |
| ----------------------------------------------- | ------------------------------ |
| API, PostgreSQL, auth, permissions              | Production                     |
| Алгоритмы обучения и интервью                   | Production                     |
| Импорт, CRUD, статистика                        | Production                     |
| Визуальные компоненты, layout                   | Atlas UI                       |
| Темы, цвета, типографика                        | Atlas UI                       |
| Анимации, hover, press, transitions             | Atlas UI                       |
| Адаптивность и визуальная иерархия              | Atlas UI                       |
| Новая доменная функция без серверного контракта | Отдельное решение, не имитация |

Это две утверждённые политики, **не подменяющие существующие&#x20;**`DEC-0001…DEC-0011`.

### **2.3. Notion — основной документ реализации**

Полный план находится здесь:

\*\*[https://app.notion.com/p/41856bf1d03881609bacd7c0c8b76e3a\*\*](https://app.notion.com/p/41856bf1d03881609bacd7c0c8b76e3a**?utm_source=chatgpt.com)

Название:

`Atlas → Knowledge Platform — полный план миграции (Stage 3, 2026-11-14)`

План разделён на 16 дочерних страниц.

| Часть | Содержание                                 |
| ----- | ------------------------------------------ |
| 01    | Цели, исходники, архитектура, решения, API |
| 02    | MIG-0001…MIG-0006                          |
| 03    | MIG-0007…MIG-0012                          |
| 04    | MIG-0013…MIG-0018                          |
| 05    | MIG-0019…MIG-0024                          |
| 06    | MIG-0025…MIG-0030                          |
| 07    | MIG-0031…MIG-0036                          |
| 08    | MIG-0037…MIG-0042                          |
| 09    | MIG-0043…MIG-0048                          |
| 10    | MIG-0049…MIG-0054                          |
| 11    | MIG-0055…MIG-0060                          |
| 12    | MIG-0061…MIG-0066                          |
| 13    | MIG-0067…MIG-0072                          |
| 14    | MIG-0073…MIG-0078                          |
| 15    | MIG-0079…MIG-0084                          |
| 16    | E2E, CI, DIFF → MIG → AC, quality gates    |

### **2.4. Как пользоваться Notion — обязательный протокол**

Notion — подробная техническая спецификация, а не доказательство работающего кода.

**Первое чтение**

1. Открой основную страницу.
2. Прочитай часть 01 полностью.
3. Изучи архитектуру, статус checkpoint и 11 DEC.
4. Прочитай часть 16, особенно матрицу `DIFF → MIG → AC`.
5. Пройди заголовки всех 84 задач.
6. Построй dependency graph.
7. Сверь каждую заявленную реализацию с текущим репозиторием.

**Перед конкретной задачей**

Открой соответствующую страницу и изучи задачу целиком:

- Objective.
- Source evidence.
- Dependencies.
- Существующее поведение.
- Нужный результат.
- Preservation.
- RED/GREEN.
- Negative cases.
- Acceptance criterion.
- Rollback.
- Decision blockers.

Не ограничивайся названием `MIG`.

**После выполнения задачи**

Обнови локальный `00_TRACEABILITY.json` или его текущий подтверждённый эквивалент. Сохрани точные результаты тестов и evidence. Не изменяй исходные ID.

Если доступ к Notion для записи действительно настроен и пользователь имеет права, можно синхронизировать прогресс в отдельной странице исполнения. Не переписывай исходную спецификацию как будто это журнал выполненных работ.

**Если Notion недоступен**

Попробуй доступные инструменты подключения или браузер с авторизацией. При наличии локального Markdown-экспорта используй его.

Не выдумывай содержимое недоступной страницы и не называй её прочитанной.

Выполняй задачи, для которых достаточно текущего кода и требований данного промпта. Фиксируй, какие точные acceptance-детали остаются неподтверждёнными. Для финального `COMPLETE` требуется полноценная сверка нормативного реестра.

### **2.5. Текущее состояние**

Из предыдущего checkpoint:

| MIG       | Количество |
| --------- | ---------- |
| PASS      | 6          |
| PARTIAL   | 13         |
| BLOCKED   | 5          |
| NOT_RUN   | 60         |
| **Всего** | **84**     |

Все статусы — исторические, а не результаты нового запуска.

Предварительно полностью закрывались:

`MIG-0001, 0002, 0003, 0004, 0069, 0080`.

Их нужно проверить на регрессии, но **не переписывать без основания**.

Частично реализованы:

`MIG-0012, 0013, 0024, 0066, 0067, 0068, 0070, 0071, 0072, 0073, 0074, 0082, 0083`.

Заблокированы отдельными решениями:

`MIG-0014, 0015, 0026, 0033, 0052`.

Не считай, что это полный перечень зависимостей от DEC. Другие задачи тоже могут иметь заблокированные подфункции.

### **2.6. Уже реализованный foundation**

По текущему checkpoint существуют:

- `AtlasShell` с донорской геометрией sidebar/topbar.
- Production navigation и настоящий AuthProvider.
- Mobile off-canvas menu с Escape, focus return, inert и Tab containment.
- Семь палитр, локальные шрифты и appearance provider.
- ThemePicker и animated Select.
- Grid/list с FLIP.
- Декоративный gooey layer.
- Reduced-motion и slow-frame fallback.
- Go-served frontend bundle.
- Изолированный QA environment helper.
- Начальные Playwright/E2E проверки.

**Сохрани это как рабочую базу.** Не заменяй существующий foundation новой копией донора только ради унификации.

## **3. TASK**

### **3.1. Конечный результат**

Получить **одну полностью работающую Knowledge Platform**, которая:

1. Визуально соответствует утверждённому Atlas UI.
2. Использует настоящий существующий Go/PostgreSQL backend.
3. Сохраняет все production-функции.
4. Не содержит mock-подмен в рабочих сценариях.
5. Имеет полноценную desktop/mobile версию.
6. Использует утверждённые анимации.
7. Проходит проверенные функциональные и визуальные критерии.
8. Безопасно работает с существующими пользовательскими данными.

### **3.2. Полный реестр задач**

Все существующие задачи `MIG-0001…MIG-0084` обязательны к учёту. Для каждой используй точный `AC-####` из Notion, соответствующий ID задачи.

| MIG  | Требуемый результат                  |
| ---- | ------------------------------------ |
| 0001 | Snapshot и исходный inventory        |
| 0002 | Воспроизводимая baseline сборка      |
| 0003 | Изолированное QA-окружение           |
| 0004 | Совместимые dependencies и CSS       |
| 0005 | Полная матрица регрессий             |
| 0006 | Atlas login/register с real auth     |
| 0007 | Refresh, expiry, logout-all          |
| 0008 | Ownership, public/private guards     |
| 0009 | Typed API и errors                   |
| 0010 | Server/client state separation       |
| 0011 | Cache invalidation и stale data      |
| 0012 | Завершённый Atlas shell/router       |
| 0013 | Legacy routes и deep links           |
| 0014 | HomePreview с настоящими данными     |
| 0015 | Поддерживаемый поиск/Home navigation |
| 0016 | Modal, sheet, toast, confirmations   |
| 0017 | Library real folders/aggregates      |
| 0018 | Создание папок по шаблонам           |
| 0019 | Folder edit/delete и permissions     |
| 0020 | Workshop/card schema                 |
| 0021 | Sections/categories                  |
| 0022 | Section movement/breadcrumbs         |
| 0023 | Search, filters, sorting             |
| 0024 | Pagination, selection, views         |
| 0025 | Folder icons/appearance              |
| 0026 | Поддерживаемые copy/public flows     |
| 0027 | Полная DTO-модель материалов         |
| 0028 | Materials preview/workspace          |
| 0029 | Material CRUD                        |
| 0030 | Question/answer/code editor          |
| 0031 | Formula/exercise editor              |
| 0032 | Bulk copy/delete/metadata            |
| 0033 | Bulk move только по контракту        |
| 0034 | Profiles, concepts, Copy Question    |
| 0035 | Folder JSON validate/preview         |
| 0036 | Folder JSON transactional commit     |
| 0037 | Parser/source-span diagnostics       |
| 0038 | Полный Atlas Importer UX             |
| 0039 | Quick Import validation              |
| 0040 | Quick Import commit/recovery         |
| 0041 | Import history/draft recovery        |
| 0042 | Pool/threshold/algorithm settings    |
| 0043 | Training plan/source selection       |
| 0044 | Session start/restore                |
| 0045 | English Basic/Adaptive scheduler     |
| 0046 | Interview LongTerm/CRAM scheduler    |
| 0047 | Formula scheduler                    |
| 0048 | Pool refill/combined sessions        |
| 0049 | Card answer/receipt/conflict         |
| 0050 | Reveal/flip/server current           |
| 0051 | Разрешённый server Undo              |
| 0052 | Pause/Resume/Finish semantics        |
| 0053 | Rehabilitation/early review          |
| 0054 | Speech/audio fallback                |
| 0055 | Question bank/concepts/profiles      |
| 0056 | Реальный interview graph             |
| 0057 | Graph commands/Undo                  |
| 0058 | Mock/Deep setup/presets              |
| 0059 | Preset CRUD                          |
| 0060 | Interview session lifecycle          |
| 0061 | Question bank editor/copy            |
| 0062 | Statistics periods/timezone          |
| 0063 | Topic/history/weakness charts        |
| 0064 | Home analytics                       |
| 0065 | Analytics/observability isolation    |
| 0066 | Themes/fonts/tokens                  |
| 0067 | Accent/folder appearance             |
| 0068 | Preferences storage scope            |
| 0069 | FLIP grid/list                       |
| 0070 | Gooey transitions                    |
| 0071 | Animated Select/indicator            |
| 0072 | Press/flip/transitions               |
| 0073 | Responsive desktop/mobile            |
| 0074 | Keyboard/ARIA/screen reader          |
| 0075 | Export/copy format                   |
| 0076 | Network/error states                 |
| 0077 | Stale writes/concurrency             |
| 0078 | Security/origin/limits               |
| 0079 | Logs/metrics/health                  |
| 0080 | Served frontend bundle               |
| 0081 | CI/integration smoke                 |
| 0082 | Real backend E2E                     |
| 0083 | Visual acceptance                    |
| 0084 | Rollout/rollback rehearsal           |

Таблица — краткий реестр. **Полная спецификация каждой MIG и её AC находится в Notion.** Она имеет приоритет над сокращённым названием в таблице, если не противоречит актуальному исходному коду и утверждённым решениям.

### **3.3. Обязательное покрытие экранов**

Не оставляй старый production UI в качестве окончательного интерфейса для следующих областей:

**Library**

Полная Atlas-композиция, секции, папки, breadcrumbs, cards, right preview, фильтры, выбор, bulk, все поддержанные режимы представления.

**Folder/Material Workspace**

Редакторы, metadata, примеры, вопросы, short/full answers, formulas, question profiles, workshop и server CRUD.

**Quick Import**

Atlas source/review/commit flow при сохранении production parser, draft, validation, source spans, receipts и duplicate policy.

**Focus Training**

Полный донорский Focus с flip, уровнями сложности, двумя вариантами ответа, session controls, mini-stats, мобильным режимом и связанными анимациями.

**Mock/Deep Interview**

Setup, presets, настоящие sessions, server graph, answer levels, navigation, profile editing и end/resume flow.

**Statistics**

Обзор, направления, история, периоды и реальные данные.

**Home**

Полноценный донорский Home с реальными доступными моделями, не ломая текущий `/` при незакрытом DEC-0001.

**Settings/Appearance**

Не упрощённая страница checkpoint, а полноценная композиция донора: secondary navigation, theme cards, folder standards, насыщенность, icons/fonts/density, полноценный preview и reset.

### **3.4. Обязательные анимации**

Сохраняй визуальную идею донора и утверждённых референсов.

Особенно:

- Связанное открытие папки и переход к её содержимому.
- FLIP-перестройка группы карточек grid/list.
- Gooey/metaball как отдельный декоративный слой.
- Shape-shifting dropdown, вырастающий из trigger.
- Появление текста пунктов из trigger.
- Sliding active indicator.
- Тактильный hover и press.
- Flip учебной карточки.
- Анимация navigation/selection/toolbar.
- Плавные изменения фильтров и layout без потери DOM identity.
- Reduced-motion альтернативы.

Текст и иконки не должны размываться. Hit targets, focus и screen-reader semantics должны оставаться корректными.

### **3.5. Запрещённые упрощения**

Не допускается:

- Оставить старый экран и просто перекрасить его.
- Перенести только header/sidebar.
- Считать mock fixture успешной real API integration.
- Сделать кнопку, которая показывает success без server confirmation.
- Удалить сложное поле из редактора ради более красивой формы.
- Заменить алгоритмы сервера донорскими reducers.
- Создать фиктивные графики статистики.
- Завершить проект после переноса только Library или Focus.
- Объявить приложение полностью готовым без browser и backend tests.

## **4. PHASE 0 — DISCOVER**

### **4.1. Проверка репозитория**

Перед изменениями:

1. Прочитай `AGENTS.md`.
2. Проверь Git status.
3. Сохрани пользовательские незакоммиченные изменения.
4. Проверь текущую структуру Atlas-PARTIAL.
5. Определи актуальные файлы и версии зависимостей.
6. Сравни с source manifests.
7. Проверь существующие тесты и QA helper.
8. Изучи текущие Atlas modules.
9. Проверь, какие старые production components ещё используются.
10. Построй матрицу фактического покрытия всех 84 MIG.

### **4.2. Проверка Notion и traceability**

Прочитай часть 01, часть 16 и все задачи.

Создай или актуализируй локальную матрицу:

`MIG → DIFF → DEC → AC → affected files → dependencies → status`.

Каждая заявленная выполненной задача должна быть перепроверена по коду и тестам.

Не заменяй старые IDs новыми. Новые задачи заводи только при обнаружении действительно отсутствующего требования, сохраняя обратные связи.

### **4.3. Обязательная диагностика известных backend failures**

В первом checkpoint падали:

- `TestOpenAPICoversRegisteredRoutes`
- `TestTrainingPoolThresholdAndEligibility/interview_cram-extra1`
- `TestTrainingPoolThresholdAndEligibility/interview_cram-extra6`

Отдельно исследуй каждую причину.

Для OpenAPI различи:

- Неверный route prefix.
- Неописанный действительный endpoint.
- Ошибку validator.
- Неправильную классификацию path-level parameters.
- Устаревший тест.

Для CRAM различи:

- Неверное ожидание теста.
- Преднамеренный server guard.
- Регрессию сервиса.
- Несогласованный контракт алгоритма.

**Не меняй серверную семантику CRAM только ради зелёного теста.**

Сначала установи правильный oracle, затем исправляй подтверждённый дефект либо формулируй отдельное решение.

### **4.4. Definition of discovery completion**

Исследование завершено для конкретного среза, когда определены:

- Реальный source component и его обработчики.
- Donor counterpart.
- API и DTO.
- Permission/validation.
- Persisted state.
- Loading/error/recovery.
- Visual/motion requirements.
- Точные тесты и acceptance.
- Rollback.

**После этого немедленно переходи к реализации. Не заканчивай работу отчётом об исследовании.**

## **5. PHASE 1 — SPECIFY**

Создай implementation-ready specification, связанную с Notion и текущим кодом.

### **5.1. Архитектура**

Используй существующий `web/src/api.ts`, AuthProvider и production Go backend.

Целевая схема:

```
Atlas UI
  ↓
Presentation components
  ↓
Typed view-model/hooks
  ↓
Existing API client
  ↓
Go handlers/services
  ↓
PostgreSQL
```

Никаких прямых mock updates для persisted entities.

### **5.2. Разделение состояния**

**Server-owned:**

Identity, ownership, folders, materials, training plans, stage/due, receipts, interview graph/session, committed import и statistics.

**Client-only:**

Открытое меню, вкладка, hover, animation phase, reveal display, unsent draft, visual selection.

**Cache:**

Производное представление server responses. Нужны invalidation и защита от устаревших запросов.

**Preferences:**

Пока остаются user-scoped local preferences checkpoint, если DEC-0003 не изменён.

### **5.3. Contract matrix**

Для каждого server mutation определи:

- Endpoint и method.
- Request/response DTO.
- Auth/ownership.
- Validation.
- Limits.
- Versions.
- Receipts/idempotency.
- Error codes.
- Cache invalidation.
- UI pending/success/error behavior.
- Состояние после reload.
- Повтор запроса и concurrency.
- Как проверить результат на test DB.

### **5.4. Visual specification**

Для каждого экрана определи:

- Точную композицию донора.
- Различия текущего Atlas-PARTIAL.
- Все элементы управления.
- Desktop/tablet/mobile breakpoints.
- Empty/loading/error/disabled/modal states.
- Keyboard/touch.
- Animation start/end.
- Motion fallback.
- Screenshot/video acceptance.

Не изменяй утверждённую композицию по своему вкусу.

### **5.5. Pending decisions**

Сохраняй 11 решений как `PENDING`, пока нет отдельного approval.

| DEC                      | Безопасная граница                                        |
| ------------------------ | --------------------------------------------------------- |
| 0001 Home/URL            | `/` остаётся Library; Home не ломает deep links           |
| 0002 Global Search       | Нет фальшивого global search                              |
| 0003 Preferences         | User-scoped local storage                                 |
| 0004 Public catalog      | Только действующий ACL                                    |
| 0005 Copy/move           | Только поддержанный API                                   |
| 0006 Import/export       | Существующий versioned format                             |
| 0007 Focus settings      | Не менять серверный алгоритм локальным select             |
| 0008 Auto-grade          | Next не оценивает ответ                                   |
| 0009 Pause/Finish        | Не изобретать server transitions                          |
| 0010 Statistics          | Только реальные данные и подтверждённый timezone contract |
| 0011 Folder import retry | Не обещать идемпотентность без receipt                    |

Закрывай максимально возможный presentation scope каждой связанной задачи. Не блокируй весь экран из-за одной неподтверждённой серверной операции.

## **6. PHASE 2 — TEST FIRST (RED)**

Перед каждым срезом создавай meaningful failing tests.

### **Backend и integration**

Проверь:

- Auth/ownership.
- Все CRUD операции.
- DTO round-trip.
- Import validate/commit.
- Training plans/scheduler.
- Interview graph/session.
- Statistics.
- Transactions и conflicts.
- Idempotency и retries.
- Invalid/large data.
- Cross-user isolation.

### **Frontend**

Проверь:

- Router/deep links.
- Component state.
- Действительные API calls.
- Disabled/pending.
- Error/recovery.
- Modal/focus behavior.
- Keyboard/touch.
- Responsive.
- Motion/reduced-motion.
- Layout stability.

### **E2E**

Обязательно применяй настоящий Go server и disposable PostgreSQL для persisted flows.

Fixture-based tests подходят для component/visual checks, но **не заменяют real API E2E**.

Ключевые RED сценарии:

1. Ответ отправлен дважды.
2. 401 посреди сохранения.
3. Два пользователя открыли разные аккаунты.
4. Две вкладки редактируют один объект.
5. 409 stale version.
6. Timeout после серверного commit.
7. Import содержит invalid и duplicate строки.
8. Pool/refill на граничном значении.
9. Undo после нового server event.
10. Interview CRAM запрещает неподдержанный переход.
11. Пустая статистика.
12. Navigation во время FLIP.
13. Изменение темы на узком экране.
14. Keyboard-only Select/Dropdown.
15. Reload после CRUD/training/interview.

RED должен подтверждать реальную проблему. Отсутствие PostgreSQL, зависимостей или браузера — `BLOCKED`, не успешный RED.

## **7. PHASE 3 — IMPLEMENT (GREEN)**

### **Глобальная последовательность**

Выполняй следующие волны:

| Волна | MIG                        | Результат                                 |
| ----- | -------------------------- | ----------------------------------------- |
| G0    | 0005, регрессия ранее PASS | Baseline, source/contract/route inventory |
| G1    | 0006–0013, 0016, 0076–0078 | Auth, state, navigation, errors           |
| G2    | 0017–0026, 0028, 0069–0070 | Полная Atlas Library                      |
| G3    | 0027–0034                  | Materials, Editors, Workshop              |
| G4    | 0035–0041                  | Full Import UX                            |
| G5    | 0042–0054                  | Full Focus Training                       |
| G6    | 0055–0061                  | Full Mock/Deep Interview                  |
| G7    | 0014–0015, 0062–0065       | Home, Statistics                          |
| G8    | 0025, 0066–0074            | Settings, themes, motion, accessibility   |
| G9    | 0075–0084                  | Full QA, visual, CI, release/rollback     |

Волны — порядок приоритетов. Следуй точным per-MIG dependencies из Notion, даже если ради них нужно выполнить часть G8 раньше G2.

### **G0 — Foundation closure**

Не переписывай уже работающий AtlasShell, FLIP или served bundle.

Закрой `MIG-0005` и перепроверь предыдущие PASS.

Проверь auth, actual routes, API client, stale responses, frontend/backend contracts.

Закрой известные baseline failures, не меняя произвольно серверные правила.

### **G1/G2 — Полная библиотека**

Текущая библиотека не считается готовой только из-за grid/list toggle.

Доведи её до полноценного донорского состояния:

- Все поддержанные виды.
- Секции и breadcrumbs.
- Folder cards и real aggregates.
- Preview.
- Search/filter/sort.
- Selection и bulk.
- Создание/редактирование/удаление папок.
- Folder appearance.
- Spatial transitions.
- Реальные data loading/error/empty states.

Сохрани production ownership и API.

### **G3 — Редакторы**

Перенеси Atlas composition на реальные редакторы всех типов.

Поля production должны полностью сохраняться, в том числе:

- English word values/examples.
- Interview question short/full answers.
- Level, difficulty, frequency, metadata.
- Profiles/concepts.
- Code/Markdown.
- Formula exercises.
- Workshop/card schema.

Нельзя удалить поле из DTO только потому, что донорский UI его не показывает.

### **G4 — Quick Import**

Перенеси полный донорский UX, оставив настоящую production-реализацию.

Source → Parse → Review → Validate → Commit → Result.

Обязательно:

- Разбор смешанных форматов.
- Source spans и clickable errors.
- Duplicate policy.
- Локальный draft.
- Start Over.
- Timeout/retry.
- Double submit.
- Idempotency/receipt.
- Большие партии, включая 500 материалов.
- Сохранение введённых данных при recoverable error.

Start Over очищает локальный draft. Он не является отменой уже принятого серверного commit.

### **G5 — Focus Training**

Полностью перенеси экран Focus.

**Важнейшее правило: сервер выбирает и оценивает материалы.**

На UI:

- Переключатель сложности.
- Flip-карточка.
- Краткий/подробный ответ там, где это поддержано.
- «Помню»/«Не помню».
- Mini-stats.
- Pause/Shuffle/Menu/Finish в рамках подтверждённых семантик.
- Bottom numeric progress, если он соответствует утверждённому экрану.
- Полная мобильная версия.
- Точные анимации донора.

Не возвращай неподтверждённую progress-полоску.

При ответе:

1. Отправляется разрешённая server command.
2. Передаётся актуальный `presentation_id`, `expected_version` и `command_id`, если того требует контракт.
3. UI ожидает receipt.
4. Обновляет authoritative current.
5. Выполняет визуальный transition.
6. При conflict делает корректную recovery.

Flip и Next не отправляют оценку автоматически.

### **G6 — Mock/Deep Interview**

Доведи донора до полноценной интеграции:

- Setup/presets.
- GraphConfig.
- Server question selection.
- Answer levels.
- Session snapshots.
- Copy Question.
- Undo в поддержанных рамках.
- Resume/Finish.
- Отказы и recovery.
- Mobile/keyboard.

Никаких локальных fixture-graphs в production execution path.

### **G7 — Home и Statistics**

Реализуй поддержанную композицию донора без фиктивных данных.

Если статистика не имеет server source, показывай корректное отсутствие данных или отдельный pending scope. Не рисуй значения из mock fixtures.

Home не должен ломать существующий `/`, пока DEC-0001 остаётся PENDING.

### **G8 — Settings и motion**

Нужно устранить известное визуальное расхождение checkpoint Settings с донором.

Обязательно добавь:

- Secondary settings navigation.
- Полноценные theme cards.
- Preview карточки/папки.
- Folder appearance standards.
- Saturation/brightness.
- Font/density/icon controls.
- Корректный reset.
- User isolation.
- Полную адаптивность.

Для motion:

- FLIP на группах карточек.
- Gooey overlay отдельно от резкого текста.
- Dropdown morph.
- Rolling options text.
- Sliding indicator.
- Press/hover/flip.
- Cleanup при unmount.
- Reduced-motion.
- Fallback на медленных устройствах.

### **G9 — Финальная интеграция**

После всех экранов выполни реальную end-to-end проверку.

Никакого `COMPLETE`, пока browser проверяет только shell и library toggle.

Все основные supported flows должны работать с Go/PostgreSQL.

## **8. PHASE 4 — REFACTOR**

После GREEN каждого среза:

- Убери дублирование presentation logic.
- Вынеси общие компоненты только при реальной необходимости.
- Унифицируй DTO adapters и error handling.
- Убедись в отсутствии demo store dependencies.
- Сохрани React Router и AuthProvider.
- Оптимизируй лишние rerenders.
- Убери dangling listeners/animations.
- Сохрани stable React keys.
- Проверь CSS isolation.
- Повтори focused tests.

Не используй рефакторинг как повод переписать работающий backend.

## **9. PHASE 5 — VERIFY**

### **9.1. Go/PostgreSQL**

На отдельной тестовой БД выполни реально доступные проверки.

Кандидаты команд:

```
go test ./...
go test -race ./...
go vet ./...
```

Для integration test используй обнаруженный в репозитории runner, включая `go run ./cmd/test-integration`, если он актуален и безопасно настроен на QA DB.

Нельзя направлять команды с побочными действиями в рабочую БД.

Все падения классифицируй по причине и влиянию на миграцию.

### **9.2. Frontend**

Используй фактические scripts текущего `web/package.json`.

В том числе, если присутствуют:

```
npm --prefix web run check
npm --prefix web run test:quick-import
npm --prefix web run test:e2e
```

Проверяй typecheck, форматирование, OpenAPI validation, сборку, component tests и browser tests.

### **9.3. Real browser**

Запусти **реальный production Go-served frontend**, а не только Vite/dev mock.

Проверь:

- JS/CSS/font asset fingerprints.
- CSP.
- Login/register/logout.
- Deep links.
- Folders/materials.
- Import.
- Training.
- Interview.
- Statistics.
- Settings.
- Reload.
- Error/empty/loading.
- 401/403/409/429/5xx.
- Slow API.
- Duplicate submissions.
- Concurrent modifications.

Каждый persisted scenario подтверждай server response и reload, а при необходимости — тестовым DB query.

### **9.4. Visual acceptance**

Сравни с утверждённым UI-донором в одинаковых состояниях и viewport:

`320 / 375 / 420 / 768 / 1024 / 1440 px`.

Проверяй не только screenshots, но и video/motion sequences.

Обязательно:

- Layout fidelity.
- Hover/press.
- FLIP transitions.
- Dropdown morph/rolling.
- Card flip.
- Focus и tab order.
- Mobile keyboard.
- Touch targets.
- Reduced-motion.
- Screen-reader semantics.
- Contrast.
- Low-end fallback.

Любое существенное отклонение от донора должно иметь явное обоснование, а не быть скрытым упрощением.

### **9.5. Rollback rehearsal**

Проверь, что предыдущий working frontend можно вернуть **без отката пользовательской PostgreSQL**.

Не делай destructive Git reset, clean или database downgrade.

## **10. PHASE 6 — ACCEPTANCE VERIFICATION**

Каждая MIG считается завершённой только после наблюдаемого выполнения соответствующего AC.

Формат итоговой проверки:

`DIFF → MIG → AC → code paths → test command → observed result → status`.

### **Обязательные acceptance journeys**

| Путь                      | Проверяемый результат                           |
| ------------------------- | ----------------------------------------------- |
| Login → Library → Logout  | Auth/session/permissions сохранены              |
| Folder create/edit/delete | Реальная запись и reload                        |
| Sections/views            | Selection, focus, responsive, persistence scope |
| Material CRUD             | Полный DTO round-trip                           |
| Workshop/formulas         | Схема и version guards сохранены                |
| Bulk                      | Лимиты, ownership, partial failure              |
| Folder JSON import        | Validate/commit с real backend                  |
| Quick Import              | Source spans, duplicates, retry/receipt         |
| Focus                     | Настоящие scheduler/answer/Undo                 |
| Mock/Deep                 | Настоящий graph/session                         |
| Statistics                | Реальные aggregation/timezone                   |
| Settings                  | Полная донорская композиция и user scope        |
| Motion                    | Visual fidelity, focus, reduced-motion          |
| Mobile                    | Все ключевые действия доступны                  |
| Rollback                  | Безопасный возврат старого frontend             |

### **Правила готовности**

`COMPLETE` допускается только если:

1. Все 84 MIG учтены.
2. Все 84 AC получили реальные результаты.
3. Все 55 DIFF имеют корректную disposition и проверку.
4. Все неподтверждённые DEC обозначены отдельно; для полного продуктового объёма они должны быть разрешены либо явно исключены пользователем.
5. Все поддержанные production-функции сохранены.
6. Все подтверждённые Atlas UI экраны доведены до целевого вида.
7. Нет mock-подмен persisted flows.
8. Все обязательные Go/TS/DB/E2E тесты прошли либо имеются отдельно утверждённые исключения.
9. Реальный served bundle проверен.
10. Полная визуальная и мобильная приёмка пройдена.
11. Rollback rehearsal выполнен.
12. Все критические отрицательные сценарии проверены.

Structural validator подтверждает только целостность связей. Он не заменяет source-driven review и реальное исполнение.

## **11. ARCHITECTURAL RULES**

**A. Не менять доменную логику ради дизайна.**\
Production Go/PostgreSQL authoritative.

**B. Не менять утверждённый дизайн ради простоты реализации.**\
Atlas UI authoritative для визуальной композиции и motion.

**C. Не переносить mock store как production state.**\
Persisted operations — только через действующий server contract.

**D. Не добавлять неутверждённые server capabilities.**\
Public, move/copy, export, account preferences и новые transition semantics требуют проверки/approval.

**E. Сохранять production-only возможности.**\
Отсутствие функции в доноре не разрешает её удалить.

**F. Не делать destructive migrations.**\
Все тесты с БД — только в disposable environment.

**G. Не ослаблять тесты.**\
Исправлять ошибочный oracle можно только после доказательства исходной серверной семантики.

**H. Не терять пользовательские изменения.**\
Сохранять незакоммиченные файлы Quick Import и прочие unrelated modifications.

**I. Не использовать опасные Git shortcuts.**\
Запрещены `git reset --hard`, `git clean -fd`, массовый overwrite и commit/push без запроса.

**J. Не выдавать непроверенное за готовое.**\
Source evidence, checkpoint claims, structural PASS и runtime PASS — разные уровни.

## **12. AUTONOMY**

Работай автономно, но в пределах утверждённых решений.

Не спрашивай разрешение на рутинную frontend integration, исправление подтверждённой ошибки UI, добавление тестов, DTO adapters, accessibility fixes или safe refactoring.

Не заканчивай задачу только потому, что один DEC остаётся PENDING. Продолжай независимые работы.

**Но не решай самостоятельно:**

- Новую доменную семантику обучения.
- Разрешение публичного доступа.
- Destructive data migration.
- Новые существенные API.
- Необратимое удаление данных.
- Изменение утверждённых пользовательских сценариев.

### **Правило непрерывности**

Если контекст или исполнительный бюджет ограничен:

1. Сохрани точный checkpoint в репозитории.
2. Укажи текущую MIG/AC.
3. Запиши изменённые файлы.
4. Запиши тесты и их фактический статус.
5. Зафиксируй нерешённые DEC и их влияние.
6. Опиши следующую конкретную операцию.
7. Продолжай выполнение, когда среда позволяет возобновление.

**Checkpoint — механизм сохранения прогресса, а не разрешение объявить миграцию завершённой.**

Если текущая среда не позволяет продолжить автоматически, сообщи об этом честно, не обещая фоновое выполнение.

## **13. FINAL REPORT**

Подготовь один подробный финальный отчёт на русском языке.

Он должен содержать:

- Общий статус `COMPLETE / PARTIAL / BLOCKED`.
- Количество MIG в каждом статусе.
- Все выполненные MIG и соответствующие AC.
- Все unresolved DEC.
- Список изменённых файлов.
- Сохранённые server contracts и алгоритмы.
- Все реализованные Atlas screens.
- Все реализованные анимации.
- Go/DB/TS/Playwright результаты с командами.
- Разделение fixture tests и real API tests.
- Проверку served bundle.
- Visual acceptance evidence.
- Mobile/accessibility evidence.
- Security/permissions checks.
- Rollback evidence.
- Оставшиеся риски и точный незавершённый scope.

Для каждой значимой реализации укажи:

**Требование → Код → Тест → Доказательство → AC status.**

Не называй тест `PASS`, если он не запускался. Не называй всю миграцию `COMPLETE`, если обязательные AC не закрыты.

## **14. START EXECUTION**

**Начни исполнение полного оставшегося переноса Atlas UI в Knowledge-Platform прямо сейчас.**

Первый конкретный шаг:

1. Открой текущий `Knowledge-Platform-Atlas-PARTIAL`.
2. Сохрани имеющиеся пользовательские изменения.
3. Прочитай основную страницу плана в Notion и все 16 частей.
4. Сверь 84 MIG, 84 AC, 55 DIFF и 11 DEC с кодом.
5. Проверь предыдущие PASS на регрессии.
6. Закрой `MIG-0005` и известные baseline discrepancies.
7. Начни первый безопасный незавершённый vertical slice.
8. Пройди RED → GREEN → REFACTOR → VERIFY → AC.
9. Продолжай по dependencies, пока не будут завершены все подтверждённые доступные задачи.
10. Проведи полную приёмку, включая реальный Go/PostgreSQL, browser, visual и rollback.

**Не создавай новый MVP. Не останавливайся после foundation. Не ограничивайся отчётом или планом.**

Твоя конечная цель:

> Полностью интегрированная Knowledge Platform с настоящей серверной логикой и всеми утверждёнными интерфейсами и анимациями Atlas, проверенная на реальных пользовательских сценариях.

Если часть работы объективно заблокирована нерешённым решением, полностью реализуй остальной разрешённый scope, сохрани точный блокер и не подменяй недостающую функцию фиктивным успехом.

**START EXECUTION.**

Это мастер-промпт для **исполнения всей оставшейся миграции**, а не для повторения четырёх этапов исследования.

Главный практический нюанс: чтобы агент действительно использовал все 84 подробные спецификации, ему нужен доступ к 16 страницам Notion. Если он не может открыть их, следует предоставить Markdown-экспорт; в противном случае полноту соответствия плану нельзя считать проверенной.