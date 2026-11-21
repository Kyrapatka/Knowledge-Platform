# Исходные55 DIFF — актуальная связь с приёмкой

P — production-семантика; U — визуальный донор; D — решение пользователя. Статусы выведены из текущего AC_REVIEW.md, а не старого checkpoint. ACCEPTED_LIMITATION означает явно принятое исключение, а не реализованную отсутствующую функцию. Все решения и ограничения: USER_DECISIONS.md и ACCEPTANCE_LIMITS.md.

Исторические sourceVerified/mappingStatus сохранены. Визуальное сравнение экранов: VISUAL_DIFF_REVIEW.md. Каждый AC содержит фактическое доказательство и границу.

| DIFF | Исходный предмет | Текущие AC | Результат AC | Открытые решения |
|---|---|---|---|---|
| DIFF-0001 | Auth: P, визуальная форма U | AC-0006, AC-0007, AC-0008, AC-0009, AC-0010 | PASS_CHECKED_SCOPE | — |
| DIFF-0002 | URL/deep links: P, навигация U | AC-0012, AC-0013 | PASS_CHECKED_SCOPE | — |
| DIFF-0003 | Home/Continue: P данные, U экран, D маршрут | AC-0014, AC-0064 | PASS_CHECKED_SCOPE | — |
| DIFF-0004 | Global Search: D серверный контракт | AC-0015 | ACCEPTED_LIMITATION | — |
| DIFF-0005 | Folder DTO: P, карточки U | AC-0017, AC-0018, AC-0019, AC-0027 | PASS_CHECKED_SCOPE | — |
| DIFF-0006 | Sections/favorites: P/local scope + U, D sync | AC-0021, AC-0022, AC-0025, AC-0068 | PASS_CHECKED_SCOPE | — |
| DIFF-0007 | Public/ownership: P, D public catalog | AC-0008, AC-0026, AC-0078 | ACCEPTED_LIMITATION | — |
| DIFF-0008 | Duplicate folder: D, только реальный API | AC-0026 | ACCEPTED_LIMITATION | — |
| DIFF-0009 | Material Move: D, без fake copy+delete | AC-0033 | ACCEPTED_LIMITATION | — |
| DIFF-0010 | Bulk: P limits/receipts, U toolbar | AC-0032, AC-0033 | ACCEPTED_LIMITATION | — |
| DIFF-0011 | Material values/metadata: P, U editor | AC-0027, AC-0028, AC-0029, AC-0030 | PASS_CHECKED_SCOPE | — |
| DIFF-0012 | Workshop/schema: P, U presentation | AC-0020 | PASS_CHECKED_SCOPE | — |
| DIFF-0013 | Profiles/concepts/bank: P | AC-0034, AC-0055, AC-0061 | PASS_CHECKED_SCOPE | — |
| DIFF-0014 | Formula exercise model: P, U form | AC-0031, AC-0047 | PASS_CHECKED_SCOPE | — |
| DIFF-0015 | Markdown/math/code: P safe semantics, U styling | AC-0030, AC-0074 | ACCEPTED_LIMITATION | — |
| DIFF-0016 | Quick Import parser: P, U diagnostics | AC-0037, AC-0039 | PASS_CHECKED_SCOPE | — |
| DIFF-0017 | Import draft/Undo: P semantics, U flow | AC-0038, AC-0041 | PASS_CHECKED_SCOPE | — |
| DIFF-0018 | Validate/commit/receipt: P | AC-0010, AC-0039, AC-0040 | PASS_CHECKED_SCOPE | — |
| DIFF-0019 | Start Over: reset draft, not server command | AC-0038, AC-0040 | PASS_CHECKED_SCOPE | — |
| DIFF-0020 | Folder import format: P, D extensions | AC-0035, AC-0036 | PASS_CHECKED_SCOPE | — |
| DIFF-0021 | Export/restore: P only where supported, D scope | AC-0075 | ACCEPTED_LIMITATION | — |
| DIFF-0022 | Per-source training plans: P, U settings | AC-0042, AC-0043 | PASS_CHECKED_SCOPE | — |
| DIFF-0023 | Pool/refill: P, not donor queue | AC-0042, AC-0048 | PASS_CHECKED_SCOPE | — |
| DIFF-0024 | English Basic/Adaptive: P | AC-0045, AC-0053 | PASS_CHECKED_SCOPE | — |
| DIFF-0025 | Interview LongTerm/CRAM: P | AC-0046, AC-0056 | PASS_CHECKED_SCOPE | — |
| DIFF-0026 | Formula Adaptive: P | AC-0047 | PASS_CHECKED_SCOPE | — |
| DIFF-0027 | Carousel auto-grade: D, no implicit answer | AC-0049, AC-0050, AC-0072 | PASS_CHECKED_SCOPE | — |
| DIFF-0028 | Undo: P latest event, U control | AC-0051, AC-0057 | PASS_CHECKED_SCOPE | — |
| DIFF-0029 | Focus difficulty: D meaning, never silent mutation | AC-0042, AC-0050 | PASS_CHECKED_SCOPE | — |
| DIFF-0030 | Pause/Finish/Resume: P, D precise UX semantics | AC-0052, AC-0060 | PASS_CHECKED_SCOPE | — |
| DIFF-0031 | Answer concurrency: P, animate after confirmation | AC-0010, AC-0049, AC-0077 | PASS_CHECKED_SCOPE | — |
| DIFF-0032 | Mock/Deep graph: P, U presentation | AC-0055, AC-0056, AC-0057 | PASS_CHECKED_SCOPE | — |
| DIFF-0033 | Mock presets/snapshot: P | AC-0058, AC-0059 | PASS_CHECKED_SCOPE | — |
| DIFF-0034 | Copy Question/seed identity: P | AC-0034, AC-0061 | PASS_CHECKED_SCOPE | — |
| DIFF-0035 | Statistics events: P, U charts | AC-0062, AC-0063 | PASS_CHECKED_SCOPE | — |
| DIFF-0036 | Period/timezone/Home timer: P, D policy | AC-0062, AC-0064 | PASS_CHECKED_SCOPE | — |
| DIFF-0037 | Themes/fonts/saturation: U | AC-0066, AC-0067 | PASS_CHECKED_SCOPE | — |
| DIFF-0038 | Folder appearance: U, P preference isolation | AC-0025, AC-0067, AC-0068 | PASS_CHECKED_SCOPE | — |
| DIFF-0039 | Grid/list/FLIP/gooey: U | AC-0024, AC-0069, AC-0070 | PASS_CHECKED_SCOPE | — |
| DIFF-0040 | Select/Combobox: U visual, P form contract | AC-0071, AC-0074 | ACCEPTED_LIMITATION | — |
| DIFF-0041 | Dialog/drawer: U visual, P safe submit | AC-0016, AC-0073, AC-0074 | ACCEPTED_LIMITATION | — |
| DIFF-0042 | Responsive/touch: U + a11y | AC-0073, AC-0074 | ACCEPTED_LIMITATION | — |
| DIFF-0043 | Audio/volume: P capability, U animation | AC-0054 | PASS_CHECKED_SCOPE | — |
| DIFF-0044 | Settings/demo reset: P actual actions, U page | AC-0068, AC-0076 | PASS_CHECKED_SCOPE | — |
| DIFF-0045 | Loading/empty/error: P states, U visuals | AC-0009, AC-0011, AC-0076, AC-0077 | PASS_CHECKED_SCOPE | — |
| DIFF-0046 | Search/sort/pagination/select all: P dataset | AC-0011, AC-0023, AC-0024 | PASS_CHECKED_SCOPE | — |
| DIFF-0047 | Build/assets/served bundle: P runtime | AC-0001, AC-0002, AC-0004, AC-0080, AC-0084 | ACCEPTED_LIMITATION | — |
| DIFF-0048 | Mock tests vs real tests: P integration | AC-0002, AC-0003, AC-0005, AC-0081, AC-0082, AC-0083, AC-0084 | PASS_CHECKED_SCOPE | — |
| DIFF-0049 | Health/observability: P unchanged | AC-0003, AC-0065, AC-0078, AC-0079, AC-0084 | PASS_CHECKED_SCOPE | — |
| DIFF-0050 | Hotkeys/gestures: U feel, P command semantics | AC-0051, AC-0072, AC-0074 | ACCEPTED_LIMITATION | — |
| DIFF-0051 | Folder import retry/receipt: P, D protocol | AC-0035, AC-0036 | PASS_CHECKED_SCOPE | — |
| DIFF-0052 | Favorite materials: D preference scope | AC-0025, AC-0068 | PASS_CHECKED_SCOPE | — |
| DIFF-0053 | Plan keep/reset/set/change algorithm: P | AC-0042, AC-0043, AC-0044, AC-0053 | PASS_CHECKED_SCOPE | — |
| DIFF-0054 | Word direction/presentation snapshot: P | AC-0044, AC-0050 | PASS_CHECKED_SCOPE | — |
| DIFF-0055 | Synthetic progress: never use mock values | AC-0028, AC-0062, AC-0063, AC-0064 | PASS_CHECKED_SCOPE | — |
