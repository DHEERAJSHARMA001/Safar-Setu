# Commercial Vehicle Safety Platform - PowerShell Service Stopper
$ErrorActionPreference = "SilentlyContinue"

Write-Host ""
Write-Host "=====================================================================" -ForegroundColor Yellow
Write-Host "   Commercial Vehicle Safety & Violation Detection System" -ForegroundColor Yellow
Write-Host "   Stopping All Background Services (FastAPI & Vite)..." -ForegroundColor Yellow
Write-Host "=====================================================================" -ForegroundColor Yellow
Write-Host ""

$stoppedAny = $false

# 1. Terminate process on Port 8000 (FastAPI Backend)
Write-Host "[1/3] Checking Port 8000 (FastAPI Backend)..." -ForegroundColor Cyan
$p8000 = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
if ($p8000) {
    foreach ($pidToKill in $p8000) {
        Write-Host "     Stopping backend process on port 8000 (PID: $pidToKill)..." -ForegroundColor Yellow
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
        $stoppedAny = $true
    }
} else {
    Write-Host "     Port 8000 is clean (no active process)." -ForegroundColor Gray
}

# 2. Terminate process on Port 5173 (Vite Frontend PWA)
Write-Host ""
Write-Host "[2/3] Checking Port 5173 (Vite Frontend PWA)..." -ForegroundColor Cyan
$p5173 = Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
if ($p5173) {
    foreach ($pidToKill in $p5173) {
        Write-Host "     Stopping frontend process on port 5173 (PID: $pidToKill)..." -ForegroundColor Yellow
        Stop-Process -Id $pidToKill -Force -ErrorAction SilentlyContinue
        $stoppedAny = $true
    }
} else {
    Write-Host "     Port 5173 is clean (no active process)." -ForegroundColor Gray
}

# 3. Close titled console windows if open
Write-Host ""
Write-Host "[3/3] Closing CVS service terminal windows..." -ForegroundColor Cyan
Get-Process cmd -ErrorAction SilentlyContinue | Where-Object { 
    $_.MainWindowTitle -like "CVS Backend*" -or $_.MainWindowTitle -like "CVS Frontend*" 
} | Stop-Process -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host "   ALL CVS SERVICES HAVE BEEN STOPPED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "   Ports 8000 and 5173 are now free." -ForegroundColor Green
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host ""
Start-Sleep -Seconds 2
