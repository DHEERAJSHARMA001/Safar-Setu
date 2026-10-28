@echo off
title CVS Platform - Master Launcher
chcp 65001 >nul

:: Execute PowerShell Launcher with ExecutionPolicy Bypass
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"

if %ERRORLEVEL% neq 0 (
    echo.
    echo [ERROR] Launcher encountered an issue. See details above.
    pause
)
