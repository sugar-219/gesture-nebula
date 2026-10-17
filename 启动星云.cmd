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

node server.js --open
set "SERVER_EXIT_CODE=%errorlevel%"

echo.
echo The local server has stopped.
echo Exit code: %SERVER_EXIT_CODE%
echo.
pause
exit /b %SERVER_EXIT_CODE%
