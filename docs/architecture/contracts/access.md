# 🛡️ Access Control — сверка ADR-009–020 и единый контракт

Source: https://app.notion.com/p/42356bf1d0388100bdd2f6515996b276?pvs=204
Notion last edit: 2026-11-25T18:52:14.314Z

## Статус

Сверка 25 ноября 2026: прочитаны записи 2.01–2.12, сопоставлены с ранее утверждёнными требованиями и протоколом ADR-007. Пункты 2.11 и 2.12 утверждены командой \*. Поправки и единый контракт утверждены пользователем командой <code>*</code> 25 ноября 2026; имеют приоритет при противоречиях с ранними ADR. Реализация и верификация не выполнены. Не считать аудитом кода, готовой миграцией или доказательством безопасности. После подтверждения эти правила имеют приоритет над неоднозначными ранними формулировками. <mention url="https://app.notion.com/p/42356bf1d03881d6b27ee82ab62d9580" type="database">Master Specification — Architecture Tracker</mention>.

## Найденные противоречия и выбор

1. ADR-009/справочник: первоначальный CHECK role не содержит god, AC «не-admin не выдаёт роли» противоречит God. Итоговый allowlist: author, trusted\_author, moderator, admin, god; user implicit. Admin и God управляют обычными ролями в рамках capabilities, назначение god только operator CLI. Последний активный admin защищён от обычных API, bootstrap God может атомарно создать первый admin. God не считается admin assignment для проверки last-admin. Наличие ровно одного активного God и минимум одного активного admin — release gate; emergency operator recovery отдельно. Обычный admin не меняет роли/статус God.
2. ADR-010/013: PK ACL из четырёх полей (resource\_id,grantee\_user\_id,scope,action); scope обязателен draft/published. Audience policy сама не выдаёт доступ к draft; named draft ACL только явным grant в активном scope. Public/unlisted никогда не открывает draft. Root gate closed запрещает любой внешний доступ; selected разрешает только активированную boundary; open разрешает root и активированные исключения. Наличие ACL не открывает gate. Для named draft sharing root должен быть selective/open либо отдельная selective boundary; public root может иметь явно одобренный named draft grant, но никак не наследует published audience в draft.
3. ADR-013/014/015: private override — обычная граница наследования, под которой допускается отдельно одобренная isolated boundary; root closed и subtree\_external\_hold — абсолютные внешние запреты, которые потомок не обходит. При move с закрытием устанавливаем hold и деактивируем все share boundaries, revoke links. Храним существующие ACL allows как disabled (новое поле enabled BOOLEAN NOT NULL DEFAULT true; denies не отключаем автоматически). Сохраняем restrictive overrides; у widening overrides прекращаем внешнюю активацию до явного выбора. Для снятия hold владелец подтверждает полный план: какие узлы inherit, какие остаются private, какие grants и boundaries активируются. Невыбранные widening overrides переводятся в private (прежняя конфигурация в owner-only audit/плане восстановления, не в действующей политике); disabled allows остаются disabled. Hold снимается в одной транзакции после применения плана, запрещено снять его отдельным PATCH. Scope published также требует approved membership. При close all сохраняем конфигурацию, но деактивируем boundaries и revoke links; открытие root не включает старые isolated scopes без подтверждения.
4. ADR-016/017: запрос не является способом открыть concealed или closed root. Discover отдельно от read; если read отсутствует, hide=true скрывает даже discover stub; hide=false не выдаёт discover самостоятельно. Только ранее разрешённая discover/read projection выдаёт actor-bound handle. При одобрении: если уже активный scope допускает named grants, записать ACL; иначе владелец явно подтверждает selective override/boundary или изменение root mode/gate в том же use case. Если это недопустимо (закрытый scope, stale policy, applicable deny, неподходящая модерация) — не создавать grant; owner direct invite отдельным действием. Никакой автоматической публикации/открытия root по запросу. При закрытии старые pending invalidated, новые не создаются.
5. ADR-017/007/009: для квот запросов выбираем отдельную access\_request\_quota\_guards(user\_id UUID PRIMARY KEY FK users) с backfill и регистрацией в общей tx. Порядок: idempotency → admin guard → auth guards sorted → session locks sorted → request quota guards sorted (только создание запроса) → owner guards sorted → resource/domain rows → audit/outbox. Все увеличивающие число pending операции берут quota guard, все уменьшения могут выполняться без quota guard под owner guard, т.к. не увеличивают квоту. COUNT новых за 24h и неистёкших pending после получения quota guard; история 30 дней сохраняет окно. Re-read eligibility after owner lock. Согласованная quota serialization не требует lock upgrade с auth guard. Конкурентные invalidate/reject уменьшают счётчик, допускается консервативный отказ и повтор после обновления. Expired pending той же пары закрыть перед INSERT в той же tx.
6. ADR-018: выбираем обязательную серверную session identity для protected actions. Если legacy токен уже имеет проверяемый stable session identifier, адаптировать к существующему хранилищу; иначе новый sid (UUID, FK user\_id, expires\_at, revoked\_at), выдаётся при login, подписан в access JWT; legacy без sid после cutover не допускается к protected endpoints, пользователь проходит повторный вход. Не выдумывать существующую модель refresh: если refresh есть, привязать к sid и отозвать одновременно; если нет, не добавлять refresh в этот этап. Правила JWT signing/rotation/MFA отдельны в 11.x, но DB session check и revoke обязательны. Для media — server authorized proxy/stream route, проверка на каждый GET/Range, никаких выдаваемых долгоживущих direct URLs. Хранилище media в 4.11/11.04, не оставлять выбор revocation architecture Codex. Уже переданные байты не отзываются.
7. ADR-019/020: response copy не содержит omitted\_link\_count и скрытых исходных ID; обязательный selected item без прав вызывает атомарный отказ, optional hidden link опускается. Preview ограничивает 500 объектов, execution проверяет чанки \<=200 в одной транзакции. Пять authorization SELECT — на bounded batch, не на произвольный импорт. Для защищённых reads Repeatable Read на primary; для mutation locks и актуальные facts после lock. Не обещать постоянное время SQL. Redis: не кешировать итоговые authorization decisions между HTTP requests в v1; кеш неизменяемого контента возможен только после отдельной актуальной проверки доступа. Решение о Redis на основании профиля измерений, не общего запрета технологии.

## Единая последовательность решения Access (нормативный проект)

Input: principal/session, action, resourceID, scope draft/published, optional revisionID. Read transaction primary PG16 Repeatable Read; mutation Read Committed + общие guards. Единый timestamp решения, expiration проверяется даже без cleanup.

1. Invalid principal/session (если action требует login), неизвестный action/kind, lifecycle denied, санкция или отсутствующие обязательные role capabilities -> DENY; исключения owner trash/restore только отдельными actions. Ошибка DB -> fail closed 503.
2. Получить канонический auth root, path, owner; проверка циклов/глубины. Owner path не использует visitor ACL, но глобальные ограничения и role/workflow действуют. Moderator получает исключительно отдельный review scope на submitted revision через workflow, не generic read draft; никакого private bypass admin/God.
3. Для внешнего доступа: closed root или hold на любом ancestor -> DENY. selected root требует enabled boundary и membership; leaf-only не включает descendants. open root использует его политику и явные boundaries. Published требует active approved immutable projection; проверяем текущее membership/политику, cross-root move invalidates прежнее external membership. Draft только named ACL, guest/public/unlisted не authority.
4. Fold root→target: inherit переносит action ceiling и eligible audience; override сбрасывает inherited allows, активированная граница задаёт новые grants. Ancestor denies накапливаются в том же scope; disabled/expired allow не учитываем. Audience default read, дополнительные действия по allowlist, link grants только current session, active token and scope; пересечение с потолком policy. Named grant может расширить аудиторию только явно activated selective boundary либо явным named draft grant на open root. No implicit grant by URL, UUID, link or subscription; subscription requires current read/train or other action.
5. Deny applicable action wins across channels. Check prerequisites in same snapshot: read for edit/create\_child/import/subscribe/train/comment/copy\_fragment/create\_card/annotate; domain destination constraints for creation. Guest only public read (authorized discover if explicit). Return internal decision; external projection never receives internal path/reason. Concealed resource -> generic 404 or omit source field. Authorized discover but no read + hide=false -> neutral restricted stub, optional request handle.

## Контрольная таблица

| Сценарий | Итог |
| --- | --- |
| Public parent, inherited child in approved version | Разрешён read |
| Public parent, private child | Deny unless separate active authorized boundary |
| Private root closed, explicit public child | Deny |
| Private root selected, approved public isolated block | Read only that projection |
| Ancestor deny read, child allow read | Deny for principal |
| Owner of card, not owner of source, hidden source | Card remains; source omitted |
| Named draft grant, no published grant | Draft only |
| Public guest, deny on registered account | Guest can still read public content; authenticated denied |
| Admin/God, arbitrary private draft | Deny |
| Moderator assigned submitted revision | Review that revision only |
| Revoked link, independent ACL still valid | Access via ACL only |
| Removed ACL, current public read | Public read remains |
| Revoke committed before next auth decision | Deny revoked channel |
| Current source quote changed, still readable | Link Engine degraded, no hidden fallback |

## Release gates and work plan

1. Reconcile and approve this appendix. 2. Create actual foundation/Access migrations after verifying legacy schema; exact existing column names/paths are evidence tasks, not architectural decisions. 3. Implement Identity/Resources/Access evaluator, UoW and policy stores; test role matrix, tree, scope and revoke before features enabled. 4. Add sharing/request/move flows, ACL/import guards, projection tests and load profile ADR-020. 5. Activate public features only after Publishing and authorized media projections ready. No production migration automatically.

## Remaining named design dependencies (not Codex decisions)

Link Engine 3.04: canonical plain-text projection and anchor offsets, fallback semantics; Document Engine 4.02–4.11: canonical hierarchy adapters, block schema and media reference model; Version/Publishing 5.x/8.x: approved snapshot membership and review/withdrawal workflow, subscription progress; Security 11.x: MFA implementation, session signing and recovery, audit retention, workload and media capacity. Actual legacy schema/session evidence must be obtained from current repo before final migration spec; no architecture choice hidden behind DISCOVER. Global full ADR audit and implementation tests not completed.

## Sources

[OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) — validate every request, deny by default. [Redis Cache-Aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/) — TTL-bounded staleness. [PostgreSQL explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html).
