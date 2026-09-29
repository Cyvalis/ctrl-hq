@echo off
setlocal
cd /d "%~dp0"
echo.
echo =====================================
echo       Building CTRL HQ v0.5.1
echo =====================================
echo.
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail
call npm test
if errorlevel 1 goto :fail
call npm run dist
if errorlevel 1 goto :fail
echo.
echo Build complete. Open the dist folder for the installer.
pause
exit /b 0
:fail
echo.
echo Build failed. Copy the error above into ChatGPT.
pause
exit /b 1
