@echo off
rem Starts the game server for devices on the same Wi-Fi. Stop with Ctrl+C.
cd /d "%~dp0"
if not exist "..\roadster.html" (
  echo roadster.html is missing. Building it first ^(needs python^)...
  pushd ..
  python build.py
  popd
)
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org & pause & exit /b 1)
if "%PORT%"=="" set PORT=8080
node server.js
pause
