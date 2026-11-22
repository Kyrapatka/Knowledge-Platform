# Этап 03 — Focus и итоги занятия

2026-11-22. **COMPLETE для этапа 03: AC-21…37 проверены.** Этап 04 не начат. SYNC-01 остаётся отложенным по прямому решению пользователя.

## Основание и границы

Выполнен модуль `D:/Новая папка/Atlas_UI_Codex_MODULAR/tasks/03_FOCUS_RESULTS.md`, FR12–19, с production-ограничениями управляющего промпта. Изучены все S07–S13 (6833/6835/6837/6839/6841/6843/6845): пометки на изображениях не переносились в продукт.

Репозиторий E:/go_pr/knowledge-platform, main, базовый HEAD 03bae92. Правки этапов 01–02 и пользовательский .gitignore сохранены. Backend/API/БД/auth/SRS, состав команд оценки, лимит истории и правила Next/Undo не менялись. Коммитов и deployment нет.

## DISCOVER / SPECIFY / RED

[Карта требований и реализации](IMPLEMENTATION.md). Исходная карточка на 390×844 имела внутреннюю высоту 260px. На коротком экране оценивание выходило за viewport. Подтверждения исходного состояния: [320](evidence/before-320.png), [390](evidence/before-390.png), [430](evidence/before-430.png), [1280](evidence/before-1280.png).

Дополнительно при проверке обнаружены и исправлены: рост высоты карточки при внешней прокрутке длинного ответа на 1920px; перекрытие подписи оцениванием на 320×568; оставшиеся исходные CSS-переменные, приглушавшие цвета сложности. Ошибки регистрации QA 429 и ошибочные предположения старых тестов не считались продуктовым RED. Старые проверки прямой кнопки редактирования на мобильном обновлены под её разрешённый перенос в существующее меню.

## GREEN / REFACTOR

Изменены пять production-файлов:

- `web/src/training.tsx`: прежний Finish перенесён в контекстную строку рядом с возвратом; обработчик и guards сохранены.
- `web/src/atlas/focus-adapter.css`: компактная шапка, отдельная адаптация короткого экрана, крупная карточка, label/Listen в одной зоне, насыщенные сложности, симметричные оценки и Undo возле них, сетка итогов. Исходные ширина/поведение карусели и видимость соседей сохранены.
- `web/src/atlas/focus-experience.tsx`: высота от visual viewport и измеренных controls/nav/meta; стабильная координата при внешнем scroll, наблюдение за изменением шапки. Общий reveal существующих полей с порогом продолжения вниз, без каскада; память ручного закрытия рядом с прежней памятью open/scroll, в том же ограничении истории.
- `web/src/atlas/TrainingAnswerSections.tsx`: стабильный идентификатор реального раздела; пустые поля не дают мёртвые кнопки.
- `web/src/atlas/focus-summary.tsx`: общий класс для сетки пяти существующих действий; значения KPI и handlers не заменялись.

Тесты: новый `web/tests/atlas-step03.spec.ts`, обновлён `mobile-collection-recall.spec.ts` для мобильного редактирования через меню. В `atlas-fidelity-interactions.spec.ts` добавлено только необязательное замедление регистрации для QA, чтобы соблюдать неизменённый лимит сервера. Новых зависимостей нет. Общие FolderCard/Modal/selection предыдущих этапов не переписаны; общий reveal дополнительно проверен в интервью.

## Production-контракты

Сложность использует прежний MaterialDifficulty GET/PATCH. Оценка/Next/Undo/повтор потерянного ответа, current presentation, pool и session IDs остаются серверными. Next после раскрытия по-прежнему ставит «Правильно»; просмотр истории сам по себе не оценивает. Доступность прямой оценки на лицевой стороне сохранена по прежнему контракту.

Finish показывает реальные итоги, не завершает серверный план; Continue возвращает ту же сессию. New открывает настройки, Results ведёт в statistics, Library — в библиотеку. Проверка реального Finish/Undo подтверждает ответы 1 до отмены и 0 после; лишних finish-команд нет. Подразделы берутся из существующих полей, не выдумывались. Listen сохранён на той стороне, где он допустим для текущего направления вопроса.

Проверки реального API использовали одноразовые QA-аккаунты/материалы в собственной локальной QA-БД; долгий reveal также проверен через настоящий backend с definition/example/sources. Большие матрицы контента в mobile recall используют явно тестовые API-fixtures. В production-код заглушки не добавлены. Приватные учётные данные и сырые traces не включены в evidence.

## VERIFY

**28 уникальных сценариев имеют итоговый PASS; незакрытых FAIL нет.** [Подробные результаты и хеши исходников](evidence/browser-results.json).

Для точности истории проверок: основной прогон дал 27 PASS и одну ошибку искусственной границы теста «строго больше 360px» при фактических 360px. Требование задаёт увеличение относительно исходного экрана и использование свободного места, а не фиксированное число. Критерий заменён сравнением с измеренной базой 260px плюс проверкой оставшегося пространства и неперекрытия панелей. После этого все 6 целевых тестов повторены: **6 PASS, 0 FAIL**, включая консоль. В результирующем списке они заменяют ранние результаты этих же шести сценариев; это не 34 разных сценария.

- `npm run check` — PASS: TypeScript, Prettier, OpenAPI 63 paths / 77 operations, production build. После правок тестов format check повторён. [Лог](evidence/frontend-check.log). Отдельного ESLint нет; предупреждение Vite о большом chunk не является ошибкой сборки.
- Go-served сборка http://127.0.0.1:8089, не Vite dev: [SHA256 JS/CSS совпадают с web/dist](evidence/served-assets.json). После её сборки production-код не менялся.
- Размеры Focus: 320×568, 360×800, 390×844, 430×932, 1280×800. Регрессии длинных ответов также на 375/768/1440/1920px, до девяти ответов с Undo/reload/edit.
- Последнее измерение 390: внутренний scroll 382px вместо 260px, полный slide 424px. [Геометрия](evidence/390-geometry.json). Высота зависит от фактической шапки/подписи, не зафиксирована по скриншоту.
- Проверены wheel → продолжение → reveal, manual close, три flip, история и scroll restore, keyboard Enter, reduced motion, вертикальный touch через CDP без смены карточки, сложности без сброса answer-side, mute, пять действий итогов.
- Скриптовых/console ошибок в шести целевых сценариях нет: `WIDTH-console-check.json` и [sections-console-check.json](evidence/sections-console-check.json). Ожидаемый 401 анонимной bootstrap-проверки refresh исключён отдельно.
- `git diff --check` — PASS; Go/OpenAPI/SQL/auth изменений нет. Полный backend unit/integration suite не перезапускался: backend не менялся; реальные API-сценарии выполнены.

Повторить из web с собственным QA backend:

```powershell
$env:E2E_BASE_URL='http://127.0.0.1:8089'
$env:ATLAS_QA_AUTH_INTERVAL_MS='13000'
# Необязательный ATLAS_QA_ACCOUNT_FILE — приватный QA account для повторного входа.
npx playwright test tests/atlas-step03.spec.ts tests/atlas-fidelity-interactions.spec.ts tests/mobile-collection-recall.spec.ts --grep 'Focus|mobile menu starts|real formula|Atlas interview retains|recall|Recall|answer sections' --reporter=list
```

## ACCEPTANCE

| AC | Реализация → наблюдаемая проверка / доказательство | Статус |
|---|---|---|
| 21 | Измеряемый viewport/card → 260→382px на 390, [до](evidence/before-390.png), [после](evidence/390-question.png), geometry JSON | PASS |
| 22 | Внутренний scroll и short-height режим → [320](evidence/320-answer.png), [430](evidence/430-answer.png), границы metadata/оценок, весь длинный контент доступен | PASS |
| 23 | Header grid → Back слева, Finish справа с проверкой вертикального выравнивания; сложности видны, звук/настройки рядом, Edit через действующее mobile menu | PASS |
| 24 | Прежний TrainingAudio → mute меняет доступное имя, настройки/persistence/громкость в real API regressions; New/settings начинается с heading focus | PASS |
| 25 | Learning face grid → label слева, допустимый Listen справа, основной текст выше, без растягивания Listen | PASS |
| 26 | Тот же rotor/поля → [answer](evidence/390-answer.png), ожидание конца flip для снимка, длинные ответы/формулы/примеры/источник в scroll | PASS |
| 27 | Три level цвета → один aria-pressed, hard rgb(255,98,110), реальный PATCH; material/answer-side и сессия не сброшены | PASS |
| 28 | Rating row → равные высоты, симметрия и нижняя граница на пяти размерах, positive green, неперекрытие meta | PASS |
| 29 | Undo возле rating/nav → disabled без истории, реальные server Undo/счётчики, [real Undo](evidence/server-focus-real-undo.png) | PASS |
| 30 | Visible-heading arm + continuation threshold → появление/первое малое движение не открывает; дальнейший scroll открывает; [видео](evidence/sections-video.webm) | PASS |
| 31 | Общий reveal реальных nonempty fields → definition, sources, examples последовательно; full/code используют тот же механизм, реальные formula/interview fields сохранены | PASS |
| 32 | Closed/open/scroll maps → ручное закрытие не отменяется автоматикой; после оценки и Back восстановлены разделы и scrollTop; keyboard и reduced motion | PASS |
| 33 | Прежняя история/Next/rating → одна оценка Next, нет оценки при history, реальный Undo; vertical touch не меняет presentation/side | PASS |
| 34 | Адаптивная геометрия → no horizontal overflow, metadata не под рейтингом, 1920px regression; console errors пусты | PASS |
| 35 | Три KPI из view.summary → [итоги](evidence/390-summary.png), [реальные счётчики](evidence/server-manual-focus-summary.png), Undo проверяет 1→0 | PASS |
| 36 | Summary action grid → первый ряд из двух, Undo шириной ряда, Continue/New второй парой; 320px — одна колонка, [320](evidence/320-summary.png) / [1280](evidence/1280-summary.png) | PASS |
| 37 | Пять прежних handlers → Library/Results routes, Continue та же presentation/session, New=settings, Undo пересчитывает серверный результат и недоступен без истории | PASS |

## Свидетельства и пределы

Основной вид: [390 question](evidence/390-question.png), [390 answer](evidence/390-answer.png), [390 summary](evidence/390-summary.png), [desktop](evidence/1280-question.png). Видео: [reveal/touch/restore](evidence/sections-video.webm), [390 весь сценарий](evidence/390-video.webm). Остальные размеры и raw geometry/console-check — в evidence. Снимки до и после сделаны в реальном приложении на одинаковых CSS viewport; исходные телефонные изображения S07–S13 служат указаниями на проблемы, не pixel-perfect эталоном.

Это headless Edge с touch/CDP emulation, не физические iOS/Android. Аудиовыход физически не прослушивался; UI/контроллер звука и сохранение настроек проверены. Полная WCAG-сертификация не заявляется. SYNC-01 отложен пользователем и не выдаётся за выполненную синхронизацию.

Следующий этап учитывает новый начальный heading focus, исходную серверную семантику Next/Undo, локальную память раскрытий в пределах прежней истории и контекстное мобильное редактирование. **Остановлено перед этапом 04.**
