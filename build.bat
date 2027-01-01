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

echo [1/3] Running unit tests (npm test)...
call npm test
if errorlevel 1 (
  echo.
  echo [ERROR] Tests failed. Build aborted.
  pause
  exit /b 1
)

echo.
echo [2/3] Running type check and extension build (npm run build)...
call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] Build failed. Check the error output above.
  pause
  exit /b 1
)

echo.
echo [3/3] Packaging dist\ into TabOS-extension.zip...
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Test-Path -LiteralPath '%~dp0TabOS-extension.zip') { Remove-Item -LiteralPath '%~dp0TabOS-extension.zip' -Force }; Compress-Archive -Path '%~dp0dist\*' -DestinationPath '%~dp0TabOS-extension.zip' -Force"
if errorlevel 1 (
  echo.
  echo [ERROR] Failed to create TabOS-extension.zip.
  pause
  exit /b 1
)

echo.
echo ========================================
echo   Build and packaging succeeded!
echo   Output dir : %~dp0dist
echo   Release zip: %~dp0TabOS-extension.zip
echo   Reload TabOS in Chrome Extensions.
echo ========================================
echo.
pause
