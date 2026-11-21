Here is the result of "fetch" for the Page with URL https://app.notion.com/p/41856bf1d0388166aad0e6407e4ba02a as of 2026-11-14T17:33:21.537Z:
<page url="https://app.notion.com/p/41856bf1d0388166aad0e6407e4ba02a">
<ancestor-path></ancestor-path>
<properties>
{"title":"Часть 16 — E2E, CI, полная матрица DIFF → MIG → AC, quality gates"}
</properties>
<iconMetadata>null</iconMetadata>
<content>
## 9. End-to-end контрольные пользовательские пути (на реальном backend)

<b>Тестовые наборы:</b> disposable QA PostgreSQL с synthetic fixtures (empty account, 200+ folders/materials, foreign owner, stale versions, plans in all modes, invalid import, statistics periods). Сравнить состояние до/после через server GET/DB, снять network/console/animation. Browser fixtures разрешены для внешнего вида, но <b>не закрывают</b> реальные CRUD/training/interview AC.

| ID | Positive journey | Обязательный negative/edge | MIG |
| --- | --- | --- | --- |
| E2E-01 | Login → library → folder → logout | Expiry/refresh, 401, user switch | 0006…0011 |
| E2E-02 | Deep link → reload → browser back/forward | Deleted folder, invalid route, 320px | 0012,0013,0016 |
| E2E-03 | Library: create/edit/delete personal folders | 403/404/409, double submit, large page | 0017…0020,0023 |
| E2E-04 | Sections/favorites/view modes | Selection + focus during FLIP, user scope | 0021…0025,0069 |
| E2E-05 | Folder preview/list/material workspace | Null/missing material, filter count, stale response | 0027,0028,0055 |
| E2E-06 | Word/question/formula editor round-trip | Required fields, versions, Markdown/XSS, profile metadata | 0029…0031,0034 |
| E2E-07 | Supported bulk actions | 101 IDs, foreign owner, partial failure, unsupported move disabled | 0032,0033 |
| E2E-08 | Folder JSON validate → commit → reload | Bad envelope/duplicate/timeout/unknown outcome | 0035,0036 |
| E2E-09 | Quick Import source → review → commit | Bad span, duplicate, Start Over vs in-flight commit | 0037…0041 |
| E2E-10 | Plan setup → Focus answer → next → reload | \<= threshold, stale version, duplicate command | 0042…0050 |
| E2E-11 | Focus flip/shuffle/difficulty/Undo | Next never grade, latest-event undo, early rehab | 0049…0053,0072 |
| E2E-12 | Interview setup → graph answer → restore | Invalid branch/preset, deep level, expired session | 0055…0061 |
| E2E-13 | Statistics real views and Home | Empty periods/timezone/undone event/mock data absent | 0014,0062…0065 |
| E2E-14 | Appearance all controls + reset | Multi-user prefs, corrupt storage, theme reload | 0066…0068 |
| E2E-15 | Dropdown/full Settings/mobile keyboard | Focus/ARIA, 320–1440, reduced motion, low-end FPS | 0070…0074 |
| E2E-16 | Go-served assets/CI/rollback | Old bundle caching, browser mismatch, DB data intact | 0078…0084 |

<b>Результат каждой строки</b> — конкретные test logs и screenshot/video evidence плюс tracked acceptance IDs; «кнопка кликается» недостаточно.

## 10. CI, окружение и release/rollback

1. Используй уже созданный <code>scripts/atlas-test-env</code> для isolated random QA DB (проинициализировать только её, ни разу не мигрировать рабочую БД). Не печатать secrets.
2. Reproduce legacy Go/OpenAPI/CRAM FAIL, различи code defect, spec drift и устаревший test oracle. При исправлении только теста докажи server semantics и permission constraints. Если серверный bug действительно выявлен — отдельный P0 bug task; изменение domain/algorithm только с одобрением.
3. Проверить: discovered <code>go test ./...</code>, <code>go test -race ./...</code>, <code>go vet ./...</code>; existing Node <code>check</code>, <code>test:quick-import</code>, browser Playwright; только через фактически доступный toolchain. Если нет DB/toolchain: <code>BLOCKED</code>, не <code>PASS</code>.
4. Запустить Go served UI (не только Vite), проверить fingerprint JS/CSS/fonts и CSP/route fallback. По исполненным browser E2E различать real API и fixture; 41 fixture из прошлого checkpoint не заменяют полноту.
5. Visual parity донору в 320,375,420,768,1024,1440 px для normal/empty/loading/error/pending/expanded/modal/open dropdown/reduced motion; сверять анимацию во времени, а не только один screenshot.
6. Проверить keyboard-only, focus return/inert, touch hit targets, mobile keyboard, screen reader semantics, low-end motion fallback, reload/slow/timeout/races.
7. Rollout через frontend-only revert/feature flags если реально поддержаны; прежние production routes и DB остаются. Пробный rollback обязателен перед COMPLETE, но не запускает destructive schema downgrade.
8. CI/CD gates и observability в production сохраняются. Отсутствующий server function = <code>PENDING</code>, не скрытый mock, не спонтанная DB migration.

## 11. Полная матрица DIFF → MIG → AC

<b>55/55 идентификаторов из актуального Stage2 учтены.</b> Строки <code>PENDING_DECISION</code> не равны <code>APPROVED</code>. <code>DIFF-0049</code> — <code>NO_ACTION</code> для серверной операционной логики, но regression MIG всё равно проверяют сохранность.

| DIFF | Тип | P | Текущее визуальное состояние | MIG → AC | DEC |
| --- | --- | --- | --- | --- | --- |
| DIFF-0001 | ACTION | P0 | PARTIALLY\_PORTED | MIG-0006, MIG-0007, MIG-0008, MIG-0009, MIG-0010 → AC-0006, AC-0007, AC-0008, AC-0009, AC-0010 | — |
| DIFF-0002 | PENDING\_DECISION | P1 | PARTIALLY\_PORTED | MIG-0012, MIG-0013 → AC-0012, AC-0013 | DEC-0001 |
| DIFF-0003 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0014, MIG-0064 → AC-0014, AC-0064 | DEC-0001 |
| DIFF-0004 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0015 → AC-0015 | DEC-0002 |
| DIFF-0005 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0017, MIG-0018, MIG-0019, MIG-0027 → AC-0017, AC-0018, AC-0019, AC-0027 | — |
| DIFF-0006 | PENDING\_DECISION | P1 | PARTIALLY\_PORTED | MIG-0021, MIG-0022, MIG-0025, MIG-0068 → AC-0021, AC-0022, AC-0025, AC-0068 | DEC-0003 |
| DIFF-0007 | PENDING\_DECISION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0008, MIG-0026, MIG-0078 → AC-0008, AC-0026, AC-0078 | DEC-0004 |
| DIFF-0008 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0026 → AC-0026 | DEC-0005 |
| DIFF-0009 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0033 → AC-0033 | DEC-0005 |
| DIFF-0010 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0032, MIG-0033 → AC-0032, AC-0033 | — |
| DIFF-0011 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0027, MIG-0028, MIG-0029, MIG-0030 → AC-0027, AC-0028, AC-0029, AC-0030 | — |
| DIFF-0012 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0020 → AC-0020 | — |
| DIFF-0013 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0034, MIG-0055, MIG-0061 → AC-0034, AC-0055, AC-0061 | — |
| DIFF-0014 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0031, MIG-0047 → AC-0031, AC-0047 | — |
| DIFF-0015 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0030, MIG-0074 → AC-0030, AC-0074 | — |
| DIFF-0016 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0037, MIG-0039 → AC-0037, AC-0039 | — |
| DIFF-0017 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0038, MIG-0041 → AC-0038, AC-0041 | — |
| DIFF-0018 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0010, MIG-0039, MIG-0040 → AC-0010, AC-0039, AC-0040 | — |
| DIFF-0019 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0038, MIG-0040 → AC-0038, AC-0040 | — |
| DIFF-0020 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0035, MIG-0036 → AC-0035, AC-0036 | DEC-0006 |
| DIFF-0021 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0075 → AC-0075 | DEC-0006 |
| DIFF-0022 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0042, MIG-0043 → AC-0042, AC-0043 | DEC-0007 |
| DIFF-0023 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0042, MIG-0048 → AC-0042, AC-0048 | — |
| DIFF-0024 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0045, MIG-0053 → AC-0045, AC-0053 | — |
| DIFF-0025 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0046, MIG-0056 → AC-0046, AC-0056 | — |
| DIFF-0026 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0047 → AC-0047 | — |
| DIFF-0027 | PENDING\_DECISION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0049, MIG-0050, MIG-0072 → AC-0049, AC-0050, AC-0072 | DEC-0008 |
| DIFF-0028 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0051, MIG-0057 → AC-0051, AC-0057 | — |
| DIFF-0029 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0042, MIG-0050 → AC-0042, AC-0050 | DEC-0007 |
| DIFF-0030 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0052, MIG-0060 → AC-0052, AC-0060 | DEC-0009 |
| DIFF-0031 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0010, MIG-0049, MIG-0077 → AC-0010, AC-0049, AC-0077 | — |
| DIFF-0032 | ACTION | P0 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0055, MIG-0056, MIG-0057 → AC-0055, AC-0056, AC-0057 | — |
| DIFF-0033 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0058, MIG-0059 → AC-0058, AC-0059 | — |
| DIFF-0034 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0034, MIG-0061 → AC-0034, AC-0061 | — |
| DIFF-0035 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0062, MIG-0063 → AC-0062, AC-0063 | DEC-0010 |
| DIFF-0036 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0062, MIG-0064 → AC-0062, AC-0064 | DEC-0010 |
| DIFF-0037 | ACTION | P2 | PARTIALLY\_PORTED | MIG-0066, MIG-0067 → AC-0066, AC-0067 | — |
| DIFF-0038 | ACTION | P2 | PARTIALLY\_PORTED | MIG-0025, MIG-0067, MIG-0068 → AC-0025, AC-0067, AC-0068 | — |
| DIFF-0039 | ACTION | P2 | PARTIALLY\_PORTED | MIG-0024, MIG-0069, MIG-0070 → AC-0024, AC-0069, AC-0070 | — |
| DIFF-0040 | ACTION | P2 | PARTIALLY\_PORTED | MIG-0071, MIG-0074 → AC-0071, AC-0074 | — |
| DIFF-0041 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0016, MIG-0073, MIG-0074 → AC-0016, AC-0073, AC-0074 | — |
| DIFF-0042 | ACTION | P2 | PARTIALLY\_PORTED | MIG-0073, MIG-0074 → AC-0073, AC-0074 | — |
| DIFF-0043 | ACTION | P2 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0054 → AC-0054 | — |
| DIFF-0044 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0068, MIG-0076 → AC-0068, AC-0076 | — |
| DIFF-0045 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0009, MIG-0011, MIG-0076, MIG-0077 → AC-0009, AC-0011, AC-0076, AC-0077 | — |
| DIFF-0046 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0011, MIG-0023, MIG-0024 → AC-0011, AC-0023, AC-0024 | — |
| DIFF-0047 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0001, MIG-0002, MIG-0004, MIG-0080, MIG-0084 → AC-0001, AC-0002, AC-0004, AC-0080, AC-0084 | — |
| DIFF-0048 | ACTION | P1 | PARTIALLY\_PORTED | MIG-0002, MIG-0003, MIG-0005, MIG-0081, MIG-0082, MIG-0083, MIG-0084 → AC-0002, AC-0003, AC-0005, AC-0081, AC-0082, AC-0083, AC-0084 | — |
| DIFF-0049 | NO\_ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0003, MIG-0065, MIG-0078, MIG-0079, MIG-0084 → AC-0003, AC-0065, AC-0078, AC-0079, AC-0084 | — |
| DIFF-0050 | ACTION | P2 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0051, MIG-0072, MIG-0074 → AC-0051, AC-0072, AC-0074 | — |
| DIFF-0051 | PENDING\_DECISION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0035, MIG-0036 → AC-0035, AC-0036 | DEC-0011 |
| DIFF-0052 | PENDING\_DECISION | P2 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0025, MIG-0068 → AC-0025, AC-0068 | DEC-0003 |
| DIFF-0053 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0042, MIG-0043, MIG-0044, MIG-0053 → AC-0042, AC-0043, AC-0044, AC-0053 | — |
| DIFF-0054 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0044, MIG-0050 → AC-0044, AC-0050 | — |
| DIFF-0055 | ACTION | P1 | NOT\_PORTED\_OR\_NO\_NEW\_UI | MIG-0028, MIG-0062, MIG-0063, MIG-0064 → AC-0028, AC-0062, AC-0063, AC-0064 | — |

## 12. Quality gates, результаты проверки, ready-to-Codex

<b>Политика завершения:</b> исполнитель следующего Codex должен унаследовать 6 PASS только после regression, закрыть 13 PARTIAL, 60 NOT\_RUN и разрешённые части 5 BLOCKED. Полный Atlas layout обязан охватывать Home, Library/preview, Folder/Material Editor, Workshop/schema, Quick Import, Focus, Mock/Deep, Statistics, Settings, themes, motion и все production-only функции. <b>Не принимать ещё один checkpoint только с foundation.</b> При нехватке контекста продолжать с точно сохранённого ID/branch/evidence, а не объявлять задачу выполненной.

<b>Плановые структурные проверки:</b>

- [x] Source ZIP hashes сверены: <code>71edca12e1e3</code> / <code>58a95b52c0e8</code>.
- [x] У всех 55 DIFF есть миграционные связи или <code>NO_ACTION</code> c rationale; stage2 11 DEC остались PENDING.
- [x] Все original 84 MIG и corresponding AC сохранены (ID/смысл), 8 изначально отсутствующих связей помечены как proposed crosscut.
- [x] Legacy dependency graph из 84 задач проверен на циклы.
- [x] Все source <code>path:line</code> в Stage2 diff проверены на наличие файла и диапазон строк в обоих ZIP.
- [ ] Human deep parity — полный per-control и per-backend handler review; Stage1 имел 558/266 NOT\_REVIEWED.
- [ ] Новый runtime/Go/DB/Node/browser suite и visual/WCAG/FPS — НЕ запускались на этапе 3.
- [ ] Реальные решения пользователя по 11 PENDING DEC и полный end-user acceptance.

<b>Structural gate на этом плане:</b> результат расположен в <code>04_STAGE3_VALIDATION.log</code>; даже PASS валидатора — только consistency ID, не source-to-behavior. Поэтому итог <b>PARTIAL</b>, пока остаются непроверенные runtime/behaviors и продуктовые DEC.

<b>Передача на следующий этап (отдельная просьба пользователя):</b> составить один 14-раздельный <code>05_CODEX_MASTER_PROMPT.md</code> для полного завершения уже начатого переноса, со <b>всеми 84 задачами/AC и 55 DIFF</b>, чётким запретом повторять foundation и строгим требованием не останавливаться на partial. Предоставить промпт <b>текстом в сообщении</b>, не полагаться только на ссылки или скачивание.

<b>Миграция source в этом этапе:</b> 0. <b>Runtime проверки:</b> NOT\_RUN. <b>Состояние:</b> PARTIAL.
</content>
</page>
