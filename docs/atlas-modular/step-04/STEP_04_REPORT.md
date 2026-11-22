# STEP 04 — Home и Statistics: COMPLETE

2026-11-22. Production: E:/go_pr/knowledge-platform, main, базовый HEAD03bae92. FR-20…24 реализованы; AC-38…48 PASS в пределах проверок ниже. Этап05 не начат. SYNC-01 отложен пользователем, не реализован и не заявлен PASS.

## Реализация

Рядом с «Вся библиотека» добавлены «Недавние»: пять последних тренировавшихся папок, полный список, пустое состояние, актуальные названия и переход в папку. Отдельный lastTrainedAt хранится в прежних user-scoped library preferences. Событие записывается после успешного существующего combined/current/mock-interview start. Открытия сохраняют только прежний lastUsedAt, библиотечная сортировка не изменена. История подписана «На этом устройстве». Старый lastUsedAt смешивал открытия с тренировками, поэтому в новую историю не преобразуется. Старые занятия до регистрации этого события автоматически не восстанавливаются. Ошибка/отмена старта не доходят до записи события. Переименования берутся из library, удаление обрабатывается фильтром живых IDs и существующим prune. Дополнительные session GET ради Home не используются: они могут двигать сессию.

Избранное использует прежний FolderCard/FolderAppearance. Scoped Home hover/active сохраняют персональные skin/border, keyboard focus тоже получил собственный цвет. Lift+Glow этапа01 сохранён. Dashboard/«Сегодня»/текущая сессия и секции не перепроектировались.

Scale статистики размещён в header. Постоянная timezone строка убрана. Знак ⓘ видим при desktop hover/focus и постоянно на touch. Открывается по click/Enter/tap, закрывается Escape/outside/«Закрыть». Текст использует response statistics.timezone, invalid timezone получает безопасное объяснение. Прежние запросы Europe/Moscow не изменены. Daily даты сервера авторитетны; helper использует Intl вместо фиксированного +3, недели по-прежнему начинаются в понедельник.

Карусель, соседние previews и scroll-snap сохранены. ResizeObserver измеряет текущую карточку, высота следует содержимому; reduced-motion отключает transition. Подробнее расположен после раскрытых details, у нижнего края. Существующий detail — inline реальные агрегаты уникальных материалов и занятий, новый маршрут не выдуман. Prev/next, dots, bounds, клавиатура и native touch swipe работают. Повторное нажатие активного масштаба не сбрасывает слайд. Reload/Back возвращают Дни/current по прежнему mount-контракту.

## Diff и владельцы

Восемь frontend source files этапа:

- web/src/atlas/home.tsx — recent list и единая семантика существующих Home-подборок.
- web/src/library/preferences.ts и preferences-context.tsx — lastTrainedAt/markTrained, прежний формат/version сохранён.
- web/src/training.tsx и mock-setup.tsx — замена прежнего markUsed в существующих успешных training visits/start; бизнес-команды сохранены.
- web/src/atlas/statistics-periods.tsx и statistics-adapter.css — scale/popover/calendar/footer/height.
- web/src/atlas/library-adapter.css — scoped Home recent/appearance/focus.

Тесты: новый web/tests/atlas-step04.spec.ts; в atlas-step02.spec.ts добавлено ожидание ответа сортировки перед открытием material menu. Новых dependencies нет. Полный dirty diff включает этапы01–03; их код сохранён, в том числе прежние изменения training.tsx/library-adapter.css. Пользовательский .gitignore не редактировался. Backend/API/БД/auth/SRS/инфраструктура не менялись. Коммитов, push и deployment нет.

## RED → GREEN / VERIFY

RED: на работающей странице отсутствовали «Недавние» рядом с библиотекой; тест упал на отсутствующем элементе. Исходные [Home](evidence/before-home.png) и [Statistics390](evidence/before-statistics-390.png). Это UI-дефект, не ошибка запуска.

- npm run check PASS: tsc, Prettier всего web, OpenAPI63 paths/77 operations, production build. [Лог](evidence/check.log). У Vite сохраняется предупреждение chunk>500kB, сборка успешна. Отдельного ESLint script нет.
- E2E_BASE_URL=http://127.0.0.1:8089; playwright tests atlas-step04 + library-preferences: 21 PASS. [Лог](evidence/final.log).
- Целевые регрессии atlas-fidelity-interactions/step01/step02/step03: Home, Statistics, appearance dialog/persistence, hold/cancel, материалы5widths, Focus390 — 11 PASS. [Лог](evidence/regression.log).
- Дополнительно keyboard/native touch carousel и normal-motion Home lift/reduced-motion: 2 PASS. [Лог](evidence/inputs.log).
- Итого **34 уникальных финальных сценария PASS**, без FAIL/FLAKY/SKIP. [Результаты с точными названиями тестов, console-check и geometry](evidence/browser-results.json).
- Обслуживаемые JS/CSS совпадают по SHA256 с dist: [served-assets](evidence/served-assets.json). [Хеши восьми исходников](evidence/source-hashes.json). Во время финальных прогонов пересборок не было.
- git diff --check PASS; diff/status snapshot сохранён в evidence.

Реальный backend: training history/start/rename/delete/reload, HomeToday/favorite/create, Statistics totals/detail/history/directions, Focus difficulty/summary. Большая историческая/viewport матрица использует deterministic API-fixtures только внутри Playwright. В production заглушек нет. Собственный Go8089 и изолированная QA-БД; приватные credentials/env/token и сырые auth traces в evidence не копировались. Регистрации соблюдают прежний rate-limit через необязательный test-only pacing. В новых browser cases ошибок консоли нет; исключена только ожидаемая anonymous refresh401 с точным URL/message фильтром.

Superseded прогоны не скрыты: initial final14PASS/7FAIL — синтетический pointerdown не создавал native hover/active; реальному press также требовалось дождаться фокуса/прокрутки. Тест исправлен на реальную мышь, проверяет data-pressing и оба цвета; повторены все7 размеров. Initial regression9PASS/1FAIL — меню открывалось до debounced sorting response; добавлено ожидание ответа, все5 material widths повторены. Keyboard focus Home дополнительно приведён к персональному цвету. Итоговые34 сценария зелёные; история прогонов отражена в browser-results.json.

## Приёмка

| AC | Экран/действие → файл | Наблюдение / evidence | Статус |
|---|---|---|---|
| 38 | Home open/start → home.tsx, preferences*, training.tsx | Открытие не добавляет, успешный start добавляет. Real history test, [история](evidence/real-history.png), browser-results.json | PASS |
| 39 | Recent0/1/5/10, repeat/rename/delete/reload → те же | Свежий first, duplicate1,5preview/10all, rename, удалённого link нет, переход в папку. [Home390](evidence/390-home.png), real history/recent preview tests | PASS |
| 40 | Избранные2цвета/long title/HomeToday → library-adapter.css/shared FolderCard | Собственные border/skin/outline/glow, normal lift и reduced motion; dashboard counts совпали с API. [Розовая](evidence/390-favorite-press-0.png), [синяя](evidence/390-favorite-press-1.png), [lift](evidence/home-lift.png), [реальный Home](evidence/home-real-metrics.png) | PASS |
| 41 | Четыре масштаба/7widths → statistics-periods.tsx/css | Day4 vs week/month/90days12, индексы14/8/6/3; все варианты доступны320. Real API regression отдельно. [320](evidence/320-statistics.png), [1280](evidence/1280-statistics.png) | PASS |
| 42 | Timezone → statistics-periods.tsx | Постоянной строки нет, прежний API, server dates; Moscow/NewYork day/week boundary assertions. [390](evidence/390-statistics.png), results | PASS |
| 43 | Desktop hover/focus/click/Enter/Escape/outside → тот же/css | Idle hidden; hover не открывает; click/Enter показывают response timezone; outside/Escape закрывают, Escape возвращает фокус. [1280info](evidence/1280-timezone.png), results | PASS |
| 44 | Touch320/tap/Close/keyboard → тот же | Icon без hover, direct tap, bounds внутри320×568, безопасный invalid timezone. [Touch](evidence/touch-timezone.png), video в evidence/final | PASS |
| 45 | Cards/details/resize → тот же/css | Footer gap<40px на7widths, active height по содержимому, details без clipping. [Geometry390](evidence/390-geometry.json), [390](evidence/390-statistics.png), видео | PASS |
| 46 | Bounds/prev/next/dots/detail/keys/swipe → тот же | Disabled на границах, счетчик/точки меняются, detail реальные unique/sessions; keyboard/native touch. [Swipe](evidence/touch-carousel.png), results | PASS |
| 47 | Zero period/timezone/Back/reload → тот же | Нет повторений, нулевые/неполные данные, Moscow/NewYork/invalid; Back/Reload→currentDays как ранее. results, видео evidence/inputs | PASS |
| 48 | Shared consumers Library/Materials/Focus | 11регрессий +6preferences: Modal focus, appearance SaveCancelReload/Home, holdcancel, selection/sort/menu5widths, Focus390. [Регрессия](evidence/regression.log), results | PASS |

Снимки S14/S17 → favorites/Home, S15 → recent, S16 → statistics проверены визуально; красные пометки не переносились в UI. Viewport320×568,360×800,390×844,430×932,768×1024,1280×800,1440×900. Headless Edge, touch/CDP emulation; физические iOS/Android и полная WCAG2.2AA сертификация не заявлены. Принятое ранее исключение по исходным controls40–42px сохранено; глобальные tokens не менялись.

## Handoff

Этап04 COMPLETE в указанных пределах. Обязательных FAIL/BLOCKED нет. SYNC-01 DEFERRED по прямому решению пользователя. Этап05 не начинать без поручения. В следующей сессии сохранить dirty diff, прочитать EXECUTION_STATE/этот отчёт, затем task/spec/AC05 по новому поручению. Полный повтор всех прежних PASS и AC01…56 относится к окончательной приёмке этапа05.
