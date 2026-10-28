# Commercial Vehicle Safety Platform - PowerShell Launcher
$ErrorActionPreference = "Continue"

Write-Host ""
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host "   Commercial Vehicle Safety & Violation Detection System" -ForegroundColor Green
Write-Host "   Starting Backend (FastAPI) and Frontend (Vite PWA)..." -ForegroundColor Green
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host ""

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $projectRoot) { $projectRoot = (Get-Location).Path }
Set-Location $projectRoot

$pythonExe = Join-Path $projectRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
    Write-Host "[ERROR] Python virtual environment not found at: $pythonExe" -ForegroundColor Red
    Write-Host "Please set up the environment with: python -m venv .venv" -ForegroundColor Yellow
    Exit 1
}

# Check frontend node_modules
$nodeModules = Join-Path $projectRoot "frontend\node_modules"
if (-not (Test-Path $nodeModules)) {
    Write-Host "[INFO] frontend\node_modules not found. Installing dependencies..." -ForegroundColor Yellow
    Set-Location (Join-Path $projectRoot "frontend")
    npm install
    Set-Location $projectRoot
}

# Clean previous stale instances if any
$p8000 = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
if ($p8000) {
    foreach ($pidToKill in $p8000) {
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
    }
}
$p5173 = Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
if ($p5173) {
    foreach ($pidToKill in $p5173) {
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
    }
}

# 1. Start FastAPI Backend in new window
Write-Host "[1/2] Launching FastAPI Backend on http://0.0.0.0:8000 ..." -ForegroundColor Cyan
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title CVS Backend (FastAPI) && cd /d `"$projectRoot\backend`" && `"$pythonExe`" -m uvicorn main:app --reload --port 8000 --host 0.0.0.0" -WindowStyle Normal

Start-Sleep -Seconds 2

# 2. Start Vite Frontend in new window
Write-Host "[2/2] Launching Vite Frontend on https://0.0.0.0:5173 ..." -ForegroundColor Cyan
Start-Process -FilePath "cmd.exe" -ArgumentList "/k title CVS Frontend (Vite PWA) && cd /d `"$projectRoot\frontend`" && npm run dev -- --host 0.0.0.0" -WindowStyle Normal

Start-Sleep -Seconds 2

# Detect Wi-Fi / Local IPv4
$wifiIPs = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { 
    $_.InterfaceAlias -notlike "*Loopback*" -and 
    $_.InterfaceAlias -notlike "*Virtual*" -and 
    $_.IPAddress -notlike "169.254*" 
} | Select-Object -ExpandProperty IPAddress

Write-Host ""
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host "   SERVICES ACTIVE AND RUNNING!" -ForegroundColor Green
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host "  💻 Local PC Browser:   https://localhost:5173/" -ForegroundColor White
Write-Host "  📋 API Documentation:  http://localhost:8000/docs" -ForegroundColor White
Write-Host "  🩺 Backend Health:     http://localhost:8000/api/health" -ForegroundColor White
Write-Host ""
Write-Host "  📱 Mobile Phone Access (Connect phone to same Wi-Fi):" -ForegroundColor White
if ($wifiIPs) {
    foreach ($ip in $wifiIPs) {
        Write-Host "     * https://${ip}:5173/" -ForegroundColor Yellow
    }
} else {
    Write-Host "     * Check the IP address displayed in the Vite console window." -ForegroundColor Yellow
}
Write-Host ""
Write-Host "  To stop all services anytime, run: .\stop.ps1 or double-click stop.bat" -ForegroundColor Cyan
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host ""
