<#
.SYNOPSIS
    Builds the Personal Developer Portfolio on Windows and deploys pure-JS artifacts
    to Termux on Realme GT Neo 3 (Android 14 / ARM64) via ADB while preserving native
    Android ARM64 backend dependencies.

.DESCRIPTION
    Implements the cross-platform Windows -> Termux deployment workflow:
      1. Builds @portfolio/shared, @portfolio/api, and @portfolio/web (Next.js standalone)
         on Windows (unless -SkipBuild is specified).
      2. Stages a two-part pure-JS bundle (manifests/ + runtime-artifacts/) excluding
         root/API Windows node_modules and excluding platform-specific Next.js standalone
         packages (sharp, @img, @next/swc-*, @next/safe-image-optimization*).
      3. Enforces a fail-fast security & binary-hygiene gate ensuring zero native binaries
         (*.node, *.dll, *.exe, *.so, *.dylib, *.wasm, *.pdb), zero Windows/MSVC packages,
         and zero secrets (.env, *.key, *.pem) are packaged.
      4. Creates a GNU tar .tar.gz archive with SHA-256 verification.
      5. Performs read-only live ADB/Termux preflight checks against the connected phone
         (Node/npm ARM64 ABI, free space, ~/portfolio layout, config/.env chmod 600 check
         without reading values, service status, and native ARM64 dependency preservation status).
      6. Transfers the archive binary-safely via `adb push` + `run-as com.termux` pipe,
         verifies SHA-256 on the phone, preserves existing native Android ARM64 backend
         node_modules when manifests/lockfile are unchanged and @node-rs/argon2 passes
         verification (or installs natively via `npm ci --omit=dev --workspace=@portfolio/api
         --workspace=@portfolio/shared`), atomically swaps pure-JS artifacts, and runs
         post-deploy Android ARM64 runtime verification.

    Never overwrites ~/portfolio/config/.env, ~/portfolio/data/media, ~/portfolio/data/logs,
    PostgreSQL data, or Nginx configuration.

.PARAMETER DeviceSerial
    Target Android ADB device serial (e.g., RCFU5L7D6LNF6LKB). Optional when exactly one
    authorized device is connected; required when multiple devices are attached.

.PARAMETER RemoteHome
    Termux home directory on the phone. Defaults to /data/data/com.termux/files/home.

.PARAMETER SkipBuild
    Skip running `npm run build` and stage from existing local build outputs.

.PARAMETER DryRun
    Execute local build, staging, binary-hygiene verification, archive packaging, and
    read-only live Termux preflight checks, then exit without modifying the phone.

.PARAMETER PackageOnly
    Execute local build, staging, binary-hygiene verification, and archive packaging
    locally without requiring an attached ADB device. Keeps the generated archive.

.PARAMETER ForceReinstallDeps
    Force native Termux `npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared`
    even when manifests/lockfile match and existing ARM64 backend dependencies pass checks.

.PARAMETER RestartServices
    Stop running portfolio services via ~/portfolio.sh stop before swapping artifacts
    and start them via ~/portfolio.sh start after post-deploy verification succeeds.

.PARAMETER SyncControllerScript
    Opt-in: synchronize scripts/deployment/portfolio.sh to ~/portfolio.sh (LF-normalized,
    syntax-checked with `bash -n`, chmod 755). Disabled by default to preserve existing
    phone controller configuration unless explicitly requested.

.PARAMETER KeepStage
    Keep the temporary local staging folder and .tar.gz archive after script completion.

.PARAMETER StageRoot
    Optional parent directory for local deployment staging (defaults to
    <repo>/.local-data/deploy-staging).

.EXAMPLE
    .\scripts\deployment\deploy-to-phone.ps1 -DryRun

.EXAMPLE
    .\scripts\deployment\deploy-to-phone.ps1 -DeviceSerial RCFU5L7D6LNF6LKB

.EXAMPLE
    .\scripts\deployment\deploy-to-phone.ps1 -DeviceSerial RCFU5L7D6LNF6LKB -RestartServices

.EXAMPLE
    .\scripts\deployment\deploy-to-phone.ps1 -PackageOnly -SkipBuild
#>

[CmdletBinding()]
param(
    [string]$DeviceSerial = "",
    [string]$RemoteHome = "/data/data/com.termux/files/home",
    [switch]$SkipBuild,
    [switch]$DryRun,
    [switch]$PackageOnly,
    [switch]$ForceReinstallDeps,
    [switch]$RestartServices,
    [switch]$SyncControllerScript,
    [switch]$KeepStage,
    [string]$StageRoot = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# ------------------------------------------------------------------------------
# Logging Helpers
# ------------------------------------------------------------------------------

function Write-Phase {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host ""
    Write-Host "== $Message ==" -ForegroundColor Cyan
}

function Write-Info {
    param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Message)
    if ([string]::IsNullOrWhiteSpace($Message)) {
        return
    }
    Write-Host "  [INFO] $Message" -ForegroundColor Gray
}

function Write-Pass {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "  [OK]   $Message" -ForegroundColor Green
}

function Write-WarnLine {
    param([Parameter(Mandatory = $true)][string]$Message)
    Write-Host "  [WARN] $Message" -ForegroundColor Yellow
}

function Assert-CommandExists {
    param([Parameter(Mandatory = $true)][string]$Name)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command '$Name' was not found on PATH."
    }
}

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$ArgumentList,
        [string]$WorkingDirectory = ""
    )

    $previousLocation = Get-Location
    $previousEap = $ErrorActionPreference
    try {
        if (-not [string]::IsNullOrWhiteSpace($WorkingDirectory)) {
            Set-Location -LiteralPath $WorkingDirectory
        }
        # In Windows PowerShell 5.1, stderr output from native tools (npm/adb/tar) throws
        # a terminating error under $ErrorActionPreference='Stop'. Capture exit code explicitly.
        $ErrorActionPreference = "Continue"
        & $FilePath @ArgumentList
        if ($LASTEXITCODE -ne 0) {
            throw "Command failed with exit code ${LASTEXITCODE}: $FilePath $($ArgumentList -join ' ')"
        }
    } finally {
        $ErrorActionPreference = $previousEap
        Set-Location -LiteralPath $previousLocation.Path
    }
}

function Get-StringSha256 {
    param([Parameter(Mandatory = $true)][string]$Text)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
        $hashBytes = $sha.ComputeHash($bytes)
        return ([System.BitConverter]::ToString($hashBytes) -replace "-", "").ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function Get-FileSha256Lower {
    param([Parameter(Mandatory = $true)][string]$Path)
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Normalize-LineEndingsToLf {
    param([Parameter(Mandatory = $true)][string]$Text)
    return ($Text -replace "`r`n", "`n" -replace "`r", "`n")
}

# ------------------------------------------------------------------------------
# Safe Directory Copy Helpers (Windows PowerShell 5.1 compatible)
# ------------------------------------------------------------------------------

function Copy-DirectoryExact {
    param(
        [Parameter(Mandatory = $true)][string]$SourceDir,
        [Parameter(Mandatory = $true)][string]$DestinationDir
    )

    if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) {
        throw "Source directory does not exist: $SourceDir"
    }

    [System.IO.Directory]::CreateDirectory($DestinationDir) | Out-Null

    foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($SourceDir)) {
        $name = [System.IO.Path]::GetFileName($entry)
        $destPath = [System.IO.Path]::Combine($DestinationDir, $name)
        if ([System.IO.Directory]::Exists($entry)) {
            Copy-DirectoryExact -SourceDir $entry -DestinationDir $destPath
        } else {
            [System.IO.File]::Copy($entry, $destPath, $true)
        }
    }
}

function Copy-StandaloneNodeModulesPureJs {
    param(
        [Parameter(Mandatory = $true)][string]$SourceNodeModulesDir,
        [Parameter(Mandatory = $true)][string]$DestinationNodeModulesDir
    )

    if (-not (Test-Path -LiteralPath $SourceNodeModulesDir -PathType Container)) {
        throw "Next.js standalone node_modules directory not found: $SourceNodeModulesDir"
    }

    $excludedLog = New-Object System.Collections.Generic.List[string]
    $excludedTopLevel = @("sharp", "@img", "@node-rs")
    $excludedScopedPrefixes = @("@next/swc-", "@next/safe-image-optimization")
    $forbiddenBinaryRegex = '(?i)\.(node|dll|exe|so(\.\d+)*|dylib|pdb|lib|a|wasm)$'

    [System.IO.Directory]::CreateDirectory($DestinationNodeModulesDir) | Out-Null

    function Copy-NodeModuleTree {
        param(
            [string]$CurrentSource,
            [string]$CurrentDest,
            [string]$RelativeFromNodeModules
        )

        [System.IO.Directory]::CreateDirectory($CurrentDest) | Out-Null

        foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($CurrentSource)) {
            $name = [System.IO.Path]::GetFileName($entry)
            $relPosix = if ([string]::IsNullOrEmpty($RelativeFromNodeModules)) {
                $name
            } else {
                "$RelativeFromNodeModules/$name"
            }

            if ([System.IO.Directory]::Exists($entry)) {
                # Skip top-level native/image-optimization packages not needed for unoptimized standalone runtime
                if ([string]::IsNullOrEmpty($RelativeFromNodeModules) -and ($excludedTopLevel -contains $name)) {
                    $excludedLog.Add("node_modules/$relPosix")
                    continue
                }

                # Skip platform-specific scoped packages (e.g., @next/swc-win32-x64-msvc)
                $matchedScoped = $false
                foreach ($prefix in $excludedScopedPrefixes) {
                    if ($relPosix.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                        $excludedLog.Add("node_modules/$relPosix")
                        $matchedScoped = $true
                        break
                    }
                }
                if ($matchedScoped) {
                    continue
                }

                # Skip any platform-specific win32/msvc directory anywhere inside standalone node_modules
                if ($name -match '(?i)(win32|msvc)') {
                    $excludedLog.Add("node_modules/$relPosix")
                    continue
                }

                Copy-NodeModuleTree -CurrentSource $entry -CurrentDest ([System.IO.Path]::Combine($CurrentDest, $name)) -RelativeFromNodeModules $relPosix
            } else {
                if ($name -match $forbiddenBinaryRegex) {
                    $excludedLog.Add("node_modules/$relPosix")
                    continue
                }
                [System.IO.File]::Copy($entry, [System.IO.Path]::Combine($CurrentDest, $name), $true)
            }
        }
    }

    Copy-NodeModuleTree -CurrentSource $SourceNodeModulesDir -CurrentDest $DestinationNodeModulesDir -RelativeFromNodeModules ""
    return $excludedLog.ToArray()
}

# ------------------------------------------------------------------------------
# Security & Binary Hygiene Gate
# ------------------------------------------------------------------------------

function Assert-StagedBundleClean {
    param([Parameter(Mandatory = $true)][string]$BundleRoot)

    $requiredRelativeFiles = @(
        "deploy-meta.json",
        "manifests/package.json",
        "manifests/package-lock.json",
        "manifests/packages/shared/package.json",
        "manifests/apps/api/package.json",
        "manifests/apps/web/package.json",
        "runtime-artifacts/packages/shared/dist/index.js",
        "runtime-artifacts/apps/api/dist/server.js",
        "runtime-artifacts/apps/api/dist/db/migrate-cli.js",
        "runtime-artifacts/apps/api/dist/cli/bootstrap-owner.js",
        "runtime-artifacts/apps/api/dist/cli/reset-owner-2fa.js",
        "runtime-artifacts/apps/api/drizzle/meta/_journal.json",
        "runtime-artifacts/apps/web/package.json",
        "runtime-artifacts/apps/web/server.js",
        "runtime-artifacts/apps/web/.next/BUILD_ID",
        "runtime-artifacts/apps/web/node_modules/next/package.json"
    )

    foreach ($rel in $requiredRelativeFiles) {
        $fullPath = Join-Path $BundleRoot ($rel -replace "/", "\")
        if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
            throw "Staging integrity gate failed: missing required artifact '$rel'."
        }
    }

    $requiredRelativeDirs = @(
        "runtime-artifacts/apps/web/.next/static",
        "runtime-artifacts/apps/web/.next/server"
    )
    foreach ($relDir in $requiredRelativeDirs) {
        $fullDir = Join-Path $BundleRoot ($relDir -replace "/", "\")
        if (-not (Test-Path -LiteralPath $fullDir -PathType Container)) {
            throw "Staging integrity gate failed: missing required directory '$relDir'."
        }
    }

    # Ensure root / API / shared node_modules are NEVER packaged from Windows
    $forbiddenDirs = @(
        "node_modules",
        "manifests/node_modules",
        "runtime-artifacts/node_modules",
        "runtime-artifacts/apps/api/node_modules",
        "runtime-artifacts/packages/shared/node_modules"
    )
    foreach ($badDir in $forbiddenDirs) {
        $fullBadDir = Join-Path $BundleRoot ($badDir -replace "/", "\")
        if (Test-Path -LiteralPath $fullBadDir) {
            throw "Binary hygiene gate failed: Windows node_modules directory must never be staged ('$badDir')."
        }
    }

    $violations = New-Object System.Collections.Generic.List[string]
    $fileCount = 0
    [int64]$totalBytes = 0

    $forbiddenBinaryExtRegex = '(?i)\.(node|dll|exe|so(\.\d+)*|dylib|pdb|lib|a|wasm)$'
    $forbiddenSecretFileRegex = '(?i)(^\.env($|\.)|\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk)$|^(credentials|secrets)\.(json|ya?ml)$)'
    $forbiddenPkgPathRegex = '(?i)(^|/)node_modules/(sharp|@img|@node-rs|@next/swc-|@next/safe-image-optimization|[^/]*(win32|msvc)[^/]*)(/|$)'

    $rootNormalized = $BundleRoot.TrimEnd("\", "/")
    $stack = New-Object System.Collections.Generic.Stack[string]
    $stack.Push($rootNormalized)

    while ($stack.Count -gt 0) {
        $dir = $stack.Pop()
        foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($dir)) {
            $relPosix = $entry.Substring($rootNormalized.Length + 1) -replace "\\", "/"
            $baseName = [System.IO.Path]::GetFileName($entry)

            if ([System.IO.Directory]::Exists($entry)) {
                if ($relPosix -match $forbiddenPkgPathRegex) {
                    $violations.Add("Forbidden native/platform package directory: $relPosix")
                    continue
                }
                $stack.Push($entry)
            } else {
                $fileCount++
                $totalBytes += ([System.IO.FileInfo]::new($entry)).Length

                if ($baseName -match $forbiddenBinaryExtRegex) {
                    $violations.Add("Forbidden native binary file: $relPosix")
                }
                if ($relPosix -match $forbiddenPkgPathRegex) {
                    $violations.Add("Forbidden native/platform package file: $relPosix")
                }
                if ($baseName -match $forbiddenSecretFileRegex) {
                    $violations.Add("Forbidden secret/credential file in deploy bundle: $relPosix")
                }
            }
        }
    }

    if ($violations.Count -gt 0) {
        $summary = ($violations | Select-Object -First 20) -join "`n  - "
        throw "Staging security & binary hygiene gate failed ($($violations.Count) violation(s)):`n  - $summary"
    }

    return [PSCustomObject]@{
        FileCount  = $fileCount
        TotalBytes = $totalBytes
        TotalMB    = [Math]::Round($totalBytes / 1MB, 2)
    }
}

# ------------------------------------------------------------------------------
# ADB & Termux Helpers
# ------------------------------------------------------------------------------

function Resolve-AdbDeviceSerial {
    param([string]$RequestedSerial)

    $previousEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $rawLines = @(& adb devices -l 2>&1)
        $adbExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousEap
    }
    if ($adbExit -ne 0) {
        throw "Failed to run 'adb devices -l': $($rawLines -join "`n")"
    }

    $authorized = New-Object System.Collections.Generic.List[PSObject]
    $otherStates = New-Object System.Collections.Generic.List[string]

    foreach ($line in $rawLines) {
        $trimmed = "$line".Trim()
        if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.StartsWith("List of devices") -or $trimmed.StartsWith("*")) {
            continue
        }
        $parts = $trimmed -split '\s+'
        if ($parts.Length -lt 2) {
            continue
        }
        $serial = $parts[0]
        $state = $parts[1]
        if ($state -eq "device") {
            $authorized.Add([PSCustomObject]@{
                Serial  = $serial
                Details = $trimmed
            })
        } else {
            $otherStates.Add("$serial ($state)")
        }
    }

    if (-not [string]::IsNullOrWhiteSpace($RequestedSerial)) {
        $match = $authorized | Where-Object { $_.Serial -eq $RequestedSerial } | Select-Object -First 1
        if (-not $match) {
            $foundDesc = if ($authorized.Count -gt 0) { ($authorized.Serial -join ", ") } else { "none" }
            $otherDesc = if ($otherStates.Count -gt 0) { "; non-ready: $($otherStates -join ', ')" } else { "" }
            throw "Requested ADB device '$RequestedSerial' is not connected and authorized. Authorized devices: $foundDesc$otherDesc."
        }
        return $match
    }

    if ($authorized.Count -eq 0) {
        $otherDesc = if ($otherStates.Count -gt 0) { " Non-ready devices: $($otherStates -join ', ')." } else { "" }
        throw "No authorized Android devices detected via ADB.$otherDesc Connect the phone with USB debugging enabled and retry."
    }

    if ($authorized.Count -gt 1) {
        $list = ($authorized | ForEach-Object { "  - $($_.Details)" }) -join "`n"
        throw "Multiple authorized ADB devices detected. Re-run with -DeviceSerial <serial>:`n$list"
    }

    return $authorized[0]
}

function Invoke-TermuxBashScript {
    param(
        [Parameter(Mandatory = $true)][string]$Serial,
        [Parameter(Mandatory = $true)][string]$ScriptContent
    )

    $lfScript = Normalize-LineEndingsToLf -Text $ScriptContent
    $previousEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $output = $lfScript | & adb -s $Serial shell "run-as com.termux /data/data/com.termux/files/usr/bin/bash -s" 2>&1
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousEap
    }
    return [PSCustomObject]@{
        ExitCode = $exitCode
        Lines    = @($output | ForEach-Object { "$_" -replace "`r$", "" })
    }
}

# ------------------------------------------------------------------------------
# Main Workflow
# ------------------------------------------------------------------------------

if ($PackageOnly -and $RestartServices) {
    throw "-PackageOnly cannot be combined with -RestartServices."
}
if ($PackageOnly -and $SyncControllerScript) {
    throw "-PackageOnly cannot be combined with -SyncControllerScript."
}
if ($RemoteHome -notmatch '^/[A-Za-z0-9/_.-]+$') {
    throw "RemoteHome contains unsafe or invalid path characters: $RemoteHome"
}
if (-not [string]::IsNullOrWhiteSpace($DeviceSerial) -and ($DeviceSerial -notmatch '^[A-Za-z0-9._:-]+$')) {
    throw "DeviceSerial contains unsafe characters: $DeviceSerial"
}

$RepoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
$RunId = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmss") + "-$PID"

if ([string]::IsNullOrWhiteSpace($StageRoot)) {
    $StageRoot = Join-Path $RepoRoot ".local-data\deploy-staging"
}
$RunStageDir = Join-Path $StageRoot "run-$RunId"
$BundleDir = Join-Path $RunStageDir "deploy-bundle"
$ArchiveName = "portfolio-deploy-$RunId.tar.gz"
$ArchivePath = Join-Path $RunStageDir $ArchiveName
$RemoteTmpArchive = "/data/local/tmp/$ArchiveName"
$RemoteStageDir = "$RemoteHome/portfolio/.deploy-stage-$RunId"

$RemoteTmpPushed = $false
$TargetSerial = ""

try {
    Write-Phase "1. Toolchain Validation"
    Assert-CommandExists "node"
    Assert-CommandExists "npm"
    Assert-CommandExists "tar"
    if (-not $PackageOnly) {
        Assert-CommandExists "adb"
    }

    $nodeVersion = (& node -v).Trim()
    $npmVersion = (& npm -v).Trim()
    $gitCommit = "unknown"
    $gitBranch = "unknown"
    if (Get-Command "git" -ErrorAction SilentlyContinue) {
        $prevGitEap = $ErrorActionPreference
        try {
            $ErrorActionPreference = "Continue"
            $commitOut = & git -C $RepoRoot rev-parse HEAD 2>$null
            if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace("$commitOut")) {
                $gitCommit = "$commitOut".Trim()
            }
            $branchOut = & git -C $RepoRoot rev-parse --abbrev-ref HEAD 2>$null
            if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace("$branchOut")) {
                $gitBranch = "$branchOut".Trim()
            }
        } finally {
            $ErrorActionPreference = $prevGitEap
        }
    }

    Write-Pass "Windows toolchain ready (node $nodeVersion, npm $npmVersion, repo $RepoRoot)"
    Write-Info "Git ref: $gitBranch @ $gitCommit"

    if (-not $PackageOnly) {
        $deviceInfo = Resolve-AdbDeviceSerial -RequestedSerial $DeviceSerial
        $TargetSerial = $deviceInfo.Serial
        Write-Pass "Target ADB device authorized (fail-fast check): $($deviceInfo.Details)"
    }

    Write-Phase "2. Windows Monorepo Build"
    if ($SkipBuild) {
        Write-WarnLine "Skipping build (-SkipBuild); validating existing Windows build outputs."
    } else {
        Write-Info "Building @portfolio/shared..."
        Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("run", "build", "--workspace=@portfolio/shared") -WorkingDirectory $RepoRoot
        Write-Info "Building @portfolio/api..."
        Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("run", "build", "--workspace=@portfolio/api") -WorkingDirectory $RepoRoot
        Write-Info "Building @portfolio/web (Next.js standalone)..."
        Invoke-CheckedCommand -FilePath "npm" -ArgumentList @("run", "build", "--workspace=@portfolio/web") -WorkingDirectory $RepoRoot
        Write-Pass "All workspaces built cleanly on Windows."
    }

    # Verify required source artifacts exist before staging
    $requiredInputs = @(
        "package.json",
        "package-lock.json",
        "packages\shared\package.json",
        "packages\shared\dist\index.js",
        "apps\api\package.json",
        "apps\api\dist\server.js",
        "apps\api\dist\db\migrate-cli.js",
        "apps\api\dist\cli\bootstrap-owner.js",
        "apps\api\dist\cli\reset-owner-2fa.js",
        "apps\api\drizzle\meta\_journal.json",
        "apps\web\package.json",
        "apps\web\.next\standalone\apps\web\server.js",
        "apps\web\.next\standalone\node_modules\next\package.json"
    )
    foreach ($relInput in $requiredInputs) {
        $fullInput = Join-Path $RepoRoot $relInput
        if (-not (Test-Path -LiteralPath $fullInput -PathType Leaf)) {
            throw "Required build artifact missing: $relInput (run without -SkipBuild first)."
        }
    }
    $webStaticSrc = Join-Path $RepoRoot "apps\web\.next\static"
    if (-not (Test-Path -LiteralPath $webStaticSrc -PathType Container)) {
        throw "Required Next.js static directory missing: apps\web\.next\static"
    }
    Write-Pass "Verified required build artifacts for shared, api, drizzle migrations, and web standalone."

    Write-Phase "3. Pure-JS Staging & Binary-Hygiene Gate"
    [System.IO.Directory]::CreateDirectory($BundleDir) | Out-Null

    # 3a. Stage workspace manifests (used on Termux for `npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared`)
    $manifestPairs = @(
        @("package.json", "manifests\package.json"),
        @("package-lock.json", "manifests\package-lock.json"),
        @("packages\shared\package.json", "manifests\packages\shared\package.json"),
        @("apps\api\package.json", "manifests\apps\api\package.json"),
        @("apps\web\package.json", "manifests\apps\web\package.json")
    )
    foreach ($pair in $manifestPairs) {
        $src = Join-Path $RepoRoot $pair[0]
        $dst = Join-Path $BundleDir $pair[1]
        [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($dst)) | Out-Null
        [System.IO.File]::Copy($src, $dst, $true)
    }

    # Compute deterministic manifest fingerprint so Termux preserves ARM64 node_modules across code-only deploys
    $lockfileSha256 = Get-FileSha256Lower -Path (Join-Path $RepoRoot "package-lock.json")
    $rootPkgSha256 = Get-FileSha256Lower -Path (Join-Path $RepoRoot "package.json")
    $sharedPkgSha256 = Get-FileSha256Lower -Path (Join-Path $RepoRoot "packages\shared\package.json")
    $apiPkgSha256 = Get-FileSha256Lower -Path (Join-Path $RepoRoot "apps\api\package.json")
    $webPkgSha256 = Get-FileSha256Lower -Path (Join-Path $RepoRoot "apps\web\package.json")
    $backendManifestsSha256 = Get-StringSha256 -Text "v1|root=$rootPkgSha256|lock=$lockfileSha256|shared=$sharedPkgSha256|api=$apiPkgSha256|web=$webPkgSha256"

    # 3b. Stage pure-JS backend & shared outputs
    Copy-DirectoryExact -SourceDir (Join-Path $RepoRoot "packages\shared\dist") -DestinationDir (Join-Path $BundleDir "runtime-artifacts\packages\shared\dist")
    Copy-DirectoryExact -SourceDir (Join-Path $RepoRoot "apps\api\dist") -DestinationDir (Join-Path $BundleDir "runtime-artifacts\apps\api\dist")
    Copy-DirectoryExact -SourceDir (Join-Path $RepoRoot "apps\api\drizzle") -DestinationDir (Join-Path $BundleDir "runtime-artifacts\apps\api\drizzle")

    # 3c. Stage Next.js standalone server, .next/static, public, and filtered pure-JS runtime node_modules
    $webStageDir = Join-Path $BundleDir "runtime-artifacts\apps\web"
    [System.IO.Directory]::CreateDirectory($webStageDir) | Out-Null
    [System.IO.File]::Copy((Join-Path $RepoRoot "apps\web\package.json"), (Join-Path $webStageDir "package.json"), $true)
    [System.IO.File]::Copy((Join-Path $RepoRoot "apps\web\.next\standalone\apps\web\server.js"), (Join-Path $webStageDir "server.js"), $true)
    Copy-DirectoryExact -SourceDir (Join-Path $RepoRoot "apps\web\.next\standalone\apps\web\.next") -DestinationDir (Join-Path $webStageDir ".next")
    Copy-DirectoryExact -SourceDir $webStaticSrc -DestinationDir (Join-Path $webStageDir ".next\static")

    $webPublicSrc = Join-Path $RepoRoot "apps\web\public"
    $webPublicDst = Join-Path $webStageDir "public"
    if (Test-Path -LiteralPath $webPublicSrc -PathType Container) {
        Copy-DirectoryExact -SourceDir $webPublicSrc -DestinationDir $webPublicDst
    } else {
        [System.IO.Directory]::CreateDirectory($webPublicDst) | Out-Null
    }

    $excludedStandaloneList = @(Copy-StandaloneNodeModulesPureJs `
        -SourceNodeModulesDir (Join-Path $RepoRoot "apps\web\.next\standalone\node_modules") `
        -DestinationNodeModulesDir (Join-Path $webStageDir "node_modules"))

    # 3d. Write deployment metadata
    $deployMeta = [ordered]@{
        layoutVersion          = 1
        builtAtUtc             = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        gitCommit              = $gitCommit
        gitBranch              = $gitBranch
        lockfileSha256         = $lockfileSha256
        backendManifestsSha256 = $backendManifestsSha256
        builderNodeVersion     = $nodeVersion
        builderPlatform        = "win32"
        excludedStandalonePkgs = @($excludedStandaloneList)
    }
    $metaJson = ($deployMeta | ConvertTo-Json -Depth 4) + "`n"
    [System.IO.File]::WriteAllText((Join-Path $BundleDir "deploy-meta.json"), (Normalize-LineEndingsToLf $metaJson), (New-Object System.Text.UTF8Encoding($false)))

    Write-Info "Excluded platform/native standalone entries ($($excludedStandaloneList.Count)): $($excludedStandaloneList -join ', ')"

    # 3e. Fail-fast binary & secret hygiene verification
    $audit = Assert-StagedBundleClean -BundleRoot $BundleDir
    Write-Pass "Hygiene gate passed: $($audit.FileCount) pure-JS/static files ($($audit.TotalMB) MB), 0 native binaries, 0 Windows backend node_modules, 0 secrets."

    Write-Phase "4. Archive Packaging (GNU tar .tar.gz)"
    Invoke-CheckedCommand -FilePath "tar" -ArgumentList @("--format=gnutar", "-czf", $ArchivePath, "-C", $BundleDir, ".") -WorkingDirectory $RepoRoot
    if (-not (Test-Path -LiteralPath $ArchivePath -PathType Leaf)) {
        throw "Expected archive was not created: $ArchivePath"
    }

    $archiveSizeMB = [Math]::Round(([System.IO.FileInfo]::new($ArchivePath)).Length / 1MB, 2)
    $archiveSha256 = Get-FileSha256Lower -Path $ArchivePath

    # Verify archive can be listed and contains expected root markers
    $prevTarEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $tarList = @(& tar -tzf $ArchivePath 2>&1)
        $tarListExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevTarEap
    }
    if ($tarListExit -ne 0) {
        throw "Archive integrity check (tar -tzf) failed."
    }
    $hasMeta = $tarList | Where-Object { $_ -match '(^\./)?deploy-meta\.json$' } | Select-Object -First 1
    $hasWebServer = $tarList | Where-Object { $_ -match '(^\./)?runtime-artifacts/apps/web/server\.js$' } | Select-Object -First 1
    if (-not $hasMeta -or -not $hasWebServer) {
        throw "Archive integrity check failed: expected bundle entries missing from $ArchivePath."
    }

    Write-Pass "Archive created: $ArchivePath ($archiveSizeMB MB)"
    Write-Info "Archive SHA-256: $archiveSha256"

    if ($PackageOnly) {
        $KeepStage = $true
        Write-Phase "Package-Only Summary"
        Write-Pass "Deployment bundle staged and verified locally (no ADB actions requested)."
        Write-Info "Bundle directory: $BundleDir"
        Write-Info "Archive path:     $ArchivePath"
        Write-Info "Manifests SHA256: $backendManifestsSha256"
        return
    }

    Write-Phase "5. Live ADB & Termux Preflight (Read-Only)"
    Write-Info "Running read-only Termux preflight on $TargetSerial..."

    $preflightScript = @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
export HOME="$RemoteHome"

APP_ROOT="`$HOME/portfolio/app"
ENV_FILE="`$HOME/portfolio/config/.env"
MEDIA_DIR="`$HOME/portfolio/data/media"
LOG_DIR="`$HOME/portfolio/data/logs"
CONTROLLER="`$HOME/portfolio.sh"
INCOMING_MANIFEST_SHA="$backendManifestsSha256"
FORCE_REINSTALL="$(if ($ForceReinstallDeps) { '1' } else { '0' })"

for cmd in node npm tar sha256sum df stat; do
  if ! command -v "`$cmd" >/dev/null 2>&1; then
    echo "PREFLIGHT_ERROR=Missing required Termux command: `$cmd"
    exit 10
  fi
done

NODE_V=`$(node -v)
NODE_INFO=`$(node -p "process.platform + '|' + process.arch + '|' + process.versions.modules")
NPM_V=`$(npm -v)
AVAIL_KB=`$(df -Pk "`$HOME" | awk 'NR==2 {print `$4}')

echo "TERMUX_NODE=`$NODE_V"
echo "TERMUX_PLATFORM_ABI=`$NODE_INFO"
echo "TERMUX_NPM=`$NPM_V"
echo "TERMUX_AVAIL_MB=`$((AVAIL_KB / 1024))"

if [[ "`$NODE_INFO" != android\|arm64\|* ]]; then
  echo "PREFLIGHT_ERROR=Expected android|arm64 runtime, got `$NODE_INFO"
  exit 11
fi

if [ "`$AVAIL_KB" -lt 512000 ]; then
  echo "PREFLIGHT_ERROR=Insufficient free space on Termux home (< 500 MB available)"
  exit 12
fi

echo "DIR_PORTFOLIO=`$([ -d "`$HOME/portfolio" ] && echo OK || echo MISSING)"
echo "DIR_APP=`$([ -d "`$APP_ROOT" ] && echo OK || echo MISSING)"
echo "DIR_MEDIA=`$([ -d "`$MEDIA_DIR" ] && echo OK || echo MISSING)"
echo "DIR_LOGS=`$([ -d "`$LOG_DIR" ] && echo OK || echo MISSING)"
echo "CONTROLLER_SH=`$([ -x "`$CONTROLLER" ] && echo OK || echo MISSING)"

if [ -f "`$ENV_FILE" ]; then
  ENV_MODE=`$(stat -c "%a" "`$ENV_FILE")
  echo "ENV_FILE=EXISTS"
  echo "ENV_MODE=`$ENV_MODE"
  # Check key names ONLY (never print or inspect secret values)
  MISSING_PROD_KEYS=""
  for key in DATABASE_URL SESSION_SECRET CSRF_SECRET TOTP_ENCRYPTION_KEY MEDIA_STORAGE_DIR PUBLIC_SITE_URL TRUST_PROXY_HOPS; do
    if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?`${key}=" "`$ENV_FILE"; then
      MISSING_PROD_KEYS="`${MISSING_PROD_KEYS}`${MISSING_PROD_KEYS:+,}`${key}"
    fi
  done
  echo "ENV_MISSING_KEYS=`$MISSING_PROD_KEYS"
else
  echo "ENV_FILE=MISSING"
  echo "ENV_MODE=NONE"
  echo "ENV_MISSING_KEYS=ALL"
fi

if [ -x "`$CONTROLLER" ]; then
  STATUS_OUT=`$("`$CONTROLLER" status 2>&1 || true)
  API_RUNNING=`$(printf '%s\n' "`$STATUS_OUT" | grep -E '^Express API' | awk '{print `$NF}' || echo UNKNOWN)
  WEB_RUNNING=`$(printf '%s\n' "`$STATUS_OUT" | grep -E '^Next\.js App' | awk '{print `$NF}' || echo UNKNOWN)
  PG_RUNNING=`$(printf '%s\n' "`$STATUS_OUT" | grep -E '^PostgreSQL' | awk '{print `$NF}' || echo UNKNOWN)
  NGINX_RUNNING=`$(printf '%s\n' "`$STATUS_OUT" | grep -E '^Nginx Proxy' | awk '{print `$NF}' || echo UNKNOWN)
  TUNNEL_RUNNING=`$(printf '%s\n' "`$STATUS_OUT" | grep -E '^Cloudflare Tunnel' | awk '{print `$3}' || echo UNKNOWN)
  echo "SVC_POSTGRES=`$PG_RUNNING"
  echo "SVC_API=`$API_RUNNING"
  echo "SVC_WEB=`$WEB_RUNNING"
  echo "SVC_NGINX=`$NGINX_RUNNING"
  echo "SVC_TUNNEL=`$TUNNEL_RUNNING"
else
  echo "SVC_POSTGRES=UNKNOWN"
  echo "SVC_API=UNKNOWN"
  echo "SVC_WEB=UNKNOWN"
  echo "SVC_NGINX=UNKNOWN"
  echo "SVC_TUNNEL=UNKNOWN"
fi

# Evaluate whether native ARM64 backend dependencies can be preserved
DEP_ACTION="INSTALL_NATIVE_ARM64"
DEP_REASON="first_deploy_or_missing_node_modules"
if [ "`$FORCE_REINSTALL" = "1" ]; then
  DEP_REASON="force_reinstall_requested"
elif [ -d "`$APP_ROOT/node_modules/@node-rs/argon2-android-arm64" ] && [ -e "`$APP_ROOT/node_modules/@portfolio/shared" ] && [ -f "`$APP_ROOT/.deploy-meta.json" ]; then
  CURRENT_MANIFEST_SHA=`$(node -e "
    const fs = require('fs');
    try {
      const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
      process.stdout.write(String(m.backendManifestsSha256 || ''));
    } catch {}
  " "`$APP_ROOT/.deploy-meta.json")
  if [ "`$CURRENT_MANIFEST_SHA" = "`$INCOMING_MANIFEST_SHA" ]; then
    if (cd "`$APP_ROOT" && node -e "
      import('@node-rs/argon2').then(async ({ hash, verify, Algorithm }) => {
        const h = await hash('preflight-check', { algorithm: Algorithm.Argon2id, memoryCost: 4096, timeCost: 1, parallelism: 1 });
        const ok = await verify(h, 'preflight-check');
        if (!ok) process.exit(2);
      }).catch(() => process.exit(1));
    "); then
      DEP_ACTION="PRESERVE_NATIVE_ARM64"
      DEP_REASON="manifests_unchanged_and_argon2_arm64_verified"
    else
      DEP_REASON="argon2_arm64_runtime_check_failed"
    fi
  else
    DEP_REASON="manifests_or_lockfile_changed"
  fi
fi

echo "DEPS_PLAN=`$DEP_ACTION"
echo "DEPS_REASON=`$DEP_REASON"
"@

    $preflightRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent $preflightScript
    $preflightMap = @{}
    foreach ($line in $preflightRes.Lines) {
        if ($line -match '^([A-Z0-9_]+)=(.*)$') {
            $preflightMap[$matches[1]] = $matches[2]
        }
    }

    if ($preflightRes.ExitCode -ne 0) {
        $errDetail = if ($preflightMap.ContainsKey("PREFLIGHT_ERROR")) { $preflightMap["PREFLIGHT_ERROR"] } else { $preflightRes.Lines -join "`n" }
        throw "Termux preflight failed (exit $($preflightRes.ExitCode)): $errDetail"
    }

    Write-Pass "Termux runtime verified: node $($preflightMap['TERMUX_NODE']) ($($preflightMap['TERMUX_PLATFORM_ABI'])), npm $($preflightMap['TERMUX_NPM']), $($preflightMap['TERMUX_AVAIL_MB']) MB free."
    Write-Info "Termux dirs: portfolio=$($preflightMap['DIR_PORTFOLIO']), app=$($preflightMap['DIR_APP']), media=$($preflightMap['DIR_MEDIA']), logs=$($preflightMap['DIR_LOGS']), portfolio.sh=$($preflightMap['CONTROLLER_SH'])"
    Write-Info "Services: PG=$($preflightMap['SVC_POSTGRES']), API=$($preflightMap['SVC_API']), Web=$($preflightMap['SVC_WEB']), Nginx=$($preflightMap['SVC_NGINX']), Tunnel=$($preflightMap['SVC_TUNNEL'])"
    Write-Info "Backend ARM64 deps plan: $($preflightMap['DEPS_PLAN']) ($($preflightMap['DEPS_REASON']))"

    if ($preflightMap["ENV_FILE"] -ne "EXISTS") {
        Write-WarnLine "$RemoteHome/portfolio/config/.env does not exist yet. Create it with chmod 600 before starting production services (T7.2)."
    } else {
        if ($preflightMap["ENV_MODE"] -ne "600") {
            Write-WarnLine "$RemoteHome/portfolio/config/.env permissions are $($preflightMap['ENV_MODE']); expected 600."
        } else {
            Write-Pass "Config file $RemoteHome/portfolio/config/.env exists with mode 600 (preserved untouched)."
        }
        if (-not [string]::IsNullOrWhiteSpace($preflightMap["ENV_MISSING_KEYS"])) {
            Write-WarnLine "Production env keys not yet present in ~/portfolio/config/.env (configure during T7.2 before starting API): $($preflightMap['ENV_MISSING_KEYS'])"
        }
    }

    if ($DryRun) {
        Write-Phase "Dry-Run Summary (No Changes Made to Phone)"
        Write-Pass "Build, pure-JS staging, zero-native-binary gate, GNU tar archive, and live Termux preflight all succeeded."
        Write-Info "Target device:    $TargetSerial"
        Write-Info "Target app root:  $RemoteHome/portfolio/app"
        Write-Info "Archive size:     $archiveSizeMB MB (SHA-256: $archiveSha256)"
        Write-Info "ARM64 deps plan:  $($preflightMap['DEPS_PLAN']) ($($preflightMap['DEPS_REASON']))"
        Write-Info "Preserved paths:  ~/portfolio/config/.env, ~/portfolio/data/media, ~/portfolio/data/logs, PostgreSQL data, Nginx config"
        Write-Info "Next step:        Run without -DryRun during T7.2 to deploy artifacts to the phone."
        return
    }

    # Guard against hot-swapping live running Express API / Next.js processes unless -RestartServices is set
    $apiRunningNow = $preflightMap["SVC_API"] -eq "HEALTHY"
    $webRunningNow = $preflightMap["SVC_WEB"] -eq "HEALTHY"
    if (($apiRunningNow -or $webRunningNow) -and -not $RestartServices) {
        throw "Express API ($($preflightMap['SVC_API'])) or Next.js App ($($preflightMap['SVC_WEB'])) is currently running on the phone. Stop services first (`portfolio stop`) or re-run with -RestartServices."
    }

    if ($RestartServices) {
        Write-Phase "6. Stopping Running Portfolio Services Before Swap"
        $stopRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
export HOME="$RemoteHome"
if [ -x "`$HOME/portfolio.sh" ]; then
  "`$HOME/portfolio.sh" stop
fi
"@
        foreach ($l in $stopRes.Lines) { Write-Info $l }
        if ($stopRes.ExitCode -ne 0) {
            throw "Failed to stop portfolio services cleanly via ~/portfolio.sh stop (exit $($stopRes.ExitCode))."
        }
        Write-Pass "Services stopped cleanly."
    }

    Write-Phase "7. Binary-Safe Transfer & Checksum Verification"
    Invoke-CheckedCommand -FilePath "adb" -ArgumentList @("-s", $TargetSerial, "push", $ArchivePath, $RemoteTmpArchive)
    $RemoteTmpPushed = $true

    # Stream raw archive bytes across Android kernel pipe from shell-owned /data/local/tmp into Termux staging dir
    $transferCmd = "run-as com.termux /data/data/com.termux/files/usr/bin/bash -c 'umask 077 && mkdir -p ""$RemoteStageDir""' && cat ""$RemoteTmpArchive"" | run-as com.termux /data/data/com.termux/files/usr/bin/bash -c 'cat > ""$RemoteStageDir/payload.tar.gz""'"
    $prevTransferEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $transferOut = & adb -s $TargetSerial shell $transferCmd 2>&1
        $transferExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevTransferEap
    }
    if ($transferExit -ne 0) {
        throw "Failed to transfer archive into Termux staging directory: $($transferOut -join "`n")"
    }

    # Remove /data/local/tmp staging file immediately after streaming into Termux
    $prevRmEap = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & adb -s $TargetSerial shell "rm -f ""$RemoteTmpArchive""" 2>&1 | Out-Null
    } finally {
        $ErrorActionPreference = $prevRmEap
    }
    $RemoteTmpPushed = $false

    $remoteHashRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
sha256sum "$RemoteStageDir/payload.tar.gz" | awk '{print `$1}'
"@
    if ($remoteHashRes.ExitCode -ne 0) {
        throw "Failed to compute SHA-256 on phone: $($remoteHashRes.Lines -join "`n")"
    }
    $remoteSha256 = ($remoteHashRes.Lines | Select-Object -Last 1).Trim().ToLowerInvariant()
    if ($remoteSha256 -ne $archiveSha256) {
        throw "Archive SHA-256 mismatch after transfer! Local=$archiveSha256 Remote=$remoteSha256"
    }
    Write-Pass "Transfer verified bit-exact (SHA-256: $remoteSha256)."

    Write-Phase "8. Remote Install / Preserve Native ARM64 Backend Deps & Artifact Swap"
    $deployScript = @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
export HOME="$RemoteHome"
umask 022

APP_ROOT="`$HOME/portfolio/app"
STAGE_DIR="$RemoteStageDir"
EXTRACTED="`$STAGE_DIR/extracted"
ENV_FILE="`$HOME/portfolio/config/.env"
MEDIA_DIR="`$HOME/portfolio/data/media"
INCOMING_MANIFEST_SHA="$backendManifestsSha256"
FORCE_REINSTALL="$(if ($ForceReinstallDeps) { '1' } else { '0' })"

cleanup_stage() {
  rm -rf "`$STAGE_DIR"
}
trap cleanup_stage EXIT

# Record pre-deploy .env metadata to confirm it is never modified
ENV_BEFORE="MISSING"
if [ -f "`$ENV_FILE" ]; then
  ENV_BEFORE=`$(stat -c "%a:%s:%Y" "`$ENV_FILE")
fi

mkdir -p "`$EXTRACTED" "`$APP_ROOT/packages/shared" "`$APP_ROOT/apps/api" "`$APP_ROOT/apps/web" "`$HOME/portfolio/data/media" "`$HOME/portfolio/data/logs"

echo "[REMOTE] Extracting verified bundle with clean Termux ownership and permissions..."
tar --warning=no-unknown-keyword --no-same-owner --no-same-permissions -xzf "`$STAGE_DIR/payload.tar.gz" -C "`$EXTRACTED"

# Determine whether native Android ARM64 backend node_modules can be preserved
NEED_NPM_CI=1
if [ "`$FORCE_REINSTALL" = "0" ] && [ -d "`$APP_ROOT/node_modules/@node-rs/argon2-android-arm64" ] && [ -e "`$APP_ROOT/node_modules/@portfolio/shared" ] && [ -f "`$APP_ROOT/.deploy-meta.json" ]; then
  CURRENT_MANIFEST_SHA=`$(node -e "
    const fs = require('fs');
    try {
      const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
      process.stdout.write(String(m.backendManifestsSha256 || ''));
    } catch {}
  " "`$APP_ROOT/.deploy-meta.json")
  if [ "`$CURRENT_MANIFEST_SHA" = "`$INCOMING_MANIFEST_SHA" ]; then
    if (cd "`$APP_ROOT" && node -e "
      import('@node-rs/argon2').then(async ({ hash, verify, Algorithm }) => {
        const h = await hash('preserve-check', { algorithm: Algorithm.Argon2id, memoryCost: 4096, timeCost: 1, parallelism: 1 });
        const ok = await verify(h, 'preserve-check');
        if (!ok) process.exit(2);
      }).catch(() => process.exit(1));
    "); then
      NEED_NPM_CI=0
    fi
  fi
fi

# Always sync workspace manifests before potential npm ci
cp -f "`$EXTRACTED/manifests/package.json" "`$APP_ROOT/package.json"
cp -f "`$EXTRACTED/manifests/package-lock.json" "`$APP_ROOT/package-lock.json"
cp -f "`$EXTRACTED/manifests/packages/shared/package.json" "`$APP_ROOT/packages/shared/package.json"
cp -f "`$EXTRACTED/manifests/apps/api/package.json" "`$APP_ROOT/apps/api/package.json"
cp -f "`$EXTRACTED/manifests/apps/web/package.json" "`$APP_ROOT/apps/web/package.json"

if [ "`$NEED_NPM_CI" = "1" ]; then
  echo "[REMOTE] Installing native Android ARM64 backend dependencies via npm ci..."
  (
    cd "`$APP_ROOT"
    npm ci --omit=dev --workspace=@portfolio/api --workspace=@portfolio/shared --no-audit --no-fund
  )
else
  echo "[REMOTE] Preserving existing native Android ARM64 backend node_modules (manifests unchanged & argon2 verified)."
fi

# Helper for clean directory replacement without leaving stale build files behind
swap_dir() {
  local src="`$1"
  local dst="`$2"
  local dst_parent
  dst_parent=`$(dirname "`$dst")
  mkdir -p "`$dst_parent"
  rm -rf "`${dst}.new" "`${dst}.prev"
  mv "`$src" "`${dst}.new"
  if [ -e "`$dst" ]; then
    mv "`$dst" "`${dst}.prev"
  fi
  mv "`${dst}.new" "`$dst"
  rm -rf "`${dst}.prev"
}

echo "[REMOTE] Swapping pure-JS runtime artifacts (shared, api, drizzle, web standalone)..."
swap_dir "`$EXTRACTED/runtime-artifacts/packages/shared/dist" "`$APP_ROOT/packages/shared/dist"
swap_dir "`$EXTRACTED/runtime-artifacts/apps/api/dist" "`$APP_ROOT/apps/api/dist"
swap_dir "`$EXTRACTED/runtime-artifacts/apps/api/drizzle" "`$APP_ROOT/apps/api/drizzle"

# Swap Next.js standalone runtime AFTER npm ci so npm ci can never delete apps/web/node_modules
cp -f "`$EXTRACTED/runtime-artifacts/apps/web/package.json" "`$APP_ROOT/apps/web/package.json"
cp -f "`$EXTRACTED/runtime-artifacts/apps/web/server.js" "`$APP_ROOT/apps/web/server.js"
swap_dir "`$EXTRACTED/runtime-artifacts/apps/web/.next" "`$APP_ROOT/apps/web/.next"
swap_dir "`$EXTRACTED/runtime-artifacts/apps/web/public" "`$APP_ROOT/apps/web/public"
swap_dir "`$EXTRACTED/runtime-artifacts/apps/web/node_modules" "`$APP_ROOT/apps/web/node_modules"

echo "[REMOTE] Running post-deploy Android ARM64 runtime verification..."
for req_file in \
  "`$APP_ROOT/packages/shared/dist/index.js" \
  "`$APP_ROOT/apps/api/dist/server.js" \
  "`$APP_ROOT/apps/api/dist/db/migrate-cli.js" \
  "`$APP_ROOT/apps/api/dist/cli/bootstrap-owner.js" \
  "`$APP_ROOT/apps/api/dist/cli/reset-owner-2fa.js" \
  "`$APP_ROOT/apps/api/drizzle/meta/_journal.json" \
  "`$APP_ROOT/apps/web/server.js" \
  "`$APP_ROOT/apps/web/.next/BUILD_ID" \
  "`$APP_ROOT/apps/web/node_modules/next/package.json"; do
  if [ ! -f "`$req_file" ]; then
    echo "POST_DEPLOY_ERROR: Missing required deployed file: `$req_file" >&2
    exit 21
  fi
done

if [ ! -d "`$APP_ROOT/node_modules/@node-rs/argon2-android-arm64" ]; then
  echo "POST_DEPLOY_ERROR: Missing native Android ARM64 package @node-rs/argon2-android-arm64" >&2
  exit 22
fi

# Verify zero Windows / foreign platform binaries exist anywhere in ~/portfolio/app
BAD_FILES=`$(find "`$APP_ROOT" \( \
  -iname '*.dll' -o -iname '*.exe' -o -iname '*.pdb' -o \
  -path '*/node_modules/sharp' -o -path '*/node_modules/@img' -o \
  -path '*/node_modules/*win32*' -o -path '*/node_modules/*msvc*' -o \
  \( -iname '*.node' -a ! -iname '*android-arm64*' \) \
\) 2>/dev/null | head -n 10 || true)
if [ -n "`$BAD_FILES" ]; then
  echo "POST_DEPLOY_ERROR: Forbidden Windows/foreign artifacts found under `$APP_ROOT:" >&2
  echo "`$BAD_FILES" >&2
  exit 23
fi

# Verify native ARM64 Argon2id hashing + core API module imports from apps/api
(
  cd "`$APP_ROOT/apps/api"
  node -e "
    async function main() {
      const argon2 = await import('@node-rs/argon2');
      const h = await argon2.hash('arm64-deploy-verify', {
        algorithm: argon2.Algorithm.Argon2id,
        memoryCost: 4096,
        timeCost: 1,
        parallelism: 1,
      });
      const ok = await argon2.verify(h, 'arm64-deploy-verify');
      if (!ok) throw new Error('Argon2id verify returned false');
      await import('express');
      await import('pg');
      await import('drizzle-orm');
      await import('mongodb');
      await import('otplib');
      await import('zod');
      await import('multer');
      await import('helmet');
      const shared = await import('@portfolio/shared');
      if (!shared || typeof shared !== 'object') throw new Error('@portfolio/shared import failed');
      console.log('[REMOTE] Verified ARM64 @node-rs/argon2 + all backend runtime imports from apps/api.');
    }
    main().catch((err) => { console.error(err); process.exit(1); });
  "
)

# Verify Next.js standalone module resolution from apps/web
(
  cd "`$APP_ROOT/apps/web"
  node --input-type=module -e "
    import { createRequire } from 'node:module';
    const require = createRequire(import.meta.url);
    const nextPkg = require('next/package.json');
    const reactPkg = require('react/package.json');
    require.resolve('next/dist/server/lib/start-server');
    console.log('[REMOTE] Verified Next.js standalone pure-JS runtime: next ' + nextPkg.version + ', react ' + reactPkg.version);
  "
)

# Confirm ~/portfolio/config/.env was never altered
ENV_AFTER="MISSING"
if [ -f "`$ENV_FILE" ]; then
  ENV_AFTER=`$(stat -c "%a:%s:%Y" "`$ENV_FILE")
fi
if [ "`$ENV_BEFORE" != "`$ENV_AFTER" ]; then
  echo "POST_DEPLOY_ERROR: Unexpected change detected in `$ENV_FILE (`$ENV_BEFORE -> `$ENV_AFTER)" >&2
  exit 24
fi

# Commit deploy metadata only after all verification gates pass
cp -f "`$EXTRACTED/deploy-meta.json" "`$APP_ROOT/.deploy-meta.json"
echo "[REMOTE] Deployment verified and committed to `$APP_ROOT/.deploy-meta.json"
"@

    $deployRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent $deployScript
    foreach ($line in $deployRes.Lines) {
        Write-Info $line
    }
    if ($deployRes.ExitCode -ne 0) {
        throw "Remote Termux deployment failed with exit code $($deployRes.ExitCode)."
    }
    Write-Pass "Remote deploy and Android ARM64 runtime verification succeeded."

    if ($SyncControllerScript) {
        Write-Phase "9. Opt-In Sync of ~/portfolio.sh Controller Script"
        $localController = Join-Path $RepoRoot "scripts\deployment\portfolio.sh"
        if (-not (Test-Path -LiteralPath $localController -PathType Leaf)) {
            throw "Local controller script not found: $localController"
        }
        $controllerText = Normalize-LineEndingsToLf ([System.IO.File]::ReadAllText($localController))
        $controllerB64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($controllerText))
        $syncRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
export HOME="$RemoteHome"
TMP_CTRL="`$HOME/.portfolio.sh.new.$RunId"
printf '%s' "$controllerB64" | base64 -d > "`$TMP_CTRL"
bash -n "`$TMP_CTRL"
chmod 755 "`$TMP_CTRL"
mv "`$TMP_CTRL" "`$HOME/portfolio.sh"
echo "[REMOTE] Updated `$HOME/portfolio.sh (bash -n passed, chmod 755)."
"@
        foreach ($l in $syncRes.Lines) { Write-Info $l }
        if ($syncRes.ExitCode -ne 0) {
            throw "Failed to sync ~/portfolio.sh (exit $($syncRes.ExitCode))."
        }
        Write-Pass "~/portfolio.sh synchronized safely."
    }

    if ($RestartServices) {
        Write-Phase "10. Starting Portfolio Services & Reporting Status"
        $startRes = Invoke-TermuxBashScript -Serial $TargetSerial -ScriptContent @"
set -euo pipefail
export PREFIX="/data/data/com.termux/files/usr"
export PATH="`$PREFIX/bin:`$PATH"
export HOME="$RemoteHome"
"`$HOME/portfolio.sh" start
"`$HOME/portfolio.sh" status
"@
        foreach ($l in $startRes.Lines) { Write-Info $l }
        if ($startRes.ExitCode -ne 0) {
            throw "Failed to start portfolio services via ~/portfolio.sh start (exit $($startRes.ExitCode))."
        }
        Write-Pass "Services started and verified."
    }

    Write-Phase "Deployment Complete"
    Write-Pass "Pure-JS portfolio build deployed to $TargetSerial ($RemoteHome/portfolio/app) with native Android ARM64 backend dependencies verified."
} finally {
    if ($RemoteTmpPushed -and -not [string]::IsNullOrWhiteSpace($TargetSerial)) {
        try {
            & adb -s $TargetSerial shell "rm -f ""$RemoteTmpArchive""" | Out-Null
        } catch {
            Write-WarnLine "Could not clean up remote temp archive $RemoteTmpArchive."
        }
    }

    if (-not $KeepStage -and (Test-Path -LiteralPath $RunStageDir)) {
        try {
            Remove-Item -LiteralPath $RunStageDir -Recurse -Force -ErrorAction Stop
        } catch {
            Write-WarnLine "Could not clean up local staging directory $RunStageDir."
        }
    }
}
