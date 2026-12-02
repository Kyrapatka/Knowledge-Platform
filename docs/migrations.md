# PostgreSQL migration audit

The runner validates the numbering, pairing and checksums of the up/down files in [migrations](../migrations). A second runner fails immediately while the first holds the database advisory lock. Each DDL operation commits with its version and checksums. A dirty version or inconsistent ledger stops the runner. Do not mix migration tools concurrently.

## Checksum baseline for existing databases

Fresh databases record the original up/down names and SHA-256 hashes as migrations are applied. The runner hashes and executes UTF-8 SQL bytes with CRLF converted to LF. It checks previously recorded migrations before running new SQL and preserves checksums when a migration is rolled back. The legacy files for versions 1–26 also match the [embedded R00 checksum list](../cmd/migrate/legacy-v26.sha256).

An existing database that only has `schema_migrations` needs a one-time operator baseline. Stop the old migration runner and verify the current clean version and actual PostgreSQL schema against the trusted release of that version. For a schema comparison, restore a verified backup to an isolated database and compare its tables, columns, constraints and indexes with a clean PostgreSQL 16 database migrated through that same version from the trusted release. Include any intentionally managed schema differences in the review. If the provenance or schema is uncertain, resolve that before recording a baseline.

After review, run `make migrate-baseline` once with the migration role and the intended `DATABASE_URL`, then `make migrate-status`. The command records the pinned files through the current version. Historical execution timestamps are unknown and remain null. Run `make migrate-up` only after the normal migration approval and backup gate. An existing Compose database also needs this one-time step before starting the new image. Fresh local databases follow the normal setup.

A down file is not a promise of data-safe rollback. Categories below concern retained user data, not merely whether SQL executes on an empty database. No migration was renumbered; no new database schema was introduced by this hardening pass.

| Migration | Classification | Rollback implications |
| --- | --- | --- |
| 01 users | Data-sensitive | Drops accounts |
| 02 auth sessions | Data-sensitive | Drops active/revoked session history |
| 03 folders | Data-sensitive | Drops library folders |
| 04 folder config | Data-sensitive | Removes configured fields |
| 05 materials | Data-sensitive | Drops learning content |
| 06 folder config version | Data-sensitive | Removes concurrency version history |
| 07 material difficulty | Data-sensitive | Loses user-selected difficulty |
| 08 training progress | Data-sensitive | Drops learning progress |
| 09 training runtime | Data-sensitive | Drops plans, sessions, events, receipts and configuration |
| 10 interview final | Conditional | Old CHECK constraints reject start_final history |
| 11 formula training | Data-sensitive | Drops exercises and event practice metadata |
| 12 deletion/change journal | Conditional, data-sensitive | Guard rejects soft-deleted content/change history; plan version column is removed |
| 13 combined training | Data-sensitive | Removes selection/combined session metadata |
| 14 library topics | Practically irreversible data migration | Drops index but intentionally retains topic definition/data |
| 15 early review | Conditional | Old CHECK constraints reject review_early history |
| 16 English direction | Data-sensitive | Drops recorded answer direction |
| 17 review lead | Practically irreversible data migration | Down deliberately preserves adjusted dates; later answers prevent reconstruction |
| 18 undo | Conditional, data-sensitive | Guard rejects undone answers; pending undo snapshots are still dropped |
| 19 interview graph | Conditional, data-sensitive | Guard rejects active graph history, but graph/profile/concept data would be dropped |
| 20 graph runtime | Data-sensitive | Indexes reversible; explicit selection order is lost |
| 21 question bank | Conditional, data-sensitive | Refuses bank imports/policies/memberships/profiles/new roles/nondefault metadata; restores legacy seed keys |
| 22 interview navigation | Conditional | Old action/event-mode constraints reject navigation history |
| 23 mock sessions | Conditional, data-sensitive | NOT NULL restoration rejects planless sessions/events/undo; graph-selection event references are dropped |
| 24 material bulk commands | Data-sensitive | Removes idempotency receipts |
| 25 Mock presets | Conditional | Refuses down while any saved preset exists |
| 26 material import commands | Conditional | Refuses down while import receipts exist; deleting them would make retries unsafe |
| 27 resource foundation expand | Conditional | Removes the registry and owner guards only while both tables are empty |
| 28 resource authority switch | Maintenance | Requires a backup and stopped writers. Down is refused. |

**Fully reversible with arbitrary production data:** none of these pairs can honestly be given that blanket guarantee. Individual index-only operations are reversible, but the migrations containing them also change data or constraints. Empty-schema down/up is a smoke check, not a production rollback certification.

Migration 21 previously deleted answer/wrong_fallback links to force the old constraint to fit. Its down now refuses incompatible data before dropping anything, including bank profiles, seed-managed aliases and topic/subtopic metadata. This avoids silently deleting user information. Older destructive downs are documented rather than rewritten speculatively; restore a backup or design an explicit forward fix when preserving their data is required.

## Constraints and query indexes

Existing ownership FKs, session/plan/material FKs, unique command receipts, progress identity constraints, positive/monotonic version checks and algorithm/action CHECK constraints remain intact. Migration 21 backfills owner_id before NOT NULL, retains legacy duplicate seed keys, then creates the owner/seed partial unique index. Migration 23 permits planless mock history only under mock-specific CHECK constraints. No ORM schema generation is used for the production-schema auth repository checks.

The inspected queries already have relevant indexes: active materials by folder, active folders by owner, plan/material progress identity and due work, active sessions, command receipt uniqueness, undo by user/id descending, graph selection by session/order with undone filtering, ready profiles by folder, bank filter by owner/status/domain/topic, memberships by profile/material, and auth session token identity/ownership. No new index was added without an actual uncovered query.

`interview_aliases_concept` overlaps the leading concept_id of the existing alias uniqueness index. It was not removed without query-plan/production-size evidence. Further performance tuning should use representative EXPLAIN ANALYZE results rather than guessed composite indexes.

## Safe smoke and strict tests

Set `TRAINING_TEST_DATABASE_URL` to a dedicated test database and run `make migrate-test`. It creates a UUID-named schema, applies the automatic migrations, tests down/up for the allowlisted empty schema, applies maintenance migration 28, and then applies and verifies the latest automatic schema. It removes only the schema it created. Cleanup failure fails the command.

PostgreSQL tests also verify that rolling back migration 23 with planless history fails atomically and retains version 23, and that migration 21 refuses bank metadata without erasing it. `make test-integration` requires both test database variables and rejects any skipped test in its selected suites.

## Local application rollback

`make rollback-local` restores only the recorded previous application image, with
API-only startup. It never runs the older migrator or a down migration. Automatic
rollback currently requires the same clean migration version recorded with that
image; any schema version change is refused pending manual compatibility review,
even if additive. See [local deployment](local-deployment.md). Prefer expand/contract
changes and keep old application readers/writers compatible during transitions.

## Mock presets and bulk receipts

Migration 24 stores idempotent material bulk command receipts. Migration 25 adds user-owned Mock presets, with JSON folder identities and nullable existing graph settings. Presets never store a frozen material set. An owner/created index supports the list query. Preset version checks prevent lost edits; last_used_at is updated in the successful Mock start transaction. Migration 25 down refuses to erase any saved preset; migration smoke runs down/up only in its own empty schema.

Training pool size and threshold remain in existing folder/plan JSON settings, so they require no separate table or data migration. Explicit writes validate size 1..100 and threshold 0..size-1. Missing legacy thresholds resolve to Interview 3, English 5, and the existing formula policy. Existing plans can still run with old small targets: admission never exceeds the target. Editing an incompatible legacy combination requires explicitly choosing a valid threshold; it is never clamped.

Migration 26 stores Quick Import receipts separately from bulk-operation receipts. It adds no new card table. The command hash binds the operation, destination folder and payload; (user_id, command_id) is unique. Apply migration 26 before using the new endpoints. Down refuses to erase any receipt.

## Resource foundation expand

Migration 27 creates an empty resource registry and owner guard table. Existing
folders, materials and training writes retain their current paths. Down locks
both new tables, then refuses rollback if either contains any data. On an
isolated database at migration 27, `go run ./cmd/migrate resource-preflight`
checks a read-only snapshot and reports aggregate counts of incompatible legacy
records. On the dedicated `TRAINING_TEST_DATABASE_URL`, `go run ./cmd/migrate resource-rehearsal`
freezes fixture writers, executes the same migration as `resource-switch`,
and checks deferred constraints before rolling back. On a dedicated test
database, `resource-switch` commits migration 28 alongside the SQL checksum
ledger. The ordinary `up` path stops at 27 until maintenance is explicitly
applied. After the switch, run `up` again to expand the schema and `verify`
to check the resulting version and checksums. See the
[Knowledge Core runbook](architecture/migrations/knowledge-core.md) and the
[R02 execution plan](implementation/active/R02-knowledge-core.md).

## Session and role authority

Migration 29 adds credential epochs and refresh generation digests to the
existing session identities. It preserves legacy hashes, identifiers and
timestamps. Rollback takes locks before checking for managed sessions,
generation history and changed credential epochs. It refuses to discard
any of those records. Browser transport has a separate cutover.

Migration 30 adds current role assignments, an account authorization revision,
a singleton for serializing changes to the set of active administrators and
an append-only journal of role changes. Existing accounts start with no
assignments and revision zero. The API database role needs `SELECT` on
`user_roles` to resolve current authority. Keep assignment and audit writes
with the controlled writer. Rollback to 29 is available while role assignments
and audit history are empty and all account authorization revisions are zero.

Initial setup requires an operator to independently confirm the existing
active creator account UUID. With the migration owner's credentials scoped to
the correct database and schema, set `IDENTITY_OPERATOR_DATABASE_URL` and run
`go run ./cmd/identity-operator bootstrap <account-uuid> <request-uuid>`. This
records both `admin` and `god` and their audit events atomically. Reuse the exact
account and request UUID if the commit outcome is uncertain. A new bootstrap
is refused once the database contains current or historical privileged
assignments. Operational recovery and WebAuthn have their own acceptance gates.

Migration 31 adds WebAuthn public credential records, short-lived hashed
challenges, session elevations and a typed history. The session association
includes the account ID. An empty expansion can roll back to 30. The down
migration refuses to discard credentials, outstanding challenges, elevations
or audit history. The application HTTP flow has a separate enablement gate.

Migration 32 adds auditable enrollment and revocation and operator-reviewed
first enrollment for God. The API database role needs to read
`auth_god_passkey_enrollment_grants` and write the passkey lifecycle tables.
Keep the grants table owned by the operator role with no API write privileges.
Rollback to 31 requires empty approval and lifecycle history and the absence
of pending enrollment challenges.

After independently verifying the creator, the operator confirms the account
UUID and the exact current session UUID. With `IDENTITY_OPERATOR_DATABASE_URL`
set for the operator connection, run
`go run ./cmd/identity-operator approve-god-passkey <account-uuid> <session-uuid> <request-uuid>`.
The approval lasts five minutes and binds the reviewed session, credential
epoch and authorization revision. Replaying a request UUID leaves the original
deadline intact. The first successful enrollment records the approval in its
audit event. Operational recovery uses a separate procedure.

Migration 33 adds the operator-only recovery transaction and links the
reviewed re-enrollment session to its recovery record. An unused expansion
can roll back to 32. A recorded recovery prevents schema rollback because
the account fences and recovery evidence must be retained.

### Privileged passkey recovery

The migration role owns the identity schema and its recovery functions.
Give the dedicated recovery login schema usage and permission to execute
only the two recovery functions. Substitute the controlled identity schema
and the dedicated login in these grants.

```sql
GRANT USAGE ON SCHEMA identity_schema TO recovery_operator;
GRANT EXECUTE ON FUNCTION identity_schema.identity_recover_privileged_passkeys(uuid, uuid)
    TO recovery_operator;
GRANT EXECUTE ON FUNCTION identity_schema.identity_approve_recovered_passkey(uuid, uuid, uuid, uuid)
    TO recovery_operator;
```

Keep the API login separate. The recovery login needs no table DML, schema
creation, superuser rights or migration role membership. The operator login
must resolve the functions in the controlled schema on the intended primary.

1. Independently confirm the person's identity and the exact active
   privileged account UUID through the offline operator procedure. Record
   the verification in the approved operator record under a new request UUID.
   The application has no HTTP endpoint for opening a recovery.
2. Set `IDENTITY_OPERATOR_DATABASE_URL` for the dedicated login and run
   `identity-operator recover-passkeys <account-uuid> <recovery-request-uuid>`.
   The commit advances the account's credential epoch and authorization
   revision, revokes its sessions and passkeys, removes pending challenges
   and elevations, and records the recovery and operator login. It preserves
   the account, role assignments and password.
3. Have the verified person sign in again. Confirm the new managed
   session UUID through the same offline procedure and run
   `identity-operator approve-recovered-passkey <account-uuid> <session-uuid> <approval-request-uuid> <recovery-request-uuid>`.
   The approval links the operator login and session to the recovery record.
   The reviewed session can register its first new passkey within five minutes
   after verifying the current password. Adding a second key requires proof
   from the first. Admin and God actions remain unavailable until both usable
   keys and a fresh elevation are present.
4. If the commit result is uncertain, repeat the command with the same
   arguments. Replay preserves the original outcome and approval deadline.
   Review a new login session and issue a new approval UUID if the prior
   approval has expired.

The deployment acceptance still requires owner approval of the offline
identity proof procedure, operator credential custody and the recovery
evidence appropriate to the deployment.

### Password input convention

Migration 34 adds `users.password_nfc` with a default of `false` for earlier
credentials. Startup binds the installed schema. Registration on schema 34
hashes the normalized value with Argon2id and writes the marker in the same
record. Earlier schemas apply the selection rules and continue to hash the
exact input bytes. The login rehash replaces only the confirmed PHC hash.
Empty expansion can roll back to 33. A normalized credential requires an
application version that understands its marker and prevents schema rollback.

### Ordinary password recovery

Migration 35 adds up to eight HMAC digests per account and an append-only
password event history. The runtime role needs read, insert and delete access
to the digest table and insert access to the event table. Regeneration
replaces the full set in one transaction. A reset consumes one digest,
changes the password, advances the credential epoch, revokes prior sessions
and appends the event together. Downgrade to 34 is available only while
both recovery tables are empty.

Mount `AUTH_RECOVERY_KEY_FILE` separately from the other authentication
keys. Replacing it invalidates previous codes immediately. Existing
authenticated ordinary users can generate new codes with their current
password. Keep the password recovery flag disabled until the deployment
has approved key custody and recovery availability.

### Authenticated password change

Migration 36 extends the existing typed password event history with
`password_changed`. The row requires the initiating session UUID and the
new credential epoch. Password change reuses the existing account and
session locks, NFC convention and audit table. Rollback to 35 preserves
recovery history and is allowed only before the first authenticated
password change. The change route requires explicit
`AUTH_PASSWORD_CHANGE_ENABLED=true` on schema 36 or later.

### Password login failure budget

Migration 37 adds `auth_login_windows` and `auth_login_reservations`.
The API binds the store when both tables are installed. The runtime role
needs read, insert, update and delete access on both tables. Account and
trusted network digests derive from the configured JWT secret with a
separate purpose label. Rotating that secret starts a new digest namespace.
The existing keys expire after 24 hours of inactivity. The API removes
expired keys in short batches on the background connection pool.
During application rollback retain the expanded schema while it contains
failure history. Schema downgrade to 36 requires empty failure state.
