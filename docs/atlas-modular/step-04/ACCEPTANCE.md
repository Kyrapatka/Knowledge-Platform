# Приёмка этапа 4: Главная, «Недавние», статистика

> Для каждого AC после выполнения заполнить статус `PASS / FAIL / NOT RUN / BLOCKED` и путь к реальному свидетельству. Не ставить PASS по факту изменения кода.

- [x] **AC-38** — На главной рядом с `Вся библиотека` появился `Недавние`; это последнее посещение ТРЕНИРОВОК по папкам, а не последние открытия/создания. Секция и toggle не разрушают существующую библиотеку.
  - Статус: `PASS`. Доказательство: `evidence/real-history.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `home.tsx; preferences*; training.tsx`.
- [x] **AC-39** — Недавние корректно сортируются после нескольких занятий, сохраняют unique folders, поддерживают пустое состояние и навигацию к папке; удаленная папка не дает 404/пустой маршрут.
  - Статус: `PASS`. Доказательство: `evidence/390-home.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `home.tsx; preferences*`.
- [x] **AC-40** — На избранных карточках правильные персональные цвета и состояния; длинное имя переносится, dashboard/текущая сессия/Сегодня не сломаны.
  - Статус: `PASS`. Доказательство: `evidence/390-favorite-press-0.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `library-adapter.css; shared FolderCard`.
- [x] **AC-41** — `Дни / Недели / Месяцы / 90 дней` расположены ближе к верхней части блока и доступны на мобильном, переключение реально меняет периодические данные и navigation index.
  - Статус: `PASS`. Доказательство: `evidence/320-statistics.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx; statistics-adapter.css`.
- [x] **AC-42** — Постоянная шумная строка/предупреждение о часовом поясе убрана, при этом данные статистики/границы дней/часовой пояс продолжают вычисляться по реальной настройке/моку.
  - Статус: `PASS`. Доказательство: `evidence/390-statistics.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx`.
- [x] **AC-43** — На ПК у шкалы появляется ⓘ при hover/focus; **по нажатию** открывает текст о timezone/day boundaries, не автоматически на простом hover. Tooltip закрывается понятным способом.
  - Статус: `PASS`. Доказательство: `evidence/1280-timezone.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx; statistics-adapter.css`.
- [x] **AC-44** — На touch/mobile ⓘ доступен без hover и открывает текст; клавиатурный фокус доступен, нет перекрытия экранного края.
  - Статус: `PASS`. Доказательство: `evidence/touch-timezone.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx; statistics-adapter.css`.
- [x] **AC-45** — «Подробнее» располагается у нижней части карточки, **нет пустой гигантской зоны под ним**; при смене периода/слайда высота согласованна, содержимое не обрезано.
  - Статус: `PASS`. Доказательство: `evidence/390-geometry.json` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx; statistics-adapter.css`.
- [x] **AC-46** — `Предыдущий / Следующий`, счетчик и точки карусели расположены непосредственно под карточкой, работают, не появляются вне viewport. «Подробнее» открывает правильный detail.
  - Статус: `PASS`. Доказательство: `evidence/touch-carousel.png` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx`.
- [x] **AC-47** — В статистике корректные состояния нет данных/первый/последний период, locale/timezone, возврат на страницу; нет фиктивных данных без объяснения.
  - Статус: `PASS`. Доказательство: `evidence/browser-results.json` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `statistics-periods.tsx`.
- [x] **AC-48** — Изменения не сломали другие места, где используются общие FolderCard/Button/Dropdown/Dialog/Animation/Tooltip; представлены реальные тестовые доказательства и снимки экранов.
  - Статус: `PASS`. Доказательство: `evidence/regression.log` и `evidence/browser-results.json`; подробности `STEP_04_REPORT.md`. Файл/компонент: `shared consumers; atlas-step02.spec.ts`.
