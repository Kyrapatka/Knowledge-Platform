# Atlas migration

Статус: COMPLETE в согласованных границах.78 исходных AC PASS/6 явно принятых ограничений;15 UI AC PASS для проверенной области. Итоговый Playwright:174 PASS/2 opt-in SKIP/0 FAIL из176. Полный отчёт — fidelity/FINAL_REPORT.md.

Актуальное состояние и следующая операция — `EXECUTION_STATE.md`. Исполняемая спецификация — `fidelity/MASTER_PROMPT.md`. Визуальный эталон — действующий UI-only donor; бизнес-логика, API и данные — исходная Knowledge Platform.

- Текущая проверка исходных84 AC: `fidelity/AC_REVIEW.md`, машиночитаемые текущие статусы — `00_TRACEABILITY.json`. Старые checkpoint-утверждения сохранены отдельно внутри JSON и не считаются новой проверкой.
- Дополнительные15 UI AC: `fidelity/AC_STATUS.md`.
- Все11 DEC явно разрешены: `fidelity/USER_DECISIONS.md`. Границы и6 исключений утверждены пользователем: `fidelity/ACCEPTANCE_LIMITS.md`; отсутствующие API не объявлены реализованными.
-16 частей исходного плана доступны в `notion/`. Ранее написанное об отсутствии Notion было верно для первоначального checkpoint, сейчас устарело.
-1302 файла донора проверены против сохранённых per-file archive hashes: `fidelity/SOURCE_INTEGRITY.json`. Это не повторный SHA исходных канонических ZIP; отсутствующие архивы не объявлены заново проверенными.
- Фактические снимки, геометрия, видео и кадры движения: `visual-evidence/`. Сопоставления с хешами исходных PNG — `visual-evidence/comparison-final-4/index.json`. Фиксированные dialog снимаются в настоящем viewport, длинные страницы отдельно full-page; ошибочные прежние full-page dialog shots сохранены только как история.

QA выполняется на локальном Go8089 и отдельном PostgreSQL atlas_qa; donor4174 и пользовательский preview4175 сохранены. Секреты и тестовые credentials остаются только в игнорируемом `tmp/`, не должны попадать в артефакты/ZIP.

Единственная production Go-правка — явно утверждённое исправление `return p` в validator.go. Дополнительная календарная проверка выполнялась через Go overlay из текстового QA-артефакта, без изменения production Go. API/SQL/auth/domain algorithms не переписаны. Commit/push/deploy не выполнялись.
