@echo off
cd /d "%~dp0"
title Gesture Planet

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found.
  echo Please install Node.js or run this project on a computer with Node.js.
  echo.
  pause
  exit /b 1
)

echo.
echo Gesture Planet is starting...
echo Keep this window open while using the page.
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$c = @(Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)[0]; if ($c) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Write-Host 'Closing the old local server...'; Stop-Process -Id $p.Id -Force; Start-Sleep -Milliseconds 500 } else { Write-Host 'Port 5173 is used by another application.'; exit 2 } }"
if errorlevel 1 (
  echo.
  echo Unable to release port 5173.
  echo.
  pause
  exit /b 1
)

node server.js --open

echo.
echo The local server has stopped.
echo Exit code: %errorlevel%
echo.
pause
