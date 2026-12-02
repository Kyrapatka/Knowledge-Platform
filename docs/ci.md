# Continuous integration

`.github/workflows/ci.yml` runs on push and pull request, with read-only repository
permissions, Go/npm caches and cancellation of older runs for the same ref.

| Job | Checks |
| --- | --- |
| backend | Go from go.mod, nonmutating fmt-check, vet, test, race |
| frontend | Node 22, npm ci, Quick Import tests, TypeScript, Prettier, OpenAPI, production build |
| integration | PostgreSQL 16; both DB variables, strict runner without skipped tests, migration smoke |
| e2e | After other jobs; dedicated PostgreSQL 16, migrations, built UI, API, /ready, managed Chromium, application Playwright tests |
| immutable build candidate | Only a push to the repository default branch after e2e. Exports an OCI archive, BuildKit provenance and SBOM attestations, SHA and migration checksums. No deployment or registry push. |

The candidate archive is a staging input. A separate, approved release verifies
the same digest, the migration and restore evidence, compatibility and signing.
The packaged image starts the API only after a read-only schema version and
checksum check. The runtime database role needs SELECT on the migration tables.
The developer Compose service explicitly applies local migrations before
launching the API. [OCI exporter](https://docs.docker.com/build/exporters/oci-docker/).

The backend job has no DB; ordinary Go tests may skip DB suites there. The strict
integration job runs them against real isolated schemas and fails on any skip.
Migration smoke applies all up migrations in a fresh schema and checks down/up
only for the version explicitly allowed by the runner. Rollback safety on a
populated database requires separate evidence.

## Choose a check

| Change | Start with | Extend when needed |
| --- | --- | --- |
| Go package | `go test ./path/to/package` and `make fmt-check` | `make check` runs formatting verification, vet, Go tests and race checks. Ordinary Go tests may skip PostgreSQL suites. |
| Frontend or OpenAPI | `make frontend-check` or `make openapi-check` for the spec alone | Run the affected Playwright scenario for a UI behaviour change. |
| Quick Import parser, review model or draft storage | `npm --prefix web run test:quick-import` | Use Playwright or strict PostgreSQL integration for changes to a real import. |
| SQL, persistence or migrations | `make test-integration` with both test database URLs | `make migrate-test` uses `TRAINING_TEST_DATABASE_URL` for an isolated schema. See [migration checks](migrations.md#safe-smoke-and-strict-tests). |
| Broader pre-merge check | `make test-all` with test DB URLs and a running test API | Run the Quick Import tests separately to cover what frontend CI adds. |

`make test-all` runs `check`, `test-integration`, `migrate-test`, `frontend-check`
and `test-e2e` in order. It uses an already running API for Playwright.

### Physical capacity verification

`ATLAS_CAPACITY_SNAPSHOT_FILE` enables physical write admission for the API.
Set it to an absolute path on a local filesystem. The API reads a snapshot
every five seconds from a path writable only by the trusted storage monitor.
Publish updates by atomic file replacement and grant the API read access.
Report real filesystem totals and bytes available to the service on the volumes
that hold PostgreSQL data, WAL and temporary imports. When PostgreSQL data and
WAL share a volume, report that volume in both fields. The API's filesystem can
be on a different host or mount than PostgreSQL storage.

```json
{
  "observed_at": "2026-12-02T05:00:00Z",
  "database": { "total_bytes": 107374182400, "available_bytes": 64424509440 },
  "wal": { "total_bytes": 107374182400, "available_bytes": 64424509440 },
  "temporary": { "total_bytes": 10737418240, "available_bytes": 6442450944 }
}
```

Use the timestamp of the original measurement and replace it with each new
sample. The monitor retains a `pending_hold` with `since` and `mode`
(`growth_paused` or `critical_only`) after recording pressure so an API restart
inherits the hold. After at least two minutes of continuously safe samples,
publish `recovery` with `at` and the `audit_id` issued by the operator's recovery
record. The API checks the observation interval and the timestamp of the review.

The focused PostgreSQL test `TestPhysicalCapacityBlocksGrowthAndKeepsReadsAndLogout`
uses a synthetic WAL sample and checks persisted state after growth rejection
and logout. Capacity measurements and publisher trust must be verified for the
deployment before relying on this gate.

## Browser checks

E2E uses only disposable test credentials and raises auth limits on that dedicated
instance. Failure reports, traces, screenshots and API logs are retained for seven
days. API shutdown runs even after failure. Browser installation follows
[Playwright CI guidance](https://playwright.dev/docs/ci). Locally Edge remains the
default; `CI=true` selects managed Chromium unless PLAYWRIGHT_CHANNEL overrides it.

For a focused local browser run, point `E2E_BASE_URL` at an already running
test API with a built frontend and migrated disposable database. Run
`npm --prefix web run test:e2e -- mvp.spec.ts --grep "desktop: real auth"`.
The [README](../README.md#verification) covers the local prerequisites and
database variables. On Windows, use `npm.cmd` if needed.

### Isolated browser smoke on Windows

Run from the repository root in a new PowerShell process. With no selector, the
runner still runs the desktop MVP scenario. Use `-Spec` for a file under
`web/tests` and `-Grep` for a Playwright title regex. A spec with no title filter
runs the entire file. Each scenario controls its viewport and input emulation.

```powershell
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -Spec library-copy.spec.ts
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -Spec mvp.spec.ts -Grep "mobile: formula exercise" -RequireApiEvidence
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -ResourceRegistry -RequireApiEvidence
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -CookieAuth -Spec cookie-auth.spec.ts -RequireApiEvidence
```

For the CSP and Markdown regression, install the browser engines from the
pinned Playwright package and select the browser matrix.

```powershell
node web/node_modules/@playwright/test/cli.js install chromium firefox webkit
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -ResourceRegistry -BrowserMatrix -Spec atlas-content-security.spec.ts -RequireApiEvidence
```

The matrix runs Chromium, Firefox and WebKit against the same isolated
application with a 390×844 touch viewport. The frontend check also scans the
application source for prohibited HTML and evaluation sinks.

This path requires PowerShell 7, Go, Node/npm, Microsoft Edge and the PostgreSQL
server tools. It checks the standard PostgreSQL 17 install location. Set
`ATLAS_SMOKE_PG_BIN` to the PostgreSQL `bin` directory for another installation.
The active permission profile must allow the tools and their child processes to
start, write the run directory under `tmp/` and their build caches, and bind and
connect to loopback ports. Go and npm may need network access to fetch locked
dependencies on the first run.

The command builds from the current working tree in a private run directory.
It starts a new PostgreSQL cluster on loopback, provisions a disposable database
with `atlas-test-env`, and applies migrations there. Playwright starts the newly
built API on a separate loopback port, waits for `/ready`, and rejects an existing
server on that endpoint. The normal Playwright command and GitHub workflow still
use their existing API setup.

The runner uses the disposable database for application and test database URLs.
Select `-ResourceRegistry` to apply maintenance migration 28 and then apply and
verify the latest automatic migrations on the disposable database.
`-CookieAuth` includes that path and configures direct loopback HTTP with fresh
test keys held in the disposable working copy.
It disables observability and rollback opt-ins that target separate services,
ignores any external capacity snapshot, and clears the account-file override so
the test provisions its own account.

To exercise password recovery, run the same runner with
`-CookieAuth -Spec password-recovery.spec.ts -RequireApiEvidence`. Set
`AUTH_RECOVERY_CODES_ENABLED=true` and point `AUTH_RECOVERY_KEY_FILE` at a
fresh absolute-path test key file for that process. The key must be
hex-encoded and distinct from the authentication keys generated by the
runner. [Recovery configuration](api.md#password-recovery-codes).

For authenticated password change, set `AUTH_PASSWORD_CHANGE_ENABLED=true`
and use `-CookieAuth -Spec password-change.spec.ts -RequireApiEvidence`.
The isolated runner seeds a legacy fixture only in its own disposable
database, then uses the actual login response to verify the recommendation.
[Password change configuration](api.md#authenticated-password-change).

The runner verifies served JS/CSS hashes against the fresh build and matches
same-origin browser API responses to JSON logs by `X-Request-ID` and HTTP status.
Use `-RequireApiEvidence` when the selected scenario must produce a match.
The default desktop scenario already requires one.

The command prints a run directory under `tmp/atlas-smoke-*`. It retains
`playwright.log` (with API JSON logs), `postgres.log`, and Playwright
`test-results/`, including screenshots and traces produced on pass or fail.
`evidence.json` records the selector, asset hashes and matching requests after
Playwright passes. Keep raw artifacts local. Playwright stops its API and the
script drops the test database, stops its PostgreSQL cluster and discards the
temporary build directory.

### Interactive browser session on Windows

The interactive mode uses the same disposable PostgreSQL cluster, migrations,
frontend build and API logs as the automated smoke. It also checks the API
readiness response against its own log and verifies served JS/CSS hashes. Install
the tested Microsoft Playwright CLI version from the repository root:

```powershell
npm.cmd install --prefix tmp/atlas-playwright-cli --save-exact --no-audit --no-fund @playwright/cli@0.1.25
node tmp/atlas-playwright-cli/node_modules/@playwright/cli/playwright-cli.js --version
pwsh -NoProfile -File scripts/atlas-test-env/smoke.ps1 -Interactive
```

The CLI installation uses Node 20 or newer and stays in ignored `tmp/`. It has
its own dependencies. The existing Playwright test runner uses its original lockfile.
The final command stays active. For agent use, start it as an ongoing command,
wait for the printed `session.json` path, then use another shell for browser
commands. In that shell, load the printed file and stay in its browser directory
for all CLI commands. A separate Codex session can use that directory as its
working directory with the existing sandbox policy:

```powershell
$run = Get-Content -Raw -LiteralPath '<printed session.json path>' | ConvertFrom-Json
Set-Location -LiteralPath $run.browserDirectory
$env:LOCALAPPDATA = $run.browserCache
node $run.cli "-s=$($run.session)" open $run.origin --config $run.config
node $run.cli "-s=$($run.session)" snapshot
node $run.cli "-s=$($run.session)" resize 390 844
node $run.cli "-s=$($run.session)" screenshot --filename=mobile.png
node $run.cli "-s=$($run.session)" console error --all
node $run.cli "-s=$($run.session)" requests --all
```

Use current refs from `snapshot` with `click`, `fill`, `hover` and `drag`.
For scrolling, move the pointer over the target with `mousemove` and use
`mousewheel`. Navigate with `goto`, `go-back` or `reload`. Use
`resize 1440 1000` for the desktop viewport. For touch emulation, close the
browser and open its named session with the same config and `--mobile`.
Use synthetic accounts and data. The generated config restricts browser
requests to the test origin, enables the Chromium sandbox and uses an isolated
profile. The dedicated command shell points the CLI's Windows runtime state
into the writable run directory. Use the same directory, runtime path, session
name and generated config for browser launches.

When assessing a materially changed Windows execution profile, check CLI `open`
and a follow-up `snapshot` on `about:blank` in a fresh named session before
starting Atlas or PostgreSQL. On the known restricted profile,
Windows named pipes worked across commands, but Edge exited during `open` after
its GPU subprocess failed with `0xC0000022`. Playwright CLI reported
`Session closed`. For routine UI work, use the verified interactive runner in
an approved project session that can launch its isolated browser. Use the normal
approval flow if additional access is required. Revisit the known failure when
the environment changes or new evidence points to a different cause.
[Restricted-profile diagnostics](harness-audit.md#диагностика-новой-ограниченной-сессии-codex).

Use `requests --all` and `response-headers <index>` to get the `X-Request-ID`
for a response. Search the API JSON log for that ID:

```powershell
Select-String -LiteralPath $run.apiLog -SimpleMatch '<X-Request-ID>'
```

Finish by creating the exact stop marker from the manifest:

```powershell
New-Item -ItemType File -Path $run.stopFile -Force
```

Wait for the runner's cleanup message. The marker or the 30-minute session limit
closes the named browser and cleans up that API, PostgreSQL cluster, database and
working copy. Screenshots, snapshots and logs under the run directory remain
local. To verify a fix, stop the session and start a fresh one from the edited
tree for a new build and database. See the [official CLI command reference](https://github.com/microsoft/playwright-cli#commands)
or the pinned CLI's `--help` for command details.

For a UI change, exercise the affected user flow in the approved interactive
environment and record the observed result. When a defect is reproducible,
consider a deterministic regression test that fails for the defective behavior
and passes with the fix.

#### Windows sandbox prerequisite

On the affected Windows checkout, the Codex sandbox helper returned
`helper_unknown_error: setup refresh had errors` before PowerShell could start.
The local sandbox log identified Windows error 5 when the helper tried to open
the repository's `.agents` directory with `READ_CONTROL | WRITE_DAC` to apply
a deny ACE. The log does not identify which Windows ACL or policy caused the
denial. Have the checkout owner or administrator review the folder's ownership,
ACL and managed policy under the approved sandbox profile. Verify that a simple
read-only command starts in the checkout before retrying the smoke. Follow the
[Windows sandbox guide](https://learn.chatgpt.com/docs/windows/windows-sandbox)
for managed setup. The runner applies its existing application-level isolation
without changing the Codex profile or Windows ACLs.

Observability E2E remains opt-in via OBSERVABILITY_E2E=true and is excluded from
ordinary CI. There is no remote deployment, publishing or production secret use.
Local equivalents do not certify GitHub-hosted runs; inspect jobs after pushing.
