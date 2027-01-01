@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0dist\index.html" (
  echo Build files are missing. This Windows test package may be incomplete.
  pause
  exit /b 1
)
echo Starting 3D Cartoon Studio at http://127.0.0.1:8765
start "" http://127.0.0.1:8765
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 -m http.server 8765 --directory "%~dp0dist"
  goto :eof
)
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8765 --directory "%~dp0dist"
  goto :eof
)
echo Python 3 was not found. Install Python 3 or run this package through another local HTTP server.
pause
