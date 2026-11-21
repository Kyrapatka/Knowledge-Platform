# Atlas — проверка визуальных различий

2026-11-16. Визуальная проверка согласованной области завершена; границы и исключения приняты пользователем2026-11-16. Общий regression проверяется отдельно. Снимки не заменяют проверку API; разные данные не исправлялись подменой DOM или пикселей.

Сравнения: `../visual-evidence/comparison-final-4/index.json` — 24 пары исходных PNG на375/1440 с SHA256 каждого входа. Скриншоты размещены рядом без масштабирования, с подписями и пустым полем при разной высоте. Все шесть обязательных ширин остаются в исходных каталогах. Каждый каталог относится к своей реально проверенной сборке; старые изображения не объявлены автоматически снимками последнего bundle.

| Экран | Проверенное соответствие | Сохраняемое различие и его причина |
|---|---|---|
| Shell | Геометрия sidebar/topbar, шрифт, nav, tablet/mobile breakpoints | Реальный аккаунт, локальные серверные данные; поиск честно назван поиском по папкам. DEC-0001/0002/0004 утверждены для существующего API. |
| Library | Header/tabs/search, четыре вида, source folder surfaces, section chips, Select, selection | Дополнительное меню для исходных функций; порядок и счётчики из API; Public без ACL не включён. На375 ширина/положение сетки и структура совпадают. |
| Home | Hero/actions/две chart tabs, карточки/панели, источник400ms crossfade | Имя аккаунта и настоящие aggregates; доступность продолжения определяется настоящей сессией. Вместо выдуманной истории материалов показаны недавние папки устройства. |
| Folder | Header/list/table/preview/menu, мобильная последовательность controls | Сортировка, pagination и реальные планы сохранены. Нет плана — disabled control, прогресс не придуман. Различная сложность карточек — реальные fixture values. |
| Material editor | Drawer550px, header, source tabs, основные поля, footer, mobile fullscreen | Required/labels определяет исходная schema; исходные metadata/profile/formula fields сохранены. Полей examples/exercises у question без соответствующего server schema не выдумано. |
| Advanced details | Fidelity drawer и source controls, доступность всех исходных операций | У донора нет прямого аналога всего production progress/schema/exercise read view. Он сохранён отдельно от короткого preview; Edit target44px. Дополнительные снимки — secondary-dialogs-green-2. |
| Quick Import | Source wizard/header/input/review/cards/footer, source segmented controls | Production source-span ссылки, required validation, реальные parser/receipt/commit. Дополнительная диагностика увеличивает высоту строк; сохранена доступность исходного текста и нижних действий. |
| Focus A | Card/setup/flip/carousel/history, source typography/color/motion | История не имитирует будущие server cards. DEC-0008: revealed Next пишет один correct. DEC-0009: Finish показывает реальные итоги, Resume/Undo сохранены. |
| Focus summary | На1440 совпали bounds главной панели и расположение icon/title/counters | «Итоги» не утверждают серверное завершение. Третий счётчик — реальные reviewed materials; дополнительные Resume/Undo нужны исходному плану. На телефоне действия переносятся по строкам. |
| Interview | Setup/presets/config/run/rating/answer/summary, source geometry | Bank/profiles/graph из API; реальная текущая карточка вместо донорской конечной очереди. Source overflow320px rating исправлен локально. |
| Statistics | History/carousel/period/tabs/cards/chart layout | Нет API событий создания и ошибок по теме: вместо фиктивных значений показываются реальные reviews/promotions/aggregate history. Moscow timezone указан явно; DEC-0010 утверждён для доступных серверных показателей. |
| Settings | Полная Appearance, source nav/theme previews/palettes/fonts/density/sliders | Дополнительные стандарты существующих папок сохраняют исходные настройки; preview использует реальный материал и не оценивает ответ. |
| Secondary layers | Все активные Modal callers явно используют fidelity; source кнопки/Select/footer | Поля копирования/массового редактирования/планов/секций/банка/словаря сохранены. Обычный длинный modal на телефоне прокручивается как у донора; проверена достижимость нижних действий. |

Изображения Library, Home, Folder375, Material editor1440, Import review375, Interview375, Statistics1440, Settings375 и Focus summary1440 просмотрены после сборки сравнений. Дополнительные обычные/пограничные состояния и анимации перечислены в `AC_REVIEW.md` и `../EXECUTION_STATE.md`.

Движение проверено отдельно во времени: shared-motion-final-4, home-motion-final-1, focus-questions-motion-1, motion-performance-final-2. Для source modal close есть двойное затухание; основной продукт использует один guarded180ms exit. Полная идентичность всей траектории не заявлена. Текст и иконки не включаются в gooey blur.

Последний inline-label дефект дополнительных Select подтверждён строгим importer-controls-red-2 и исправлен scoped CSS. importer-controls-green-3 PASS:10 measurements/source+production frames и дополнительные menus на375/1440, gap>=5px/full field width, реальные изменения difficulty/duplicate/target. Финальные375px menu/labels вручную просмотрены. Все11 DEC разрешены,6 исключений приняты. Общий final-regression-9 завершён на final-build-2:174 PASS/2 opt-in SKIP/0 FAIL. Согласованная область COMPLETE; отсутствующие API не объявлены реализованными.
