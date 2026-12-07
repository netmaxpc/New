@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20+ is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Installing... & call npm install --omit=dev || (pause & exit /b 1))
if not exist .env copy .env.example .env >nul
start "" http://localhost:3777
:loop
node src\server.js
echo Server stopped - restarting in 5 seconds (close this window to quit)
timeout /t 5 >nul
goto loop
