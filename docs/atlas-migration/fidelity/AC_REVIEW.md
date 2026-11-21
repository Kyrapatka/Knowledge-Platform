# Проверка исходных 84 AC

Дата: 2026-11-16. Это текущая проверка требований из кешированных `notion/part-02.md`…`part-15.md`. Старые PASS из первоначального checkpoint не являются результатом этой проверки. Приёмка согласованной области завершена:78 PASS и6 явно принятых ограничений, без FAIL/PARTIAL/BLOCKED в текущей матрице.

Обозначения доказательств:

- **B** — `tmp/fidelity-final-regression-9.log`:174 PASS,2 opt-in SKIP,0 FAIL,176 всего,14.0m на final-build-2 (index-Bu4QAcAp.js/index-CLpC9MGd.css). Go8089/изолированный PostgreSQL, rollback8087. Набор смешивает actual API/browser, fixtures и небольшие unit cases; он не равен174 backend integrations.
- **G** — `tmp/fidelity-go-integration-final-1.log`: 143 PASS без SKIP через штатный `go run ./cmd/test-integration`; дополнительно свежие `go test -count=1 ./...`, `go vet ./...`, `go test -race -count=1 ./...` завершились успешно. Единственная Go-правка — отдельно утверждённый `return p`.
- **P** — `tmp/fidelity-parser-final-2.log`: 84 PASS без SKIP, исходный production parser.
- **M** — `visual-evidence/shared-motion-final-4/summary.json`: 48 наблюдавшихся состояний обоих приложений, нет ошибок или нарушений проверяемых условий; `motion-tokens-green-1` — восемь контекстов, нет различий токенов движения; `focus-questions-motion-1` — flip, повторные действия, reduced motion и unmount.
- **Z** — `native-zoom-selection-final-1` и `native-zoom-forced-colors-phone-final-2`: по 22 состояния, настоящий native browser zoom200%, включая forced colors и363 CSSpx. Проверялась предшествующая общая сборка: provenance сохранён. Последующие scoped controls проверены на320–1440 и строгими actual geometry checks; глобальные zoom/tokens не менялись. Это не сертификация WCAG.
- **V** — снимки и геометрия в `visual-evidence`; сравнительные PNG и SHA исходных снимков в `comparison-final-4/index.json`. Последние scoped importer controls отдельно проверены importer-controls-green-3; принятые различия и происхождение снимков записаны в VISUAL_DIFF_REVIEW.md.

`PARTIAL` означает конкретное непроверенное подусловие или несовместимость возможностей; результат не повышается до PASS по наличию кода. `ACCEPTED_LIMITATION` — явно принятое пользователем2026-11-16 исключение, а не реализованная отсутствующая возможность. Полные границы — ACCEPTANCE_LIMITS.md и USER_DECISIONS.md. Новые backend/API операции не утверждены.

| AC | Текущий результат | Наблюдавшееся доказательство / оставшаяся работа |
|---|---|---|
| AC-0001 | ACCEPTED_LIMITATION | Пользователь2026-11-16 явно принял отсутствие повторного SHA исходных канонических ZIP. SOURCE_INTEGRITY.json:1302/1302 файлов донора совпали с сохранёнными архивными per-file hashes; повторный SHA ZIP не выдуман. |
| AC-0002 | PASS | Обе актуальные сборки выполнены: `fidelity-donor-build-final-1.log`, `fidelity-controls-check-1.log`; TypeScript/OpenAPI/format прошли. |
| AC-0003 | PASS | G и B: изолированный локальный QA PostgreSQL, пустые и заполненные аккаунты, liveness/readiness; данные пользователя не использовались. |
| AC-0004 | PASS | Изолированный чистый `npm ci` установил215 пакетов, `npm run check` полностью прошёл. В рабочем дереве `npm ls react react-dom --depth=1` успешен, React19.3.0 deduped. |
| AC-0005 | PASS | Исходные84 AC и55 DIFF явно пересмотрены: AC_REVIEW.md, DIFF_REVIEW.md, VISUAL_DIFF_REVIEW.md. Перечень недоступных API/открытых DEC зафиксирован. http-routes.json обновлён до77 method/path pairs по OpenAPI, чьё двустороннее совпадение с настоящим Gin Routes() подтверждено выполненным Go integration TestOpenAPICoversRegisteredRoutes; старый inventory сохранён отдельно. |
| AC-0006 | PASS | B: реальные register/login/reload/logout; G: контракты auth и неверных credentials. |
| AC-0007 | PASS | `auth-errors-final-1`: два одновременных401 дают один настоящий refresh; реальный logout-all отзывает refresh, обе вкладки выходят без бесконечного retry. Offline logout показывает ошибку и сохраняет UI до успешного повторного выхода, после него очищаются обе вкладки. |
| AC-0008 | PASS | B `real ownership rejects foreign folder reads and writes`; G проверяет чужие сессии/материалы/пресеты. Public каталог не открыт без ACL. |
| AC-0009 | PASS | `auth-errors-final-1`: HTTP403/404/409/422/429/500 дают видимые ошибки и реальный retry Statistics;401/refresh/expired проверены отдельно в том же запуске. Отменённый старый реальный поиск не заменяет новый список и не создаёт ложную ошибку. Материалы403/409/draft/retry подтверждены editor-errors-final-1. |
| AC-0010 | PASS | Реальные DTO/команды; B подтверждает отсутствие ответов при flip/preview/appearance и отсутствие учебных чтений на Home/Settings. Mock store не перенесён. |
| AC-0011 | PASS | `auth-errors-final-1`: задержан старый реальный ответ поискаalpha, новыйbeta показан раньше; release старого/cancel не меняет beta и не даёт ошибок. B/G дополнительно подтверждают account isolation, immutable commands, duplicate submits, stale import и concurrent server actions. |
| AC-0012 | PASS | B: shell и реальные шесть маршрутов, reload, Folder→Back со scroll restoration. Root Library сохранён. |
| AC-0013 | PASS | `deep-links-green-4`: фактический bookmark→login с сохранением URL, material deep-link→reload, Back/Forward, invalid material404 при доступном list200 и invalid folder→Library; пять состояний, нет JS ошибок. Поиск явно ограничен папками. |
| AC-0014 | PASS | `home-resume-green-1`: Home due равен настоящему library total; Continue вернул те же server session IDs и summary, Home не отправлял training POST/grade, reload работает. Пять malformed shortcut shapes не обрушивают Home/Focus после guard. Новый аккаунт/empty/favourites/template уже проверены B. DEC-0001 утверждён в границах текущих маршрутов и API. |
| AC-0015 | ACCEPTED_LIMITATION | DEC-0002 утверждён2026-11-16: верхний поиск по папкам, настоящий material search внутри папки. Полного межпапочного material search endpoint нет; он исключён из текущего переноса, fake success отсутствует. |
| AC-0016 | PASS | B: native dialog focus, dirty cancel, Esc, повторный close, mobile menu; M: повторные действия/возврат фокуса/unmount. |
| AC-0017 | PASS | B: реальные папки/counts/reload, пустая выдача,300 реальных папок; доступные error/retry ветви сохранены. |
| AC-0018 | PASS | B: реальное создание и reload; G: template/title validation. Повтор submit не создаёт вторую папку. |
| AC-0019 | PASS | B/G: явное подтверждение удаления, foreign ownership, soft-delete и гонка delete/answer; локальная папка не удаляется до ответа. |
| AC-0020 | PASS | B: workshop/config save/reload, все три schema, metadata/profile round-trip; G сохраняет оригинальные контракты. |
| AC-0021 | PASS | B: локальные account-scoped sections create/rename/delete/reload, orphan folders и уход с удалённого section route. Пользователь утвердил эту прежнюю local модель в DEC-0003/0004; серверный CRUD/sync не обещан. |
| AC-0022 | PASS | B: перемещение owned folders между локальными секциями, breadcrumbs, selection и Back/reload сохранены; foreign folder access закрыт реальным API. DEC-0003 утверждает прежнюю локальную организацию без нового server sections API. |
| AC-0023 | PASS | B: поиск/сортировка/четыре вида,100 fixture folders и300 реальных folders, пустая выдача; серверные поля не заменены локальными результатами. |
| AC-0024 | PASS | B: видимое выделение, сохранение IDs, preview/editor/menu, четыре вида и reflow; hidden IDs не получают bulk action. |
| AC-0025 | PASS | B: отдельное оформление папки, defaults, reload/reset/account scope; реальные материалы и statistics не меняются. |
| AC-0026 | ACCEPTED_LIMITATION | DEC-0005 утверждён2026-11-16: copy-folder с новыми server IDs исключён из текущего UI переноса; существующего API нет. Не имитируется локальная копия или фиктивное сохранение. |
| AC-0027 | PASS | B: real round-trip всех активных schema/metadata fields для word/question/formula. |
| AC-0028 | PASS | B: реальные фильтрация/counts/порядок/pagination/preview. `deep-links-green-4` дополнительно подтвердил material reload, missing material404/list200 без потери списка, Back/Forward и безопасный возврат в Library. |
| AC-0029 | PASS | B/G: реальные create/update/delete/reload. `editor-errors-final-1` PASS: внедрённые отказы403 и409 оставляют draft и реальные исходные данные; затем настоящий PATCH/GET/reload подтверждает сохранение. |
| AC-0030 | PASS | B: исходные short/full/source/code поля, profile/meta; G и P проверяют JSON/Unicode/validation; Markdown не исполняет HTML. |
| AC-0031 | PASS | B/G: formula exercise create/edit/delete, hints/answer, empty pool и reload, exercise ownership. |
| AC-0032 | PASS | B сохраняет batch endpoint для copy/delete/metadata; G проверяет bounds, ownership, replay и атомарность. |
| AC-0033 | ACCEPTED_LIMITATION | DEC-0005 утверждён2026-11-16: атомарного material move API нет; новая операция исключена. Настоящее copy сохраняется, copy+delete не выдано за move. |
| AC-0034 | PASS | B/G: question copy/profile/metadata, новые IDs и независимость target, owner checks. |
| AC-0035 | PASS | B: исходный Folder Import preview/cancel/ошибки; G: versioned JSON/schema/profile/size validation без записи до commit. |
| AC-0036 | PASS | `folder-import-recovery-final-1`: реальная validate не пишет данные; внедрённый403 сохраняет preview и допускает retry; следующий настоящий commit201 создаёт ровно1 папку/2 материала, потерян только ответ. UI блокирует повтор и ведёт в реальную Library; reload/readback подтверждают отсутствие дублей. Atomicity подтверждена G. Пользователь утвердил guard без обещания idempotent receipt (DEC-0011). |
| AC-0037 | PASS | P84/84; B: source-span, ambiguous fragments, examples,500 cards и переход к последней исходной строке. |
| AC-0038 | PASS | B: Start Over подтверждение/отмена, точный source selection, history/filter/error reset, поздние ответы не восстанавливают удалённый draft. |
| AC-0039 | PASS | B/G: duplicates/required fields/unknown fields/warnings блокируют commit; исходный parser и validator сохранены. |
| AC-0040 | PASS | B: реальная потеря ответа commit и повтор с тем же command ID без дублей; G: same-ID/different-body conflict и транзакционные гонки. |
| AC-0041 | PASS | B: actual IndexedDB serialization, старый pending command/guarded deletion, restore/discard/JSON aliases/corrupt data. |
| AC-0042 | PASS | B/G: pool size/threshold/algorithm/source settings, invalid resize не теряет threshold; реальные saved defaults и session overrides. |
| AC-0043 | PASS | B/G: combined start/replacement/restart, смешанные источники, stale/empty validation и immutable uncertain start. |
| AC-0044 | PASS | B: Focus reload/current DTO и server Undo, без второго ответа; G: persisted presentation/direction. |
| AC-0045 | PASS | G: English HTTP/Adaptive mastery, stages, due/recovery/pool thresholds; алгоритм не переписан. |
| AC-0046 | PASS | G: CRAM final/isolation, LongTerm recovery, dynamic horizon/validation/overdue final; B: те же существующие команды. |
| AC-0047 | PASS | G: Formula HTTP modes/exercise rotation/late recovery; B: реальный exercise answer и KaTeX. |
| AC-0048 | PASS | G: threshold/pool shortage/no duplicates/mixed sources. `runtime-limits-final-2`: UI выбрал100 реальных источников, API создал100 sessions, reload/current подтвердил все100; duplicate и101 sources возвращают400 и не меняют summary. Первоначальный QA selector не учёл aria-prefix Train with; исправлен helper, backend не менялся. |
| AC-0049 | PASS | G: concurrent actions/atomic rollback/hash-bound command/replay; B: lost real response retry и stale import recovery. |
| AC-0050 | PASS | B: source-style flip не пишет оценку, Next после reveal пишет один correct (утверждённый DEC-0008); history read-only, текущий DTO восстанавливается. |
| AC-0051 | PASS | G: stale/foreign/combined/English/completed-final Undo; B: реальный Undo/reload/summary, старый retry не отвечает второй раз. |
| AC-0052 | PASS | DEC-0009 утверждён: «Завершить» показывает реальные итоги без grade/finish/cancel. `finish-green-1`:3/3, manual Finish→Resume/Undo/reload, серверные счётчики и план сохранены; скрытые hotkeys не оценивают. Пауза остаётся локальным скрытием карточки. |
| AC-0053 | PASS | G: recovery two learning days, extra-review/skip guards, stage supersedes overdue recovery; B: существующие rehab действия остаются доступны. |
| AC-0054 | PASS | B: explicit-click pronunciation, English lang, stop/error/unsupported API, native-side answer не раскрывается, Space не flip; mic не требуется. |
| AC-0055 | PASS | B/G: настоящие interview profiles/concepts, owner/missing/archived checks, import identity и bank questions. |
| AC-0056 | PASS | B/G: Mock/Deep depths1–3, fallback roots, bank368, no eligible/exhausted branches и resume. |
| AC-0057 | PASS | G: real graph actions/receipts/stale ownership/Undo; B: grade once, reload, Undo и отделение от SRS. |
| AC-0058 | PASS | B: настройки распределения/depth/questionLimit/custom sources/server presets, preview validation и сохранение реальной конфигурации. |
| AC-0059 | PASS | B/G: CRUD/rename/delete/owner/stale/versioned presets. `runtime-limits-final-2`:201 серверный пресет создан и доступен на375/1440, после reload и во втором независимом browser context; донорский local cap200 не навязан серверу. Нет JS ошибок и горизонтального overflow. |
| AC-0060 | PASS | B: реальные Mock/Deep session resume/finish, independent plans; G: command/ownership/versioning. |
| AC-0061 | PASS | B/G: real bank import368, metadata/profile/copy, частичное удаление/reimport без дублей, нормальная тренировка и независимый Mock. |
| AC-0062 | PASS | G/B: totals/daily/query bounds/empty. `statistics-boundaries-final-1` PASS: дополнительный QA-only Go overlay на штатной изолированной schema проверил29 февраля, переход суток UTC/Moscow,366 дней и отклонение0/367. Production Go-код не менялся. |
| AC-0063 | PASS | Реальные reviews/promotions/daily aggregates; created/topic-event counters не заменены локальными значениями. `semantics-final-1`:7-day API200, выбранные7 дней и масштаб Недели сохраняются при переключении всех Statistics tabs. Reload возвращает исходный default30 как у донора; cross-device сохранение этого локального фильтра не обещано. DEC-0010 остаётся открытым для границ доступных данных. |
| AC-0064 | PASS | B: Home/Statistics реальный dashboard read model, empty account/favourites; current-session distinct counts не суммируются по дням. |
| AC-0065 | PASS | G: Noop analytics/commit boundary/dedup/read isolation; обычный QA сервер работает без ClickHouse. Два opt-in Compose теста в B пропущены и не объявлены PASS. |
| AC-0066 | PASS | B/Z: переключение и reload тем, старые preferences, light/dark/forced colors. `contrast-final-1`:28 состояний,6 реальных text samples>=4.5 и Select boundary>=3; native-zoom-selection-final-1 и native-zoom-forced-colors-phone-final-2:по22 состояния. Это проверка названных условий, не сертификация WCAG или всех произвольных цветов. |
| AC-0067 | PASS | B: global/section/individual/future-folder scope, reload/reset/account/квота. `appearance-guard-final-2`: реальные invalid HEX/enums/bounds нормализованы на чтении и следующем сохранении; существующие/будущие папки безопасны,0 API writes, исходные материалы неизменны. |
| AC-0068 | PASS | B: два аккаунта не делят preferences, logout reset, corrupt/unavailable storage, controlled persistence failures. |
| AC-0069 | PASS | B/M: настоящий reflow moving bounds/text без blur,300 real folders, identity/selection/keyboard/reduced-motion; реальные frame timestamps сохранены. |
| AC-0070 | PASS | M: отдельный декоративный слой, text ancestors без blur, selected/mobile/reduced motion; motion-performance-final-2:8 состояний,100 папок, CPU4x, raw RAF/long tasks. `semantics-final-1`: MutationObserver наблюдал реальные SVG/ghost aria-hidden=true во время reflow; настоящий Chromium AX tree содержит одну selected checkbox и одну доступную ссылку папки, без копий от декора. Внешний физический screen reader не запускался. |
| AC-0071 | PASS | B/M/Z: shape-shifting dropdown, rolling text/highlight, Esc/End/Tab/typeahead/closed focus, mobile bounds и reduced-motion interruption. |
| AC-0072 | PASS | M: bookmark180ms, flip460ms, actual intermediate transforms, repeated actions/unmount и reduced-motion cancellation. Фреймы не выданы за FPS. |
| AC-0073 | PASS | V/Z/B: шесть обязательных ширин, native200% zoom и editor shrinking viewport. `orientation-final-1`, `focus-orientation-final-1`, `interview-orientation-final-1`:40 снимков portrait390x844/landscape844x390 с touch; ошибок/production document overflow нет. |
| AC-0074 | ACCEPTED_LIMITATION | Пользователь2026-11-16 утвердил сохранение donor40–42px и явное исключение по44px. Keyboard-only CRUD/import/training, focus/reduced motion и реальные AX semantics проверены B/M/keyboard-final-2/semantics-final-1. Edit target в advanced details44px. Внешний физический screen reader не запускался, полная WCAG сертификация не заявлена. |
| AC-0075 | ACCEPTED_LIMITATION | DEC-0006 утверждён2026-11-16: новый general folder/library export/restore5k/public-private исключён без существующего API. Поддерживаемые version1 import и скачивания examples/drafts сохранены; fake export отсутствует. |
| AC-0076 | PASS | B: сообщения, retry, сохранение Import draft, abort/stale/duplicate recovery. `editor-errors-final-1` дополнительно проверил сохранение material draft и реальный retry после403/409. |
| AC-0077 | PASS | B/G: competing IndexedDB tabs, stale revisions, late import responses, immutable commands, concurrent server actions и race checks. |
| AC-0078 | PASS | G: original origin/CSRF/browser cookie/auth/error/size contracts; B: safe folder links/line breaks и запрет executable markup; backend protections сохранены. |
| AC-0079 | PASS | Go integration143/143 реально выполнил TestHealthContractsWithoutDependencies:ready200/503 и live200; TestGinLoggingKeepsAccessAndRecoveryWithoutCredentials на настоящем DB проверил отсутствие body/query/cookie/token/exception secrets в логах. TestAnalyticsAfterRealCommitAndNeverAfterRollback подтвердил commit boundary и отсутствие повторного события receipt; обычный QA API analytics-disabled. Это не Compose ClickHouse/Grafana runtime:его2 opt-in E2E отдельно SKIP. |
| AC-0080 | PASS | `served-controls-final-1`:5/5 реальных Go8089 JS/CSS hashes равны dist; B: deep-link reload, local Swagger и CSP. |
| AC-0081 | PASS | Команды .github/workflows/ci.yml сопоставлены и выполнены локально: clean npm ci/check, Go fmt/vet/test-count1/race,143 integration, isolated migration smoke. final-regression-9 на окончательной final-build-2:174 PASS/2 opt-in SKIP/0 FAIL,176 случаев,14.0m. Browser реальные API и fixtures явно разделены; hosted CI не запускался и не объявлен PASS. |
| AC-0082 | PASS | B/G: реальные вертикальные сценарии register→folder→material→import→training/interview→statistics→logout; fixtures отдельно маркированы, fake persisted state нет. |
| AC-0083 | PASS | comparison-final-4:24 unscaled donor/production пары с SHA inputs; VISUAL_DIFF_REVIEW.md/DIFF_REVIEW.md и ручной review всех основных категорий. secondary-dialogs-green-2/3, importer-controls-green-3:actual additional Select geometry gap>=5px/full field width на375/1440, меню и значения проверены; финальный снимок вручную просмотрен. Все6 ограничений приняты пользователем. Исторические кадры не названы кадрами нового bundle; provenance сохранён. |
| AC-0084 | PASS | B: реальный старый frontend8087 на тех же QA данных, активная сессия/ответы сохраняются, возврат к новой сборке; БД не откатывалась. |

Все11 DEC разрешены пользователем в границах текущего переноса: DEC-0007/0008/0009 отдельно, остальные через ACCEPTANCE_LIMITS.md2026-11-16. Исключения по исходным ZIP и44px явно приняты. Только однострочный Go build repair разрешает изменение production Go. Подробности: `USER_DECISIONS.md` и исходная `00_TRACEABILITY.json`.
