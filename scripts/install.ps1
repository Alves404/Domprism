<#
.SYNOPSIS
    Domprism v2.2 — 1-Line Copy-Paste Bootstrapper (Windows PowerShell)
.DESCRIPTION
    Clones or updates Alves404/Domprism and launches the 10-second Multi-IDE
    Quickstart (installing Skills + MCP immediately and deferring 1.7 GB weights
    to automatic on-demand startup).
    Quick Install:
      irm https://raw.githubusercontent.com/Alves404/Domprism/master/scripts/install.ps1 | iex
#>

$ErrorActionPreference = "Stop"

$RepoUrl = if ($env:DOMPRISM_REPO_URL) { $env:DOMPRISM_REPO_URL } else { "https://github.com/Alves404/Domprism.git" }
$InstallDir = if ($env:DOMPRISM_DIR) { $env:DOMPRISM_DIR } else { Join-Path $HOME "Domprism" }

Write-Host "============================================================================" -ForegroundColor Cyan
Write-Host "  DOMPRISM v2.2 — ZERO-WAIT QUICK INSTALLER (WINDOWS)" -ForegroundColor Cyan
Write-Host "============================================================================" -ForegroundColor Cyan

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Git is not installed or not in PATH. Install from https://git-scm.com" -ForegroundColor Red
    exit 1
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js (v18+) is not installed. Install from https://nodejs.org" -ForegroundColor Red
    exit 1
}

$NodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) {
    Write-Host "[ERROR] Detected Node.js $(node -v). Domprism requires Node.js v18 or newer." -ForegroundColor Red
    exit 1
}

if (Test-Path (Join-Path $InstallDir ".git")) {
    Write-Host "[*] Existing Domprism repository found at $InstallDir. Pulling latest changes..." -ForegroundColor Yellow
    git -C $InstallDir pull --ff-only
} else {
    Write-Host "[>] Cloning Domprism into $InstallDir..." -ForegroundColor Yellow
    git clone $RepoUrl $InstallDir
}

Set-Location $InstallDir

if ($env:DOMPRISM_FULL -eq "1") {
    npm run setup:all
    npm run doctor
} elseif ($env:DOMPRISM_AUTO -eq "1") {
    node "$InstallDir\bin\domprism.js" --quickstart --yes
} else {
    node "$InstallDir\bin\domprism.js" --quickstart
}

Write-Host ""
Write-Host "============================================================================" -ForegroundColor Green
Write-Host "  Domprism is ready at: $InstallDir" -ForegroundColor Green
Write-Host "  • Watch 5-second live browser demo:   cd `"$InstallDir`"; npm run demo" -ForegroundColor Green
Write-Host "  • Open interactive CLI control panel: cd `"$InstallDir`"; npm start" -ForegroundColor Green
Write-Host "============================================================================" -ForegroundColor Green
