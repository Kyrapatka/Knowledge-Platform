# Этап 02 — материалы и массовое выделение

2026-11-22. **COMPLETE для этапа 02 (AC-14…20)**. Этап 03 не начат. SYNC-01 пользователь явно отложил на потом; серверная синхронизация не реализована и не заявлена как работающая.

## Scope и состояние

Production E:/go_pr/knowledge-platform, main, базовый HEAD 03bae92. Все незакоммиченные правки этапа 01 и пользовательский .gitignore сохранены. Изучены модуль 02, FR09–11, AC14–20 и изображения 6828/6830/6831. Управляющий production-промпт имеет приоритет над UI-only текстом пакета. Никаких backend/API/DB/auth/SRS изменений, новых зависимостей, коммитов или deployment.

[Карта реализации и RED](IMPLEMENTATION.md). До изменения кода снят [исходный экран](evidence/before-390.png), тест воспроизвёл отсутствие явного hide/show. Во время проверки исправлены legacy CSS offsets и специфичность CTA. Старый bulk-тест проверял видимость до загрузки папки; добавлено ожидание первой строки, после чего реальные batch copy/metadata/delete assertions сохранены и проходят.

## Реализация

Изменены три production-файла: `web/src/atlas/material-workspace.tsx` (видимость выбора/feedback), `web/src/library/folder-page.tsx` (зелёный CTA/пустое состояние), `web/src/atlas/workspace-adapter.css` (компактная панель/состояния кнопки). Общие Modal/FolderCard/appearance этапа 01 не изменены.

Выбор остаётся во FolderPage. Чекбоксы видны изначально в списке и таблице, первая галочка показывает bulk actions. Скрытие снимает временный выбор и сообщает, что материалы не менялись. Без активного выбора основная область открывает preview; с активным выбором сохраняет прежнее toggle-поведение. Переключение вида сохраняет выбранные ID; query/topic/sort/plan/offset по-прежнему очищают выбор.

«Все найденные (N)» охватывает текущую страницу сервера, максимум 30, с действующими фильтрами. Это не выбор всех страниц каталога. API, пагинация, состав batch-команд и права не изменены. Закладки материалов, не поддержанные production API, остаются явно disabled; они не заменены фиктивным обработчиком. Профиль прогресса без серверных планов остаётся disabled.

Тренировка вызывает прежний launch с folder ID, topic и выбранным планом; пустая папка не запускается. Насыщенный зелёный #40d879 и тёмный текст, hover/pressed состояния. Панель сохраняет поиск, темы, сортировку, профиль, виды и массовые операции; убраны лишние 40px и абсолютное позиционирование select-all.

Тесты: новый `web/tests/atlas-step02.spec.ts`; обновлены `atlas-fidelity-interactions.spec.ts`, `mock-presets.spec.ts`, `atlas-keyboard-flow.spec.ts` под начальную видимость и пустую тренировку. Новые массивы/фикстуры существуют только в тестах.

## VERIFY

**19 PASS, 0 FAIL/SKIP** на текущем Go-served build http://127.0.0.1:8089, Edge headless. [Результаты](evidence/browser-results.json). Отдельный видеопрогон 390px также PASS; видео сохранено рядом в evidence (390-*.webm).

- `npm run check` PASS: TypeScript, Prettier, OpenAPI (63 paths, 77 operations), production build. Финальный format check повторён после изменения тестов. [Лог](evidence/frontend-check.log). Отдельного ESLint нет; существующее предупреждение о большом chunk не является ошибкой.
- Обслуживаемые JS/CSS проверены по SHA256 против web/dist: [served-assets.json](evidence/served-assets.json).
- Реальные API-сценарии: редактирование материала с сохранением серверного прогресса; клавиатурный путь папка → материал → импорт → тренировка, включая disabled у пустой папки. Одноразовые QA-аккаунты и отдельная локальная QA-БД, без миграции пользовательской базы.
- Регрессии: Mock presets/ручной запуск/точные IDs, batch copy/metadata/delete, ошибка/повтор запуска, stage01 Modal focus и FLIP. У этих тестов есть явные mock fixtures; это не подтверждение нового backend.
- 320/360/390/430/1280px, список/таблица, выбор 1/30/7, hide/show, сортировка, меню, отсутствие horizontal overflow. Настоящие iOS/Android не проверялись.

Команда из web, E2E_BASE_URL=http://127.0.0.1:8089:

```text
npx playwright test tests/atlas-step02.spec.ts tests/atlas-step01.spec.ts tests/atlas-keyboard-flow.spec.ts tests/mock-presets.spec.ts tests/atlas-fidelity-interactions.spec.ts --grep "material selection and toolbar|keyboard-only|real folder workspace|Mock|mock|opening searchable|sections animate" --reporter=list
```

## ACCEPTANCE

| AC | Реализация → наблюдаемая проверка | Статус |
|---|---|---|
| 14 | FolderPage/adapter → вычисленный зелёный цвет, empty disabled в real API keyboard flow, реальная тренировка после создания материалов | PASS |
| 15 | MaterialWorkspace → 30 исходных чекбоксов, список/таблица на пяти ширинах | PASS |
| 16 | Общий selected → первый checkbox даёт 1 selected без preview; повторное управление/очистка, bulk API tests | PASS |
| 17 | Hide/show → checkbox отсутствует, bulk исчезает, после показа выбор пуст, status feedback; материалы сохранены | PASS |
| 18 | Текущие page.items → 30 selected, таблица сохраняет 30; поиск даёт 7 и очищает выбор; select-all ровно 7, сортировка очищает | PASS |
| 19 | Scoped toolbar CSS → пять ширин без overflow; [390](evidence/390-folder.png), [1280](evidence/1280-folder.png) | PASS |
| 20 | Прежние handlers → sort/menu/profile disabled/bookmark disabled; real preview/edit/save и bulk Copy/metadata/Delete, Mock точных IDs | PASS |

Дополнительные снимки: `WIDTH-selected-one.png`, `WIDTH-selected-thirty.png`, `WIDTH-filtered.png` в evidence, плюс видео 390-*.webm. Исходные контракты выбора страницы/сброса при фильтре сохранены. Нет известных незакрытых дефектов этапа 02; общая серверная синхронизация — отложенная задача пользователя.

Остановлено перед этапом 03. Для продолжения прочитать CURRENT_STATE, этот отчёт и только модуль 03; не повторять реализацию этапов 01–02.
