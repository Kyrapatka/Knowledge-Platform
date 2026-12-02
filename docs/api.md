# OpenAPI and Swagger

[openapi.yaml](openapi.yaml) is the documentation source of truth for authentication,
browser auth, folders/import/workshop, materials, training/session/undo/recovery,
Mock/Deep Interview, concepts/profiles, library, statistics and operational routes.
It is maintained separately from handlers, without Swagger annotations.

Run `npm --prefix web ci` and `npm --prefix web run build`, or `make deploy-local`.
Open [Swagger UI](http://localhost:8080/swagger/) or [the contract](http://localhost:8080/openapi.yaml).
JavaScript, CSS and license are copied from pinned `swagger-ui-dist` into the
frontend build. Swagger uses fingerprinted local icons and the same CSP as
the app. Scripts, styles and fonts load from the application's origin.
The external validator and persisted authorization are disabled. Settings follow the
[Swagger configuration documentation](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/).

## JSON request bodies

Send one UTF-8 JSON object as `application/json`, with optional `charset=utf-8`.
JSON commands reject unknown keys, different spellings of documented keys,
duplicate keys at any depth, invalid Unicode and trailing content. The limits
are 8 KiB for credentials, 64 KiB for folder metadata and 512 KiB for other
ordinary JSON commands. Quick Import accepts up to 10 MiB, 32 levels of nesting
and 200,000 JSON tokens. Legacy folder file imports use the dedicated [multipart
contract](folder-import.md). WebAuthn proofs use their protocol-specific limits.
The request envelope accepts the fields for its ceremony. Signed client data
allows additional browser members under the [WebAuthn specification](https://www.w3.org/TR/webauthn-3/#dictdef-collectedclientdata).

Malformed input returns 400 `invalid_request`. Exceeding a byte limit returns
413 `request_too_large` even when the length is unknown before reading.
Unsupported content types, charsets or content encodings return 415
`unsupported_media_type`. Domain validation responses retain their own codes.

Interview profile writes require `expected_version`. Concept writes accept
`version` or `expected_version` and require both values to agree if supplied.
Use zero to create and the current response version to update. A stale revision
returns 409. The server determines the target from the route and the signed-in
account. Profile edits preserve stored seed provenance, including when an older
client sends back the full profile.

## HTTP boundary

The API accepts the configured `HTTP_PUBLIC_ORIGIN`. The local default accepts
loopback hosts. A configured HTTPS origin requires actual TLS at the server or
valid origin metadata from an explicitly trusted immediate proxy. The browser's
`Origin` header is checked against the accepted server origin.

Request targets are limited to 8 KiB and headers to 16 KiB. Routes accept only
their documented query parameters and reject repeated scalar values, invalid
encoding and parameters on routes that declare none. The API returns
400 `invalid_request`, 403 `invalid_origin`, 414 `request_target_too_long`
or 431 `request_headers_too_large` as applicable. API responses use
`Cache-Control: private, no-store`, including validation and authorization errors.

After reading headers, ordinary requests have five seconds to read the body and
produce a response. Folder file import and Quick Import have a 60-second
body-read budget and a five-minute request budget. Interview bank import has a
90-second request budget and keeps the five-second body-read budget. A shorter
parent context deadline still applies.

## Browser authentication

Set `AUTH_TRANSPORT=cookie` on schema 29 or later with an HTTPS `HTTP_PUBLIC_ORIGIN`.
Mount two separate hex-encoded keys of at least 32 bytes using
`AUTH_REFRESH_KEY_FILE` and `AUTH_CSRF_KEY_FILE`. Use a separate JWT signing key.
TLS termination requires explicitly trusted proxy addresses and the canonical
scheme and host forwarded by that proxy.

`GET /api/v1/auth/csrf` reports the configured transport. Supply one purpose
to obtain a same-origin proof for `X-CSRF-Token`. Login and registration use
one-use preauth proof valid for ten minutes. Protected writes use `write`.
Browser refresh and logout use proof bound to the refresh session. Reading
`/api/v1/auth/browser/session` checks the current access cookie and leaves the
refresh deadline unchanged. Browser credentials use Secure HttpOnly SameSite=Lax
cookies with path `/`. The configured cookie transport rejects the Authorization
header. When the refresh changes in a sibling tab, a concurrent refresh may
return 409 with `refresh_conflict`.

Existing environments use the `legacy` migration transport until explicitly
switched. In that transport, use `POST /api/v1/auth/register` or `/login`, then
select **Authorize** in Swagger with the returned access token. The legacy browser
refresh cookie is scoped to `/api/v1/auth/browser`. In tests, `cookie-local`
allows direct HTTP on a loopback address and uses local-only cookie names.

Password work shares two Argon2id slots per API process. Login and
registration return 503 `service_unavailable` when the slots are occupied.
An unknown account and a wrong password both return 401 `invalid_credentials`
after performing password work.

New passwords must have 15–128 Unicode code points after NFC normalization,
with a UTF-8 input limit of 1024 bytes. Both registration endpoints return
`invalid_password` for a length violation and `password_blocklisted` for
a whole value on the local list of commonly exposed passwords. Schema 34
records whether an account uses NFC at verification. Existing credentials
retain their original byte-exact behavior and remain eligible for sign-in.
Password matching remains case-sensitive.

IDs and expected versions must come from actual owned resources. Reuse
command IDs only for retries of the same uncertain command.

Access JWTs are bound to the current PostgreSQL session. Protected requests
return 401 for missing or revoked sessions, expired sessions, and blocked
accounts. Access JWTs issued before session binding require a new access token.
If the session lookup is unavailable, protected requests return 503 with
`service_unavailable`. Protected responses carry `Cache-Control: no-store`.
Folder, material, import, Interview and training writes recheck the session
inside the write transaction. If logout commits first, a write waiting on that
session returns 401 and rolls back.

`GET /api/v1/auth/capabilities` reports the current account's `authz_revision`
and role eligibility. On schema 30, the primary database supplies the roles
on every protected request. Earlier schemas report revision `0` and the base
eligibility list. `step_up_required` marks actions that require elevated
authentication. Acting on a resource requires the applicable feature, the
resource's access rules and any required elevation.

## Authenticated password change

Set `AUTH_PASSWORD_CHANGE_ENABLED=true` on schema 36 or later for the
same-origin cookie transport. The default is disabled. Production uses
HTTPS with `AUTH_TRANSPORT=cookie`. The existing `cookie-local` mode
supports isolated loopback checks. The option uses the existing cookie and
CSRF keys. The transport response advertises `password_change: true`.

`POST /api/v1/auth/browser/password-change` accepts a session-bound
`write` proof and JSON fields `current_password` and `new_password`.
Current password verification uses the account's existing input convention.
The new password uses the current selection rules and NFC. Elevated roles
require an unexpired WebAuthn confirmation in the same session and the
required number of usable factors. If confirmation is needed, the response
is 403 `password_change_requires_passkey`. If the recorded credential changes
during verification, retry with the current password after 409
`password_change_conflict`.

Success returns 204, advances the credential epoch, revokes all prior
sessions, clears the current browser cookies and records the exact initiating
session. The user signs in again explicitly. When a successful login uses a
legacy credential that does not meet the current policy, the sign-in
response includes `password_update_recommended: true` and the browser offers
a link to Settings → Общие. Only the successful sign-in response conveys
that recommendation.

## Password recovery codes

Set `AUTH_RECOVERY_CODES_ENABLED=true` on schema 35 or later to enable
same-origin cookie recovery. The default is disabled. Production uses
`AUTH_TRANSPORT=cookie` with HTTPS. The existing `cookie-local` mode allows
isolated loopback checks with synthetic accounts. Mount a separate
hex-encoded key of at least 32 bytes as `AUTH_RECOVERY_KEY_FILE`. The app
advertises availability as `password_recovery: true` in the transport
response from `GET /api/v1/auth/csrf`.

- `POST /api/v1/auth/browser/recovery-codes` uses the session-bound
  `write` proof and a JSON `password` field. An ordinary account receives
  eight codes once. Regeneration replaces the previous set. The response
  is private and may not be cached.
- `POST /api/v1/auth/browser/password-reset` uses a one-use CSRF proof for
  `password_reset` and JSON fields `code` and `new_password`. It returns
  204 after consuming the code, changing the password and ending previous
  sessions. Sign in separately with the new password. Invalid, used and
  replaced codes return `invalid_recovery_code`. Other codes in the same
  set remain usable once each.
- An account with a current elevated role cannot issue or use ordinary
  recovery codes. Use the reviewed operator procedure for lost privileged
  factors. [Operator recovery](migrations.md#privileged-passkey-recovery).

The browser shows code issuance in Settings → Общие and password reset
on the sign-in form when recovery is enabled. Codes and replacement passwords
stay out of browser storage and URL parameters.

## WebAuthn passkeys

`AUTH_PASSKEYS_ENABLED=true` exposes `/api/v1/auth/passkeys` on schema 33
with `AUTH_TRANSPORT=cookie` and a canonical HTTPS `HTTP_PUBLIC_ORIGIN`.
The flag defaults to false. Every write uses the current access cookie,
same-origin checks and the session-bound `X-CSRF-Token` for purpose `write`.
`GET /api/v1/auth/passkeys` returns the current session UUID, required factor
count and the account's credential IDs with timestamps and review status.

To register, request `/passkeys/enrollment/options` with the current password
and pass the options to the browser's WebAuthn creation API. Send the browser's
credential JSON to `/passkeys/enrollment/verify`. A password and fresh proof
from an existing key are required to add another key. For the first God key,
the operator approves the exact session offline before options are issued.
When a privileged account has lost all usable keys, the operator first
records [offline recovery](migrations.md#privileged-passkey-recovery) and
then approves a specific session from a new login. The reviewed session
uses the same enrollment endpoints.

`POST /passkeys/elevation/options` takes an empty body and initiates the
assertion. `/passkeys/elevation/verify` returns the expiry of the proof in that
session. Administrative operations additionally require two usable keys.
`DELETE /passkeys/credentials/{credential}` takes a base64url ID with no padding
and an empty body. It requires current elevation and preserves the required
factor count. Enrollment and revocation invalidate earlier proofs in all
sessions of the account. [API contract](openapi.yaml).

The spec documents request/response schemas, common errors, limits, filters and
optimistic concurrency. Dynamic material fields depend on folder configuration.
The import envelope and examples are described in [folder-import.md](folder-import.md).

Registered API requests share a token budget across routes. Guest auth requests
share a network budget. The signed actor and signed network budgets apply across
sessions. Signed cancellation, deletion and revocation routes have separate
admission limits. A rate rejection returns 429 `rate_limited` and `Retry-After`
in seconds. When the application has no request slot available for the route,
it returns 503 `service_unavailable` with `Retry-After`.
For a short 429 wait of one to three seconds, the app repeats the request once
with the same body and command ID. The retry stops if the request is aborted
or the browser session changes.

After migration 37, bearer and browser password login use the same persistent
failure budget for a normalized account and the trusted network prefix. The
fifth failure within 15 minutes starts a cooldown. Further failures increase
it up to 60 seconds. Unknown accounts follow the same budget. A verified
password can clear the account's failures, while network failures remain.
Attempts that end without a result are counted when their reservation expires.
Only keyed digests are stored. The keys expire after 24 hours of inactivity.

A valid refresh credential uses both an account and a session budget of
30 requests per minute, with an initial burst of five. Sessions of the same
account share its budget. A rejected request leaves the session unchanged.
Browser replay of an already used refresh credential still reaches reuse
handling under the coarse network limit.

With `ATLAS_CAPACITY_SNAPSHOT_FILE` configured, the API returns 503
`capacity_unavailable` with `Retry-After: 5` for ordinary writes when physical
capacity is low or when measurements are missing or over 30 seconds old. Read-only
operations and validated deletion, cancellation, and session revocation remain
available. Some training routes prepare and persist the next presentation, so
they can also return this error when called with GET.

With the resource registry active, a PostgreSQL lock timeout or an exhausted
concurrency retry can return 503 with `service_unavailable` and `Retry-After: 1`.
The attempt was rolled back. For a command with a receipt, retry with the same
command ID and payload.

A repeated command applies its effect at most once. Import and bulk receipts
preserve the recorded counts and include card references only while those cards
remain available in the result folder. A grade replay acknowledges the existing
learner event and removes unavailable resource references. Its current
presentation can be null when that presentation has lost access. A
current-session request can load the current training view. Other training
receipts return 404 when their saved presentation or source is unavailable.

`make openapi-check` validates structure, references, unique operation IDs and path
parameters. It is included in `frontend-check` and CI. Strict integration compares
every registered Gin route/method to the spec in both directions. Playwright opens
Swagger under CSP and executes `/live`. Documentation validation does not replace
runtime validation: update schemas and examples whenever DTOs change.
