@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js LTS.
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  echo Python environment .venv not found. See QUICKSTART.md.
  pause
  exit /b 1
)
if not exist "public\dist\ink.js" (
  echo Compiled files missing. Run npm install and npm run build.
  pause
  exit /b 1
)
echo Open http://localhost:3000/ink in your browser.
echo Keep this window open. Press Ctrl+C to stop.
node server.mjs
pause
