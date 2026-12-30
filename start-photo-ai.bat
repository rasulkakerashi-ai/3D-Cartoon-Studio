@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required.
  pause
  exit /b 1
)
echo.
echo 3D Cartoon Studio - Secure Photo AI Bridge
echo Your Tripo API key stays in this local process and is never saved in the project.
echo.
set /p TRIPO_API_KEY=Paste your Tripo API key (input is visible):
if "%TRIPO_API_KEY%"=="" (
  echo No API key entered. The bridge was not started.
  pause
  exit /b 1
)
set PHOTO_AI_PORT=4174
node toolsphoto-ai-server.mjs
pause
