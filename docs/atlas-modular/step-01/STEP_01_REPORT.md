# Этап 01 — библиотека и оформление папок

2026-11-22. Итог: **PARTIAL**. Интерфейсная часть проверена; **SYNC-01 BLOCKED** — синхронизация оформления между независимыми устройствами отсутствует в действующем серверном контракте. Этап 02 не начат.

## Основание, Git и границы

Исполнен управляющий запрос из вложения `4df78afe-2838-4792-9e7b-9d740bb34df7/Pasted text.txt` и модуль `D:/Новая папка/Atlas_UI_Codex_MODULAR/tasks/01_LIBRARY_APPEARANCE.md`: FR-01…08, AC-01…13. Требование production имеет приоритет над UI-only формулировками комплекта. Скриншоты 6822/6824/6826/6847 изучены как изображения исходных проблем; красные пометки не переносились в продукт.

Репозиторий: `E:/go_pr/knowledge-platform`, ветка `main`, базовый HEAD `03bae92`. На старте изменён только пользовательский `.gitignore`; он сохранён. Старый перенос Atlas уже завершён и заново не выполнялся. Коммиты, push, deployment, смена ветки, изменения backend/API/БД и новые зависимости не выполнялись.

## DISCOVER → SPECIFY → RED → GREEN → REFACTOR

[IMPLEMENTATION.md](IMPLEMENTATION.md) содержит сопоставление требований, компонентов и владельцев состояния. [RED](evidence/red-regressions.json) и [исходный снимок](evidence/before-390.png) фиксируют подтверждённые дефекты. Ошибки первоначального запуска тестовой среды/фикстуры не считались продуктовым RED.

Реализовано:

- **FR-01:** снимок геометрии до смены URL, FLIP после фактического React commit; секции, сортировка, поиск, фильтры и виды используют текущую анимационную систему. FLIP 320 мс, enter 280 мс, exit 180 мс. SVG Gooey отделён от текста. Исчезающие DOM-карточки сохраняют scoped-оформление, находятся под движущимися карточками, не перехватывают клики и удаляются при прерывании/завершении.
- **FR-02:** безопасный первый отступ; смена секции сохраняет прокрутку, позиции для Back запоминаются сразу.
- **FR-03:** насыщенные Tinted/двухтонный Soft Gradient, выразительный Outline, спокойный Minimal, чёрный Onyx с собственным цветом. Пигмент поверхности отделён от контрастного foreground. Исправлены фактическая подложка иконки и Onyx в светлой теме: прежний контраст 2.30:1 больше не воспроизводится.
- **FR-04:** общий resolver реальной карточки и превью; прежние настройки, legacy-иконки, custom HEX и независимый iconColor сохранены. Save использует существующее локальное хранилище, Cancel оставляет прежнее оформление. Облачная часть BLOCKED.
- **FR-05:** отдельная строка checkbox/bookmark/menu, затем иконка и название. Закладка собственного цвета без фоновой плашки. Длинные названия переносятся.
- **FR-06:** Lift + Glow на ссылке, FLIP на родителе; move/scroll/cancel/release/blur снимают press. Свайп не превращается в переход. Смысл выделения/context menu сохранён.
- **FR-07:** прокручиваемый каталог иконок и безопасный footer; сохранены поиск, категории и стандартная иконка.
- **FR-08:** Modal начинает с доступного заголовка. Убраны autoFocus общего поиска и отложенный autoFocus импорта. Явное нажатие поля включает ввод; закрытие оформления и редактора папки возвращает фокус к сохранившейся кнопке. Guards несохранённого черновика сохранены.

Переиспользованы текущие Modal, FolderCard, FolderAppearance, нормализаторы preferences и WAAPI/FLIP. Отдельные архитектура и хранилище не создавались.

## Изменённые файлы

- `web/src/atlas/FolderAppearance.tsx`, `folder-card-preview.tsx`, `folder-color-v6.ts`, `folder-style.ts`: единые цвета, контраст, превью.
- `web/src/atlas/gooey-layout.ts`, `library-adapter.css`, `library-donor.css`: движение, exit-контекст, геометрия. В donor CSS убраны два мешавших мобильных `!important`.
- `web/src/atlas/shell.tsx`, `web/src/ui.tsx`, `web/src/features/quick-import/components/input-step.tsx`: фокус и явный ввод.
- `web/src/library/folder-card.tsx`, `customize-dialog.tsx`, `library-page.tsx`, `use-library-scroll.ts`: карточки/действия, секции, фокус, scroll.
- `web/tests/atlas-step01.spec.ts`: 19 проверок этапа. `web/tests/atlas-keyboard-flow.spec.ts`: вход через заголовок и обычный Tab.
- `docs/atlas-modular/`, отчёт и CURRENT_STATE в исходном комплекте. Хеши проверенных исходников: [browser-results.json](evidence/browser-results.json).

## Production-контракты и данные

Сохранены `/api/v1/library`, CRUD папок/материалов, browser auth и training session actions. Три сценария используют настоящий Go API и одноразовые QA-аккаунты: редактор/сохранение папки, библиотека/четыре вида/предпросмотр, клавиатурный путь папка → материал → импорт → тренировка. Остальные фикстуры явно ограничены тестами; в продукт заглушки не добавлялись.

Go, PostgreSQL, auth, API/OpenAPI, оценивание, расписание, прогресс и алгоритмы интервью не изменены. Использована собственная локальная QA-база с проверкой имени/адреса; пользовательская БД не мигрировалась. Приватное окружение, пароли, токены и сырые auth traces не включены в evidence.

## VERIFY

**После последней правки: 51 PASS, 0 FAIL, 0 SKIP, 0 flaky, около 3 минут.** [Все сценарии и результаты](evidence/browser-results.json).

1. `go build -o tmp/atlas-step01-api.exe ./cmd/api` — PASS. Полный backend unit/integration suite не запускался: backend/контракты не изменены; реальные API-сценарии проверены браузером.
2. В `web`: `npm run check` — PASS: TypeScript, Prettier, OpenAPI (63 paths / 77 operations), production build. [Лог](evidence/frontend-check.log). Отдельного ESLint-скрипта нет. Предупреждение Vite о chunk >500 kB не является ошибкой сборки.
3. `git diff --check` — PASS. В diff отсутствуют Go/SQL/API и новые зависимости.
4. Headless Microsoft Edge, Go-served build `http://127.0.0.1:8089`. SHA256 обслуживаемых JS/CSS совпадают с `web/dist`: [served-assets.json](evidence/served-assets.json). Итоговая приёмка выполнена на собранной версии.
5. Размеры: 320×568, 360×800, 390×844, 430×932, 768×1024, 1280×800, 1440×900; прежние проверки также 375/420/1024 px. Touch taps, cancel/move, Tab, reduced motion, corrupt/unavailable storage, auth refresh, ошибка/конфликт Copy, 100 папок, массовые действия и подтверждённое удаление в QA.

Повторить выбранный набор из `web` (PowerShell, только собственная QA-база):

```powershell
$env:E2E_BASE_URL='http://127.0.0.1:8089'
npx playwright test tests/atlas-step01.spec.ts tests/atlas-keyboard-flow.spec.ts tests/atlas-modal-motion.spec.ts tests/library-ui.spec.ts tests/atlas-migration.spec.ts tests/atlas-fidelity-interactions.spec.ts --grep 'vivid surfaces|opening searchable|sections animate|mobile service|appearance layout|Save, Cancel|view, sort|touch search|global theme|folder skins|records consecutive|keyboard-sized|keyboard-only|layer exits|folder editor saves real|real Library retains four|Atlas shell preserves|palettes survive|mobile navigation|appearance handles|donor folder icon|library grid/list|library list fits|Atlas settings fit|folder description preserves|Library organization|Library recently used|Copy dialog default|Corrupt preferences|Deleted default|Mobile long category|Folder bulk visible' --reporter=list --output=test-results/step01-final
```

## ACCEPTANCE

| AC | Реализация → проверка / доказательство | Статус |
|---|---|---|
| 01 | LibraryPage/FLIP → `sections animate…`; [00](evidence/motion-00-all.png), [01](evidence/motion-01-base.png), [02](evidence/motion-02-base.png), [03](evidence/motion-03-base.png), [04](evidence/motion-04-base-settled.png), [05](evidence/motion-05-education.png), [06](evidence/motion-06-education-settled.png) | PASS |
| 02 | SVG отдельно, прерывание/exit → [измерения](evidence/section-motion-frames.json): общая карточка X555.5→268, Gooey pairs >0, filter none; быстрые переключения без оставшихся ghosts, skin exit-карточки сохранён | PASS |
| 03 | URL section + view/sort + стабильные IDs → `view, sort…`, real Library four views, прежний grid/list test | PASS |
| 04 | Отступ/scroll restore → [320](evidence/library-320.png), [360](evidence/library-360.png), [390](evidence/library-390.png), bounds header/h1 и Back scroll test | PASS |
| 05 | Общие skin tokens → [до](evidence/before-390.png), [тёмные](evidence/five-styles-dark.png), [светлые](evidence/five-styles-light.png); 5 вариантов совпадают с превью, фактический контраст стандартной иконки ≥3:1 | PASS |
| 06 | Собственный tone/mark/icon + press → [розовая](evidence/stage1-0-press.png), [фиолетовая](evidence/stage1-1-press.png), [синяя](evidence/stage1-2-press.png), их JSON: skin сохранён, lift -4px, собственный glow | PASS |
| 07 | Local draft/save/normalizer → Save/Cancel/reload/Home, global theme/accent/intensity/brightness, real editor; [390](evidence/saved-390.png), [1280](evidence/saved-1280.png) | PASS — локально |
| 08 | Один fixture → идентичные variant/color/icon на 390/1280; cloud sync отдельно BLOCKED | PASS — responsive fixture |
| 09 | Service row отдельно от Link/icon → bounds на 7 размерах, независимые checkbox/bookmark/menu, реальные переходы/выделение | PASS |
| 10 | Перенос названия → [390](evidence/library-390.png), [1280](evidence/library-1280.png), 7 размеров и 100 папок | PASS |
| 11 | Scroll каталога/body + footer → [иконки](evidence/dialog-390.png), [desktop](evidence/dialog-1280.png), [viewport 480](evidence/dialog-keyboard-480.png), [360](evidence/dialog-keyboard-360.png); последняя/стандартная иконка достижимы | PASS — emulation |
| 12 | Heading focus + явный ввод + opener restore → opening searchable/touch search/global search и real keyboard folder/material/import; фокус после закрытия возвращается | PASS — browser touch/keyboard |
| 13 | Press/FLIP независимо, cancel/scroll/release/reduced motion → mobile service/touch search/view-sort/keyboard tests; нет залипшего press/ghost | PASS |
| SYNC-01 | Серверный владелец appearance отсутствует → проверены действующие маршруты/контракт и локальные owners | BLOCKED |

## Ограничения и следующий шаг

**SYNC-01:** localStorage привязан к пользователю и обеспечивает reload/навигацию того же браузера. Для независимых устройств нужно отдельно согласованное серверное хранение: аутентифицированное чтение/запись, schemaVersion/revision, проверка folder IDs/прав, миграция и конфликты. Новые API не придуманы и не реализованы. Два независимых клиента с одним аккаунтом **NOT RUN**: необходимого контракта нет. Прежнее согласие на локальное хранение не выдано за выполнение нового cloud sync требования.

Физические iOS/Android и настоящая экранная клавиатура **NOT RUN**. Проверены Edge touch emulation и уменьшенная область 390×480/360. Это не полная WCAG 2.2 AA сертификация. Проверен контраст основного/вторичного текста на крайних настройках и фактических стандартных иконок; произвольный пользовательский iconColor требует индивидуальной оценки.

Риски следующего модуля: общая Modal начинает с заголовка, тесты должны учитывать Tab/явный tap. Exit-карточки должны оставаться в scoped-контексте, blur допустим только для декора. SYNC-01 остаётся открытым обязательством.

**Остановлено перед этапом 02 для проверки пользователем.**
