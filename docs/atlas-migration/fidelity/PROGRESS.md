# Atlas Fidelity Recovery — актуальный прогресс

Актуальное состояние продолжения находится в ../EXECUTION_STATE.md и AC_STATUS.md. Ниже — исторические заметки первой Library-волны, а не финальная приёмка. С тех пор перенесены Folder Workspace/preview/drawer, material/folder/quick appearance editors и Quick Import input/review. DEC-0008 утверждён пользователем: открытая карточка + Далее = правильный ответ через реальную команду сервера. Полная цель не завершена, карусель Focus и остальные экраны ещё требуют исполнения и проверки.

Цель остаётся ACTIVE. COMPLETE не доказан. Этот документ не заменяет полную приёмку остальных экранов.

Источник: MASTER_PROMPT.md в этой папке (копия вложения d91073cc). Рабочая база на старте: git b60bdd3; worktree был чистым. Донор не изменялся. Снимки и чтение CSS выполняются из реально запущенного donor Vite :4174; production — существующий Go :8088 с одноразовой QA PostgreSQL. :8087 — прежний UI для ранее выполненной rollback rehearsal. Исходные production API, Go, SQL и алгоритмы в recovery не менялись.

## Выполненные действия и доказательства

- До изменений снято 60 парных состояний (пять экранов × шесть ширин × два приложения): visual-evidence/before. Это baseline, не visual PASS.
- Первое измерение Library: donor grid Y≈311, production Y≈653 при 1440px. В production была отдельная повторная секция Favorites и карточки с лишними описаниями/footers. Это визуальный RED.
- Library JSX заменён донорской композицией: один header, tabs, поиск/сортировка, четыре icon views, секции, одна сетка, donor folder surface/controls и recent links. Production-only функции размещены в дополнительном меню, контекстном меню папки и bulk-панели.
- Стили извлекаются из фактического порядка style[data-vite-dev-id] запущенного донора. Сохраняется относительная специфичность исходных selector/ancestor rules. Keyframes ограничены используемыми именами и имеют отдельный префикс. Не копировались donor reducers/store/domain services.
- Чистый folder-color-v6 algorithm перенесён с адаптацией только его type dependency; реальные цвета, saturation и brightness связаны с существующими preferences.
- Исправлены исходные breakpoints Shell: 200px sidebar при ≤1250, 180px при ≤980, padding 25px на tablet и 18px на mobile. Названия навигации соответствуют донору. Header search честно ищет папки в текущей Library, без имитации cross-entity/material search. Logout доступен через профиль и через Settings.
- Старые /sections/:sectionID открывают тот же Library adapter; invalid ID даёт безопасное empty state. Существующее локальное хранение секций и все seven sort options сохранены.
- Реальный motion RED показал 0 анимаций: ref нового folder-grid требовал data-layout-id, а компонент использовал старый data-layout-card. Исправлена привязка wrapper/surface; skin query принимает новый presentation class. Алгоритм FLIP/gooey не переписывался.
- library-states-6 содержит normal на шести ширинах и дополнительные grid/compact/dense/list/selected/menu при 375/1440. library-motion содержит реальные webm, sampled RAF geometry и финальные PNG обоих приложений. В первом сравнении получено 40 donor / 61 production frames; текстовый filter = none. Эти числа не являются сертификацией FPS физических устройств.
- iteration-4/5 measurements: grid x/y/width совпали на 768/1024/1440; на mobile ширина и x совпали, grid Y отличается на 3px. Список данных отличается порядком/created_at и названиями метрик: это отмечается отдельно от layout.
- Последний подтверждённый прогон до локального уточнения bulk/recent: npm run check PASS; fidelity-interactions-6: 4/4 PASS. Проверены реальные auth, CRUD, favorites reload, preview, четыре вида и DOM identity selection, session start, difficulty PATCH, legacy section reload/invalid ID, реальная FLIP-анимация и reduced motion.
- Go-served JS/CSS проверены по SHA256 против web/dist; результат — served-assets.json. Нужно обновлять после каждой окончательной сборки.

## Операция в работе

Текущий exec session 53174 выполняет финальную проверку итерации 7: check → пять новых Playwright тестов (включая confirmed real bulk delete) → library-states-7 → comparative motion → served asset hashes. Выводы: tmp/fidelity-check-7.log, fidelity-interactions-7.log, fidelity-states-7.log, fidelity-motion-7.log. При продолжении сначала опросить живой handle или прочитать конечные результаты; не объявлять их PASS заранее.

После сборки все визуальные артефакты повторно сверить. Последние исправления: размер recent title по donor (20px); компактная donor bulk composition с прежними real actions; aria-label primary folder link. До этого подтверждённые артефакты находятся в states-6, а не в states-7.

## Следующие обязательные операции

1. Завершить проверку итерации 7; просмотреть normal/views/selected/menu и motion samples. Оставшиеся существенные расхождения Library исправлять до перехода дальше. Дополнительные production actions и scoped header search сохраняют контракты; public catalog остаётся явно недоступным, fake copy/export нет.
2. Проверить long titles, empty/error, keyboard/off-canvas, 200% zoom, большой набор папок и прерывания motion. Это ещё не закрыто полным visual PASS.
3. Folder Workspace/Editors: есть парный baseline folder-before, но нужно повторить capture с новым explicit wait (.material-v2-row / .material-row), затем перенести фактический JSX/CSS из donor Library.tsx, MaterialWorkspace.tsx, Editor.tsx, FolderEditor.tsx. Сохранить все production fields/schema/profiles/exercises.
4. Quick Import: фактический donor Importer/FolderImport layout, затем source/review/errors/commit/receipt/recovery с production parser.
5. Focus A: полностью перенести Training/Sessions/TrainingExperience composition и временные states; server commands/snapshots сохраняются. DEC-0007 уже утверждён: difficulty меняется напрямую, без дополнительного confirmation.
6. Mock/Deep Interview: donor setup/preset/session layout, реальные graph/current/receipt/Undo/End/Resume.
7. Home/Statistics/Settings: baseline before уже есть; фактические donor composition/controls и все состояния ещё требуют recovery и парной проверки. Не объявлять прежние presenter-компоненты завершёнными.
8. Shared dialogs/controls, вся responsive/motion/accessibility matrix, актуализация original 84 AC плюс UI-AC-01…15, functional regressions и заключительный requirement-by-requirement audit.

## Ограничения и сохранение данных

Приватный tmp/fidelity/account.json содержит только синтетический QA account, но его всё равно нельзя включать в архивы/evidence. tmp/atlas-test-env.json также приватен. QA API процессы и PostgreSQL пока нужны для дальнейшего сравнения; их не останавливать до окончания работы. Порты донора :4174/:4175 не принадлежат этому recovery запуску и не должны останавливаться.

Быстрые ссылки recent используют реальные материалы из четырёх последних папок; tooltip сообщает область. Это не заявляется глобальным read model всей библиотеки. Новые server capabilities не создавались. Pending DEC не переводились в APPROVED автоматически.

Прежние REPORT.md/CHECKPOINT.md относятся к историческому foundation и не описывают визуальную готовность текущего recovery. Старые 141/141 не заменяют регрессию после новых JSX изменений.
