@echo off
setlocal

cd /d "%~dp0"

echo ========================================
echo   TabOS One-Click Test and Build
echo ========================================
echo.

if not exist "node_modules" (
  echo [0/2] node_modules not found. Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Please check Node.js and network.
    pause
    exit /b 1
  )
  echo.
)

echo [1/2] Running unit tests (npm test)...
call npm test
if errorlevel 1 (
  echo.
  echo [ERROR] Tests failed. Build aborted.
  pause
  exit /b 1
)

echo.
echo [2/2] Running type check and extension build (npm run build)...
call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] Build failed. Check the error output above.
  pause
  exit /b 1
)

echo.
echo ========================================
echo   Build succeeded! Output: %~dp0dist
echo   Reload TabOS in Chrome Extensions.
echo ========================================
echo.
pause
