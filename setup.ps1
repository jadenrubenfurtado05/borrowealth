# BorroWealth - one-time setup on Windows.
# Run from the project folder:   powershell -ExecutionPolicy Bypass -File .\setup.ps1
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

function Step($msg) { Write-Host "`n== $msg" -ForegroundColor Cyan }

Step "Blockchain (Hardhat) packages"
Set-Location "$root\blockchain"; npm install

Step "Backend (Node/Express) packages"
Set-Location "$root\backend"; npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Write-Host "Created backend\.env" }

Step "Frontend (React) packages"
Set-Location "$root\frontend"; npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env; Write-Host "Created frontend\.env" }

Step "AI service (Python virtual environment)"
Set-Location "$root\ai-service"
if (-not (Test-Path .venv)) { python -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt

Step "Contract tests"
Set-Location "$root\blockchain"; npx hardhat test

Set-Location $root
Write-Host "`nSetup complete. Make sure MongoDB is running, then start everything with:  .\start.ps1" -ForegroundColor Green
