@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo CTRL HQ needs Node.js LTS installed first.
  echo Download it from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules\electron\dist\electron.exe (
  echo Installing CTRL HQ desktop runtime...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Installation failed. Check your internet connection and run this file again.
    pause
    exit /b 1
  )
)
call npm start
