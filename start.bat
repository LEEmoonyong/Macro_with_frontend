@echo off
cd /d "%~dp0"
title Macro_with_frontend - Local Server
echo ============================================
echo   Macro_with_frontend  -  Local Server
echo   The browser will open automatically.
echo   Close this window to stop the server.
echo ============================================
echo.

rem 1) Use Node.js if available (fastest)
where node >nul 2>nul
if %errorlevel%==0 (
  echo [Running with Node.js ...]
  node server.js
  goto :eof
)

rem 2) Otherwise use the built-in Windows PowerShell server (no install needed)
echo [Node.js not found - using built-in Windows PowerShell server ...]
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
