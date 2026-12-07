@echo off
title PLZ Petey - One-Click LIVE Setup
cd /d "%~dp0"
echo.
echo  ==== PLZ Petey : TikTok LIVE one-click setup ====
echo.
where node >nul 2>nul || (echo Node.js 20+ is required. Opening the download page... & start https://nodejs.org & pause & exit /b 1)
echo [1/4] Installing...
call npm install --omit=dev --no-fund --no-audit || (pause & exit /b 1)
if not exist .env copy .env.example .env >nul
echo.
set TT=Plz_petey
set /p TT=[2/4] TikTok username [press Enter for Plz_petey]: 
set NERO=
set /p NERO=       Nero link (e.g. nero.fan/yourname, Enter to skip for now): 
call node scripts\seed.js examples\plz-petey.json %TT% %NERO% || (pause & exit /b 1)
if not exist public\brands\plz-petey.png echo NOTE: put the logo at public\brands\plz-petey.png (the crown shows until then)
echo [3/4] Start automatically when this PC boots...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath(Startup)+\LIVE Autopilot.lnk);$s.TargetPath=%~dp0start-windows.bat;$s.WorkingDirectory=%~dp0;$s.WindowStyle=7;$s.Save()"
echo [4/4] Launching. Download "OBS scenes" on the page that opens, then OBS: Scene Collection - Import.
call start-windows.bat
