# Итоговая приёмка AC-01…56

Все статусы перепроверены в этапе05. SYNC-01 DEFERRED по решению пользователя; PASS AC08/56 не означает облачную синхронизацию. [Точные связи с тестами](ACCEPTANCE_MATRIX.json), [индекс тестов](TEST_INDEX.md), [результаты](evidence/browser-results.json).

| AC | Владелец | Проверка / наблюдение | Статус |
|---|---|---|---|
| AC-01 | LibraryPage / gooey-layout | TC-003, TC-018. Общие карточки перемещаются, enter/exit видимы, порядок сохранён. | PASS |
| AC-02 | gooey-layout / scoped silhouettes | TC-003, TC-018, TC-093. Быстрые прерывания удаляют ghosts; текст не получает blur. | PASS |
| AC-03 | LibraryPage | TC-013, TC-074. Секции/виды/сортировка сохраняют правильные IDs и порядок. | PASS |
| AC-04 | library-adapter / use-library-scroll | TC-005, TC-006, TC-007, TC-008 …. Заголовок ниже header; переход из глубокой библиотеки открывает папку сверху. | PASS |
| AC-05 | FolderAppearance / folder-color-v6 / folder-style | TC-001, TC-016, TC-017. Пять различимых стилей, preview совпадает; normal/secondary contrast≥4.5. | PASS |
| AC-06 | FolderCard / folderVisualStyle | TC-014, TC-036, TC-039, TC-040 …. Розовый/синий hold/focus имеют собственный цвет; обычный lift и reduced-motion работают. | PASS |
| AC-07 | CustomizeDialog / provider / preferences | TC-012, TC-015. Save/reload сохраняют HEX, icon, variant и global preferences; Cancel откатывает драфт. | PASS |
| AC-08 | folder-style / preferences | TC-012, TC-016, TC-017. 390/1280 одного клиента сохраняют одинаковые tokens. SYNC-01 DEFERRED, облако не заявлено. | PASS |
| AC-09 | FolderCard / library-adapter | TC-004, TC-074. Служебный ряд отделён от иконки; checkbox/bookmark/menu не открывают папку. | PASS |
| AC-10 | FolderCard / library-adapter | TC-005, TC-006, TC-007, TC-008 …. Длинные имена переносятся; нет горизонтального overflow и пересечения controls. | PASS |
| AC-11 | FolderAppearance / Modal | TC-005, TC-006, TC-007, TC-008 …. Последняя иконка и standard icon доступны над footer; keyboard-sized viewport проверен. | PASS |
| AC-12 | Modal / shell / InputStep | TC-002, TC-014, TC-097. Открытие ставит focus на heading, ручной ввод работает; закрытие возвращает focus. | PASS |
| AC-13 | FolderCard / gooey-layout | TC-004, TC-014, TC-036. Move/scroll/cancel/release снимают press; клики и вертикальный scroll не конфликтуют. | PASS |
| AC-14 | FolderPage / workspace-adapter | TC-020, TC-021, TC-022, TC-023 …. CTA насыщенный #40d879; запускает текущую папку через прежний API. | PASS |
| AC-15 | MaterialWorkspace | TC-020, TC-021, TC-022, TC-023 …. Checkboxes видимы при первом открытии в обоих видах. | PASS |
| AC-16 | MaterialWorkspace / FolderPage | TC-020, TC-021, TC-022, TC-023 …. Первая галочка показывает count/bulk, не открывает preview; IDs соответствуют выбору. | PASS |
| AC-17 | MaterialWorkspace | TC-020, TC-021, TC-022, TC-023 …. Hide очищает временный выбор; Show возвращает пустые boxes, данные не меняет. | PASS |
| AC-18 | FolderPage / material-bulk-actions | TC-020, TC-021, TC-022, TC-023 …. 30 элементов страницы и7 после фильтра; batch copy/metadata/delete сохраняют выбранные IDs. | PASS |
| AC-19 | workspace-adapter | TC-020, TC-021, TC-022, TC-023 …. Панель компактна; все controls доступны320–1440 без overflow. | PASS |
| AC-20 | FolderPage / MaterialWorkspace | TC-020, TC-021, TC-022, TC-023 …. Search/sort/view/menu/edit работают. Неподдержанные bookmark/profile остаются явно disabled. | PASS |
| AC-21 | FocusExperience / focus-adapter | TC-028. Карточка390 больше исходных260px и занимает свободную высоту, оценивание в viewport. | PASS |
| AC-22 | FocusExperience / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Длинный ответ прокручивается внутри; край карточки не перекрыт ratings на коротких экранах. | PASS |
| AC-23 | Training / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Back слева, Finish справа, все3 сложности видимы, mute рядом с settings; Edit сохранён в menu. | PASS |
| AC-24 | FocusExperience / audio settings | TC-026, TC-027, TC-028, TC-029 …. Mute меняет label/state, настройки не оценивают и не открывают клавиатуру. Физическое прослушивание не заявлено. | PASS |
| AC-25 | FocusLearningCard / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Question/type слева, Listen справа, слово выше; action не перекрывает текст. | PASS |
| AC-26 | FocusLearningCard / TrainingAnswerSections | TC-025, TC-055, TC-057, TC-059 …. Flip сохраняет сетку/форматирование и scroll; formula/English/interview реальные поля читаемы. | PASS |
| AC-27 | MaterialDifficulty / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Один активный difficulty; Hard RGB255/98/110; PATCH сохраняет сторону и presentation. | PASS |
| AC-28 | focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Ratings равной высоты, насыщенный positive, нижняя граница доступна, safe spacing сохранён. | PASS |
| AC-29 | Training / server Undo | TC-077, TC-078, TC-079. Undo восстанавливает оценку/карточку; реальные counters1→0; empty Undo disabled. | PASS |
| AC-30 | FocusLearningCard | TC-025. Видимость заголовка сама не раскрывает секцию; дополнительный downward intent раскрывает. | PASS |
| AC-31 | TrainingAnswerSections | TC-025, TC-080. Существующие definition/example/sources раскрываются последовательно, пустые не создают кнопок. | PASS |
| AC-32 | FocusLearningCard / history memories | TC-025, TC-055, TC-057, TC-059 …. Manual close подавляет автооткрытие; история восстанавливает сторону/open/scroll без повторной оценки. | PASS |
| AC-33 | FocusExperience / training | TC-025, TC-055, TC-057, TC-059 …. Next после answer оценивает один раз; history не оценивает, vertical touch не flip/next. | PASS |
| AC-34 | FocusExperience / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Нет layout overflow/pageerror; desktop карусель и соседи сохранены, footer не закрывает card. | PASS |
| AC-35 | FocusSummary | TC-078, TC-079, TC-098, TC-099 …. Три KPI выровнены, реальные1/0/1 и отмена соответствуют серверным ответам. | PASS |
| AC-36 | FocusSummary / focus-adapter | TC-026, TC-027, TC-028, TC-029 …. Действия компактны, Undo отдельным рядом; узкие экраны корректно переходят к одной колонке. | PASS |
| AC-37 | FocusSummary / Training | TC-026, TC-027, TC-028, TC-029 …. Library/Results/New/Continue/Undo выполняют реальные действия; Continue не создаёт новую сессию. | PASS |
| AC-38 | AtlasHome / markTrained | TC-031, TC-038. Открытие не добавляет; успешное занятие добавляет в Недавние рядом с Library. | PASS |
| AC-39 | AtlasHome / preferences | TC-031, TC-034, TC-035. 0/1/5/10, fresh first, duplicate1, rename/delete/reload и переход в folder проверены. | PASS |
| AC-40 | AtlasHome / shared FolderCard | TC-036, TC-039, TC-040, TC-041 …. Own-color favorites/long title, реальный Today и создание folder работают, dashboard сохранён. | PASS |
| AC-41 | StatisticsPeriods | TC-039, TC-040, TC-041, TC-042 …. Day4 vs week/month/90days12 в fixture, индексы14/8/6/3; все варианты доступны320. | PASS |
| AC-42 | StatisticsPeriods / response timezone | TC-033, TC-083. Шумной строки нет; server dates/прежний Moscow API сохранены, NewYork/Moscow границы проверены. | PASS |
| AC-43 | StatisticsPeriods / native popover | TC-032, TC-039, TC-040, TC-041 …. Hover/focus показывают icon, не popover; click/Enter открывает, Escape/outside закрывает. | PASS |
| AC-44 | StatisticsPeriods / statistics-adapter | TC-039, TC-040, TC-041, TC-042 …. Icon видим без hover; tap открывает, bounds внутри320×568, Close работает. | PASS |
| AC-45 | StatisticsPeriods / ResizeObserver | TC-039, TC-040, TC-041, TC-042 …. Footer gap19px при390, на остальных<40; active height по содержимому, details доступны. | PASS |
| AC-46 | StatisticsPeriods | TC-039, TC-040, TC-041, TC-042 …. Prev/next/dots/keys/native swipe меняют индекс; bounds disabled, details реальные. | PASS |
| AC-47 | StatisticsPeriods | TC-033, TC-039, TC-040, TC-041 …. Нулевые периоды, current incomplete, locale/invalid timezone и Back/Reload→currentDays корректны. | PASS |
| AC-48 | Shared consumers | TC-069, TC-074, TC-080, TC-097. Соседние Dialog/selection/search/editor/interview/Focus реальные сценарии повторены без регрессий. | PASS |
| AC-49 | Shell / screen adapters | TC-005, TC-006, TC-007, TC-008 …. 77 snapshots на7 размерах, overflow0; header/footer и нижние actions проверены. | PASS |
| AC-50 | Modal / controls / scoped MaterialDetails | TC-001, TC-097, TC-098, TC-099 …. Все измеренные buttons≥24px, text actions40px; labels есть, keyboard/focus/contrast проверены. | PASS |
| AC-51 | Motion primitives / consumers | TC-003, TC-018, TC-036, TC-093. Прерывания не оставляют ghosts; reduced-motion отключает движение, сохраняет действия. | PASS |
| AC-52 | Preferences / history / selections | TC-012, TC-020, TC-021, TC-022 …. Local appearance/routes/reload/width сохраняются; selection в допустимом контексте и history стабильны. | PASS |
| AC-53 | Routes / server integration | TC-098, TC-099, TC-100, TC-101 …. Home→Library→Folder→preview/details→Focus→Summary→Statistics→Back→Home пройден на7 размерах. | PASS |
| AC-54 | Scoped CSS / existing components | TC-069, TC-071, TC-112. Один source CSS diff этапа, прежние зависимости/API/auth/DB и shared contracts сохранены, tsc PASS. | PASS |
| AC-55 | Build / Playwright / served assets | TC-098, TC-099, TC-100, TC-101 …. npm check PASS,115 уникальных browser PASS,84 unit PASS, served JS/CSS SHA256 совпадают с dist. | PASS |
| AC-56 | Production API vs local preferences | TC-012, TC-031. Серверные учебные данные реальные; appearance/recent local, fixtures только тестовые; SYNC-01 отложен. | PASS |
