@echo off
title CVS Platform - Service Stopper
chcp 65001 >nul

:: Execute PowerShell Service Stopper with ExecutionPolicy Bypass
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1"
