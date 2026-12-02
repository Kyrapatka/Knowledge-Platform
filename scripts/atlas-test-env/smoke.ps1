param(
    [string]$Grep,
    [ValidateNotNullOrEmpty()][string]$Spec = 'mvp.spec.ts',
    [switch]$RequireApiEvidence,
    [switch]$Interactive,
    [switch]$ResourceRegistry,
    [switch]$CookieAuth,
    [switch]$BrowserMatrix
)

$ErrorActionPreference = 'Stop'
if ($CookieAuth) { $ResourceRegistry = $true }
$authVariables = 'AUTH_TRANSPORT', 'AUTH_REFRESH_KEY_FILE', 'AUTH_CSRF_KEY_FILE', 'HTTP_PUBLIC_ORIGIN', 'HTTP_TRUSTED_PROXIES', 'ATLAS_SMOKE_BROWSER_MATRIX', 'ATLAS_CAPACITY_SNAPSHOT_FILE'
$previousAuthEnvironment = @{}
foreach ($name in $authVariables) { $previousAuthEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Run this script with PowerShell 7 (pwsh).' }
$repo = (Resolve-Path "$PSScriptRoot/../..").Path
$browserCLI = "$repo/tmp/atlas-playwright-cli/node_modules/@playwright/cli/playwright-cli.js"
if ($Interactive) {
    if ($PSBoundParameters.ContainsKey('Spec') -or $PSBoundParameters.ContainsKey('Grep') -or $RequireApiEvidence -or $BrowserMatrix) {
        throw '-Interactive starts an inspection session. Run spec selection separately.'
    }
    $cliManifest = Split-Path -Parent $browserCLI
    if (-not (Test-Path -LiteralPath $browserCLI -PathType Leaf) -or
        (Get-Content -Raw -LiteralPath "$cliManifest/package.json" | ConvertFrom-Json).version -ne '0.1.25') {
        throw 'Install the pinned Playwright CLI as documented in docs/ci.md.'
    }
} else {
    $defaultScenario = -not $PSBoundParameters.ContainsKey('Spec') -and -not $PSBoundParameters.ContainsKey('Grep')
    if ($defaultScenario) { $Grep = 'desktop: real auth' }
    $testsRoot = [IO.Path]::GetFullPath("$repo/web/tests")
    $testsPrefix = $testsRoot + [IO.Path]::DirectorySeparatorChar
    $specPath = [IO.Path]::GetFullPath($Spec, $testsRoot)
    if ([IO.Path]::IsPathRooted($Spec) -or
        -not $specPath.StartsWith($testsPrefix, [StringComparison]::OrdinalIgnoreCase) -or
        -not $specPath.EndsWith('.spec.ts', [StringComparison]::Ordinal) -or
        -not (Test-Path -LiteralPath $specPath -PathType Leaf)) {
        throw 'Spec must be an existing .spec.ts file relative to web/tests.'
    }
    $specFile = [IO.Path]::GetRelativePath($testsRoot, $specPath).Replace('\', '/')
    $playwrightArgs = @('test', ('/tests/' + [regex]::Escape($specFile) + '$'), '--trace', 'on')
    if ($Grep) { $playwrightArgs += @('--grep', $Grep) }
}

$pg = if ($env:ATLAS_SMOKE_PG_BIN) { $env:ATLAS_SMOKE_PG_BIN } else { 'C:/Program Files/PostgreSQL/17/bin' }
foreach ($command in 'initdb.exe', 'pg_ctl.exe') {
    if (-not (Test-Path -LiteralPath "$pg/$command" -PathType Leaf)) {
        throw 'Install local PostgreSQL tools or set ATLAS_SMOKE_PG_BIN to their bin directory.'
    }
}

function Invoke-Checked($Command, $Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}

function Get-LoopbackPort {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try { $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}

function Invoke-InteractiveBrowserRun($Work, $Artifacts) {
    $origin = $env:ATLAS_SMOKE_MANAGED_URL
    $session = Split-Path -Leaf $Artifacts
    $browserDirectory = "$Artifacts/browser"
    $browserCache = "$browserDirectory/runtime"
    $serverLog = "$Artifacts/api.log"
    $stopFile = "$browserDirectory/stop"
    $config = "$browserDirectory/cli.config.json"
    [void][IO.Directory]::CreateDirectory($browserDirectory)
    @{
        browser = @{
            browserName = 'chromium'
            isolated = $true
            launchOptions = @{ channel = 'msedge'; chromiumSandbox = $true }
        }
        network = @{ allowedOrigins = @($origin) }
        outputDir = $browserDirectory
    } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $config

    $api = Start-Process -FilePath "$Work/atlas-smoke-api.exe" -WorkingDirectory $Work -WindowStyle Hidden `
        -RedirectStandardError $serverLog -RedirectStandardOutput "$Artifacts/api-stdout.log" -PassThru
    try {
        $ready = $false
        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        while (-not $api.HasExited -and [DateTime]::UtcNow -lt $deadline) {
            try {
                $probe = Invoke-WebRequest "$origin/ready" -TimeoutSec 2
                $id = $probe.Headers['X-Request-ID'] | Select-Object -First 1
                if ($id -and (Select-String -LiteralPath $serverLog -SimpleMatch $id -Quiet)) {
                    $ready = $true
                    break
                }
            } catch { }
            Start-Sleep -Milliseconds 250
        }
        if (-not $ready) { throw 'The new API did not answer /ready. Check api.log.' }

        Invoke-Checked node @("$Work/web/scripts/atlas-served-assets.mjs", $origin)
        Copy-Item -LiteralPath "$Work/docs/atlas-migration/fidelity/served-assets.json" -Destination "$Artifacts/served-assets.json"
        [pscustomobject]@{
            origin = $origin
            session = $session
            browserDirectory = $browserDirectory
            browserCache = $browserCache
            cli = $browserCLI
            config = $config
            apiLog = $serverLog
            stopFile = $stopFile
        } | ConvertTo-Json | Set-Content -LiteralPath "$Artifacts/session.json"
        Write-Host "Interactive session: $Artifacts/session.json"
        $deadline = [DateTime]::UtcNow.AddMinutes(30)
        while (-not (Test-Path -LiteralPath $stopFile) -and [DateTime]::UtcNow -lt $deadline) {
            if ($api.HasExited) { throw 'The interactive API exited. Check api.log.' }
            Start-Sleep -Milliseconds 500
        }
    } finally {
        try {
            $previousLocalAppData = $env:LOCALAPPDATA
            $env:LOCALAPPDATA = $browserCache
            Push-Location $browserDirectory
            try {
                Invoke-Checked node @($browserCLI, "-s=$session", 'close')
                if ([IO.Directory]::Exists($browserCache)) {
                    $cacheDirectory = Get-Item -LiteralPath $browserCache
                    if ($cacheDirectory.Parent.FullName -ne (Get-Item -LiteralPath $browserDirectory).FullName -or
                        $cacheDirectory.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
                        throw 'Unexpected browser runtime directory.'
                    }
                    [IO.Directory]::Delete($browserCache, $true)
                }
            } finally {
                Pop-Location
                $env:LOCALAPPDATA = $previousLocalAppData
            }
        } finally {
            if (-not $api.HasExited) { $api.Kill() }
            $api.WaitForExit()
            $api.Dispose()
        }
    }
}

function Confirm-SmokeEvidence($Work, $Artifacts) {
    $assets = Get-Content -Raw -LiteralPath "$Work/docs/atlas-migration/fidelity/served-assets.json" | ConvertFrom-Json
    if (-not $assets.records.Count -or $assets.records.match -contains $false) { throw 'Served assets were not verified.' }

    $requestStatuses = @{}
    foreach ($file in Get-ChildItem -LiteralPath "$Work/web/test-results" -Filter trace.zip -Recurse -File) {
        $zip = [IO.Compression.ZipFile]::OpenRead($file.FullName)
        try {
            foreach ($entry in $zip.Entries | Where-Object Name -Like '*.network') {
                $reader = [IO.StreamReader]::new($entry.Open())
                try {
                    while ($null -ne ($line = $reader.ReadLine())) {
                        $snapshot = ($line | ConvertFrom-Json).snapshot
                        if ($snapshot.request.url -like "$env:ATLAS_SMOKE_MANAGED_URL/api/*" -and
                            $snapshot.response.status -gt 0) {
                            foreach ($header in $snapshot.response.headers | Where-Object name -EQ X-Request-ID) {
                                $requestStatuses[$header.value] = $snapshot.response.status
                            }
                        }
                    }
                } finally { $reader.Dispose() }
            }
        } finally { $zip.Dispose() }
    }

    $matchedRequests = @(foreach ($line in Get-Content -LiteralPath "$Artifacts/playwright.log") {
        $jsonStart = $line.IndexOf('{"time":')
        if ($jsonStart -lt 0) { continue }
        $record = $line.Substring($jsonStart) | ConvertFrom-Json -ErrorAction SilentlyContinue
        if ($record.request_id -and $record.status -eq $requestStatuses[$record.request_id]) {
            [pscustomobject]@{ request_id = $record.request_id; method = $record.method; route = $record.route; status = $record.status }
        }
    })
    [pscustomobject]@{
        origin = $env:ATLAS_SMOKE_MANAGED_URL
        spec = $specFile
        grep = $Grep
        resource_registry = [bool]$ResourceRegistry
        cookie_auth = [bool]$CookieAuth
        assets = $assets.records
        requests = $matchedRequests
    } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$Artifacts/evidence.json"
    Write-Host "Verified $($assets.records.Count) served JS/CSS assets and $($matchedRequests.Count) browser request ID(s)."
    if (($defaultScenario -or $RequireApiEvidence) -and -not $matchedRequests) {
        throw 'No browser API request matched the server log.'
    }
}

$artifacts = New-Item -ItemType Directory -Path "$repo/tmp/atlas-smoke-$([guid]::NewGuid().ToString('N'))"
$work = New-Item -ItemType Directory -Path "$($artifacts.FullName)/work"
$artifacts = $artifacts.FullName
$work = $work.FullName
Write-Host "Smoke artifacts: $artifacts"
$pgStarted = $false
$adminURL = $null
$envFile = "$work/tmp/atlas-test-env.json"
$apiPort = $null
Push-Location $repo
try {
    $files = git -c core.quotePath=false ls-files --cached --others --exclude-standard --deduplicate -- web docs/openapi.yaml migrations
    if ($LASTEXITCODE -ne 0) { throw 'Could not list the sources for the smoke workspace.' }
    foreach ($path in $files) {
        if ($path -notmatch '(^|/)\.env(\.|$)' -and (Test-Path -LiteralPath $path -PathType Leaf)) {
            $dest = Join-Path $work $path
            [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
            Copy-Item -LiteralPath $path -Destination $dest
        }
    }
    [void][IO.Directory]::CreateDirectory("$work/docs/atlas-migration/fidelity")
    [IO.File]::WriteAllText("$work/web/atlas-smoke-assets.mjs", @'
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export default function () {
  execFileSync(process.execPath, [
    "web/scripts/atlas-served-assets.mjs",
    process.env.ATLAS_SMOKE_MANAGED_URL,
  ], { cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "inherit" });
}
'@)
    Invoke-Checked go @('build', '-o', "$work/atlas-smoke-api.exe", './cmd/api')
    Invoke-Checked go @('build', '-o', "$work/migrate.exe", './cmd/migrate')
    Invoke-Checked go @('build', '-o', "$work/atlas-test-env.exe", './scripts/atlas-test-env')
    Invoke-Checked npm.cmd @('--prefix', "$work/web", 'ci', '--prefer-offline', '--no-audit', '--no-fund')
    Invoke-Checked npm.cmd @('--prefix', "$work/web", 'run', 'build')

    $password = [guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText("$work/pg-password", $password)
    Invoke-Checked "$pg/initdb.exe" @('-D', "$work/pgdata", '-U', 'atlas_smoke', '--encoding=UTF8', '--locale=C', '--auth=scram-sha-256', "--pwfile=$work/pg-password")
    [IO.File]::Delete("$work/pg-password")
    $pgPort = Get-LoopbackPort
    Invoke-Checked "$pg/pg_ctl.exe" @('-D', "$work/pgdata", '-l', "$artifacts/postgres.log", '-o', "-h 127.0.0.1 -p $pgPort", '-w', 'start')
    $pgStarted = $true
    $adminURL = "postgres://atlas_smoke:$password@127.0.0.1:$pgPort/postgres?sslmode=disable"
    $env:DATABASE_URL = $adminURL
    Push-Location $work
    try {
        Invoke-Checked "$work/atlas-test-env.exe" @()
        $qa = Get-Content -LiteralPath $envFile -Raw | ConvertFrom-Json
        $env:DATABASE_URL = $qa.DATABASE_URL
        $env:TEST_DATABASE_URL = $qa.TEST_DATABASE_URL
        $env:TRAINING_TEST_DATABASE_URL = $qa.TRAINING_TEST_DATABASE_URL
        $env:ANALYTICS_ENABLED = 'false'
        $env:OBSERVABILITY_E2E = 'false'
        $env:ATLAS_ROLLBACK_URL = $null
        $env:ATLAS_QA_ACCOUNT_FILE = $null
        $env:JWT_SECRET = $qa.JWT_SECRET
        $env:LOG_FORMAT = 'json'
        $env:LOG_LEVEL = 'info'
        $env:GIN_MODE = 'release'
        $env:AUTH_REGISTER_LIMIT = '1000'
        $env:AUTH_LOGIN_LIMIT = '1000'
        $env:AUTH_REFRESH_LIMIT = '1000'
        $env:PLAYWRIGHT_CHANNEL = 'msedge'
        if ($BrowserMatrix) { $env:ATLAS_SMOKE_BROWSER_MATRIX = '1' } else { $env:ATLAS_SMOKE_BROWSER_MATRIX = $null }
        $env:NO_COLOR = '1'
        $apiPort = Get-LoopbackPort
        $env:HTTP_ADDRESS = "127.0.0.1:$apiPort"
        $env:ATLAS_SMOKE_MANAGED_URL = "http://$env:HTTP_ADDRESS"
        $env:E2E_BASE_URL = $env:ATLAS_SMOKE_MANAGED_URL
        $env:AUTH_TRANSPORT = 'legacy'
        $env:ATLAS_CAPACITY_SNAPSHOT_FILE = $null
        $env:HTTP_PUBLIC_ORIGIN = $null
        $env:HTTP_TRUSTED_PROXIES = $null
        if ($CookieAuth) {
            $env:AUTH_TRANSPORT = 'cookie-local'
            $env:HTTP_PUBLIC_ORIGIN = $env:ATLAS_SMOKE_MANAGED_URL
            $env:AUTH_REFRESH_KEY_FILE = "$work/refresh-key"
            $env:AUTH_CSRF_KEY_FILE = "$work/csrf-key"
            foreach ($file in $env:AUTH_REFRESH_KEY_FILE, $env:AUTH_CSRF_KEY_FILE) {
                [IO.File]::WriteAllText($file, [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))
            }
        }
        Invoke-Checked "$work/migrate.exe" @('up')
        if ($ResourceRegistry) {
            Invoke-Checked "$work/migrate.exe" @('resource-switch')
            Invoke-Checked "$work/migrate.exe" @('up')
            Invoke-Checked "$work/migrate.exe" @('verify')
        }
        if ($Interactive) {
            Invoke-InteractiveBrowserRun $work $artifacts
        } else {
            Push-Location "$work/web"
            try {
                & node "./node_modules/@playwright/test/cli.js" @playwrightArgs *> "$artifacts/playwright.log"
                $result = $LASTEXITCODE
            } finally { Pop-Location }
            Get-Content -LiteralPath "$artifacts/playwright.log" -Tail 14
            if ($result -ne 0) { throw "Playwright failed (exit $result)." }
            Confirm-SmokeEvidence $work $artifacts
        }
    } finally {
        try {
            if (Test-Path -LiteralPath $envFile) {
                $env:DATABASE_URL = $adminURL
                Invoke-Checked "$work/atlas-test-env.exe" @('drop')
            }
        } finally { Pop-Location }
    }
} finally {
    try {
        if ($pgStarted -or (Test-Path -LiteralPath "$work/pgdata/postmaster.pid")) {
            Invoke-Checked "$pg/pg_ctl.exe" @('-D', "$work/pgdata", '-m', 'fast', '-w', 'stop')
        }
        $apiStillListening = $false
        if ($apiPort) {
            $probe = [Net.Sockets.TcpClient]::new()
            try {
                try { $probe.Connect([Net.IPAddress]::Loopback, $apiPort) } catch [Net.Sockets.SocketException] {}
                $apiStillListening = $probe.Connected
            } finally { $probe.Dispose() }
        }
        if ((Split-Path -Parent $work) -ne $artifacts -or (Get-Item -LiteralPath $work).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
            throw 'Unexpected smoke workspace path.'
        }
        try {
            if (Test-Path -LiteralPath "$work/web/test-results") {
                Copy-Item -LiteralPath "$work/web/test-results" -Destination $artifacts -Recurse
            }
        } finally { [IO.Directory]::Delete($work, $true) }
        if ($apiStillListening) { throw "A listener remains on smoke port $apiPort. No external process was stopped." }
        Write-Host 'Private database, API process and working copy cleaned up.'
    } finally {
        foreach ($name in $authVariables) {
            [Environment]::SetEnvironmentVariable($name, $previousAuthEnvironment[$name], 'Process')
        }
        Pop-Location
    }
}
