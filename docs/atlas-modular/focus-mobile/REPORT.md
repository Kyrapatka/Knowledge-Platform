# Мобильный Focus — перенос в Knowledge Platform

База: `0c2a66eda08fbc776af0ef3454055dd8a45775f4`, основной проект. Донорские Sessions.tsx, TrainingExperience.tsx, modular-recovery.css и 360-header.png совпали с четырьмя SHA-256 из передачи. Существующий ui-context-bridge к работе не относится.

| Пункт | Состояние до правки | Решение |
| --- | --- | --- |
| FR-1 | Меню находилось в дополнительной строке шапки | Перенести один существующий триггер в центр первой строки на ≤700 px. Порядок Tab: назад, меню, завершение, сложности, настройки. Сохранить Escape, возврат фокуса и доступное имя ссылки при сокращении текста. |
| FR-2 | Сложность сохранялась на API, настройки были текстовой кнопкой | Оставить MaterialDifficulty и его блокировку, результат и ошибку. Перенести настройки во вторую строку и визуально оставить шестерёнку. |
| FR-3 | Содержимое уже прокручивалось, звук находился в шапке, дублирующий заголовок был виден | Сохранить разметку ответа, Markdown, детали и язык озвучивания. Перенести TrainingAudio в верхнюю часть области карточки на мобильном. |
| FR-4 | Две оценки и отдельный Skip rehab существовали, Undo позиционировался поверх навигации | Сохранить те же действия, расположить навигацию и Undo в одном ряду с переносом при нехватке места, поднять высоту обеих оценок до 54 px. |
| FR-5 | Next, история, Undo, Finish/Continue и повтор команды уже реализованы | KEEP_PRODUCTION для обработчиков и протокола, проверить на Go API с изолированной PostgreSQL. |

## Среда и RED

- Edge Headless, Go API на `127.0.0.1:8089`, изолированная локальная PostgreSQL с именем `atlas_qa_*`, миграции до версии 26. Go обслуживает `web/dist`. Тест создаёт временные аккаунт, папку и материал через настоящий API.
- Команды запуска из корня: `go build -o tmp/focus-mobile-api.exe ./cmd/api` и `go run ./cmd/migrate up` после загрузки приватного QA-окружения, затем `tmp/focus-mobile-api.exe` с `HTTP_ADDRESS=127.0.0.1:8089`. Приватный DSN и JWT не включены.
- RED: исходный `npm.cmd run build` (0), затем `npm.cmd exec playwright test -- tests/atlas-fidelity-interactions.spec.ts --grep 'mobile menu starts|mobile Focus long' --reporter=list` (1). Два предметных падения: меню на 91,2 px ниже центра строки завершения, заголовок Short Answer виден после раскрытия.
- Первый промежуточный GREEN встретил HTTP 404 во время замены dist параллельной сборкой. Этот результат относится к запуску окружения. Повтор запущен строго после завершения финальной сборки.
- `npm.cmd exec prettier -- --write <изменённые файлы>` (0), `npm.cmd run check` (0: TypeScript, Prettier, OpenAPI 63 пути / 77 операций, production build). Vite сообщил о чанке больше 500 кБ.
- Edge загрузил HTML `/train`, JS и CSS с Go. SHA-256 всех пяти проверенных ответов совпал с `web/dist`, ошибок JavaScript при загрузке не было. [Хеши](../../../tmp/focus-mobile-evidence/served-assets.json).

## Соответствие критериям

| Критерий | Реализация | Проверка | Статус |
| --- | --- | --- | --- |
| AC01 | Единственный FocusContextMenu в первой строке, ссылка со стандартным доступным именем и сокращаемым видимым текстом | 360×640: геометрия трёх элементов, Enter, Escape, возврат фокуса. Снимок на 320 px показывает видимую полную подпись. | PASS |
| AC02 | Три кнопки MaterialDifficulty, отдельная шестерёнка, статус под группой | 360×640: размеры и выравнивание; инъекция ответа 503, затем настоящий PATCH; GET подтверждает hard, reload сохраняет выбор и material ID. | PASS |
| AC03 | Answer без Short Answer, компактный текст и прокручиваемая карточка | Короткий и длинный ответ на Go API; два абзаца, жирная последняя строка, End на 320×480; существующий кейс формулы с KaTeX и поддержкой. | PASS |
| AC04 | TrainingAudio в верхней части карточки и прежний PronounceButton. Выбор языка остался в том же выражении | Touch mute, клавиатурное раскрытие панели и Escape. Отдельная регрессия проверяет сохранение громкости после reload. Физическое прослушивание и все комбинации голосов не проверялись. | PASS для управления, NOT RUN для физического звука |
| AC05 | Две равные оценки, Undo в навигации на мобильном. Условие rehab/extra и обработчик Skip rehab сохранены | 320/360/393 и 1440 px: оценки без наложения, на ≤700 px ≥54 px. Реальный Wrong и Undo, счётчик неправильных ответов после Undo возвращается к 0. При подставленном ответе API с kind=rehab тест на 320×480 подтвердил доступность и отдельный запрос Skip rehab без отправки оценки. Реальный пропуск серверного rehab в этом прогоне не инициирован. | PASS для UI, NOT RUN для реального Skip rehab |
| AC06 | Next/история/повтор/Undo/Finish используют прежние команды | Двойное нажатие Next даёт одну оценку correct. История не записывает оценку, повтор после потери ответа использует одинаковый command_id, Undo возвращает счётчик, Finish/Continue сохраняет план. | PASS |
| AC07 | Компактная ветка включается на активной карточке при ≤700 px | 1440×900 сохраняет Short Answer и прежнее положение звука; прошли проверки экрана итогов, интервью, настроек и SHA-256 ресурсов. | PASS |

Изменённые файлы: `web/src/training.tsx`, `web/src/atlas/focus-experience.tsx`, `web/src/atlas/focus-adapter.css`, `web/tests/atlas-fidelity-interactions.spec.ts`, `web/tests/mobile-collection-recall.spec.ts`, этот отчёт. База осталась `0c2a66e`; изменения в рабочем дереве.

Сравнение на 360 px: [до](../../../tmp/focus-mobile-evidence/before-360-header.png), [донор](../../../tmp/focus-mobile-evidence/donor-360.png), [после](../../../tmp/focus-mobile-evidence/360-header.png), [меню](../../../tmp/focus-mobile-evidence/360-menu.png). У оригинальной вкладки донора показано название папки, в основном продукте сохранена ссылка «Библиотека». Навигация и Undo при нехватке ширины переносятся, на 393 px помещаются на одном ряду.

Длинный ответ: [320×480 до](../../../tmp/focus-mobile-evidence/before-320-answer-top.png), [после](../../../tmp/focus-mobile-evidence/320-answer-top.png), [после End](../../../tmp/focus-mobile-evidence/320-answer-end.png), [393×720](../../../tmp/focus-mobile-evidence/393-answer.png), [1440×900](../../../tmp/focus-mobile-evidence/1440-answer.png).

## Итог основного прогона

- `E2E_BASE_URL=http://127.0.0.1:8089`, `ATLAS_QA_AUTH_INTERVAL_MS=12500`.
- `npm.cmd exec playwright test -- tests/atlas-fidelity-interactions.spec.ts tests/mobile-collection-recall.spec.ts --grep 'mobile menu starts|mobile Focus long|real formula exercise|revealed Focus Next|Focus summary keeps|Focus Finish shows|Atlas interview retains|Focus carousel folder|training drawer presets|Focus Next retries|recall answers fit' --reporter=list --output=../tmp/focus-mobile-acceptance` — 17 PASS (0). Десять сценариев с реальным API, семь браузерных регрессий с контролируемыми ответами API.
- `npm.cmd exec playwright test -- tests/mobile-collection-recall.spec.ts --grep 'mocked rehab' --reporter=list --output=../tmp/focus-mobile-rehab` — 1 PASS (0).
- Проверка форматирования пяти изменённых файлов и `git diff --check` — 0.
- NOT RUN: физическое прослушивание синтеза речи, реальный Skip rehab, полный Playwright за пределами затронутых сценариев. FAIL/BLOCKED в итоговом основном прогоне отсутствуют.

- Финальный повтор: `npm.cmd exec playwright test -- tests/atlas-fidelity-interactions.spec.ts --grep 'mobile menu starts' --reporter=list --output=../tmp/focus-mobile-final-short` — 1 PASS (0). Пауза отключила оценку, продолжение её вернуло. Необработанных ошибок JavaScript в сценарии не было. [Короткий ответ после анимации](../../../tmp/focus-mobile-evidence/360-short-answer.png).
