@echo off
title LIVE Autopilot
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required. Install the LTS from https://nodejs.org then run this again. & start https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Installing... & call npm install --omit=dev || (pause & exit /b 1))
if not exist .env copy .env.example .env >nul
set "PAGE=http://localhost:3777/"
if exist data\.last-customer (set /p LAST=<data\.last-customer)
if defined LAST set "PAGE=http://localhost:3777/#/launch/%LAST%"
start "" cmd /c "timeout /t 3 >nul & start "" %PAGE%"
:loop
node src\server.js
echo Server stopped - restarting in 5 seconds (close this window to quit)
timeout /t 5 >nul
goto loop
