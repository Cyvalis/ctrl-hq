@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo Installing CTRL HQ dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)
call npm start
exit /b %errorlevel%
:fail
echo.
echo Setup failed. Copy the error above into ChatGPT.
pause
exit /b 1
