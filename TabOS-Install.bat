@echo off
setlocal EnableExtensions

:: ============================================================
::  TabOS Browser Extension One-Click Installer (English)
::  Auto-detects current Windows username, installed browsers,
::  and system default browser.
::  Supports: Chrome / Edge / Brave / Vivaldi / Opera
:: ============================================================

set "EXT_NAME=TabOS"
set "RELEASE_ZIP_URL=https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip"
set "DOWNLOAD_ZIP=%TEMP%\TabOS-extension.zip"
set "SCRIPT_DIR=%~dp0"
set "ZIP_FILE="
set "SRC_DIR="
set "INSTALL_MODE="
set "EXT_VERSION="

title %EXT_NAME% Browser Extension Installer
echo ============================================================
echo   %EXT_NAME% Browser Extension One-Click Installer
echo ============================================================
echo.

:: 1. Auto-detect extension source (dist\ -> any .zip with manifest.json -> current dir)
echo [1/4] Detecting %EXT_NAME% extension files...

if exist "%SCRIPT_DIR%dist\manifest.json" (
    set "SRC_DIR=%SCRIPT_DIR%dist"
    set "INSTALL_MODE=dir"
) else if exist "%SCRIPT_DIR%extension.zip" (
    set "ZIP_FILE=%SCRIPT_DIR%extension.zip"
    set "INSTALL_MODE=zip"
) else (
    for /f "usebackq delims=" %%Z in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $dir='%SCRIPT_DIR%'; Get-ChildItem -LiteralPath $dir -Filter '*.zip' -File | ForEach-Object { try { $arc=[IO.Compression.ZipFile]::OpenRead($_.FullName); $has=$arc.Entries | Where-Object { $_.Name -eq 'manifest.json' }; $arc.Dispose(); if($has){ $_.FullName; break } } catch {} }"`) do (
        if not defined ZIP_FILE (
            set "ZIP_FILE=%%Z"
            set "INSTALL_MODE=zip"
        )
    )
)

if not defined INSTALL_MODE if exist "%SCRIPT_DIR%manifest.json" (
    set "SRC_DIR=%SCRIPT_DIR%"
    set "INSTALL_MODE=dir"
)

if not defined INSTALL_MODE (
    echo       Local extension files not found. Downloading latest TabOS-extension.zip from GitHub Releases...
    echo       URL: %RELEASE_ZIP_URL%
    powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '%RELEASE_ZIP_URL%' -OutFile '%DOWNLOAD_ZIP%' -UseBasicParsing -TimeoutSec 60; Add-Type -AssemblyName System.IO.Compression.FileSystem; $arc=[IO.Compression.ZipFile]::OpenRead('%DOWNLOAD_ZIP%'); $has=$arc.Entries | Where-Object { $_.Name -eq 'manifest.json' }; $arc.Dispose(); if(-not $has){ exit 2 } } catch { Write-Host $_.Exception.Message; exit 1 }"
    if errorlevel 1 (
        echo [ERROR] Auto-download failed, or the downloaded archive does not contain manifest.json!
        echo Please check your network, or download TabOS-extension.zip manually and place it next to this script:
        echo https://github.com/AJAYAN14/TabOS/releases/latest
        echo.
        pause
        exit /b 1
    )
    set "ZIP_FILE=%DOWNLOAD_ZIP%"
    set "INSTALL_MODE=zip"
)

if "%INSTALL_MODE%"=="zip" (
    echo       Found archive: "%ZIP_FILE%"
    for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $arc=[IO.Compression.ZipFile]::OpenRead('%ZIP_FILE%'); $e=$arc.Entries | Where-Object { $_.Name -eq 'manifest.json' } | Sort-Object { $_.FullName.Length } | Select-Object -First 1; if($e){ $sr=New-Object IO.StreamReader($e.Open(),[Text.Encoding]::UTF8); $j=$sr.ReadToEnd()|ConvertFrom-Json; $sr.Close(); $j.version }; $arc.Dispose()"`) do (
        set "EXT_VERSION=%%V"
    )
) else (
    echo       Found directory: "%SRC_DIR%"
    for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "(Get-Content -LiteralPath '%SRC_DIR%\manifest.json' -Raw -Encoding UTF8 | ConvertFrom-Json).version"`) do (
        set "EXT_VERSION=%%V"
    )
)

if defined EXT_VERSION (
    echo       Detected version: v%EXT_VERSION%
)
set "TARGET_DIR=%LOCALAPPDATA%\BrowserExtensions\%EXT_NAME%"

:: 2. Detect installed Chromium-based browsers + system default browser
echo.
echo [2/4] Detecting supported browsers...
set "COUNT=0"
set "DEFAULT_PROGID="
for /f "tokens=3" %%P in ('reg query "HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice" /v ProgId 2^>nul') do (
    set "DEFAULT_PROGID=%%P"
)

call :CHECK_BROWSER "Google Chrome" "chrome.exe" "chrome://extensions" "ChromeHTML" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
call :CHECK_BROWSER "Microsoft Edge" "msedge.exe" "edge://extensions" "MSEdgeHTM" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"
call :CHECK_BROWSER "Brave" "brave.exe" "brave://extensions" "BraveHTML" "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe" "%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe" "%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"
call :CHECK_BROWSER "Vivaldi" "vivaldi.exe" "vivaldi://extensions" "VivaldiHTM" "%LOCALAPPDATA%\Vivaldi\Application\vivaldi.exe" "%ProgramFiles%\Vivaldi\Application\vivaldi.exe" "%ProgramFiles(x86)%\Vivaldi\Application\vivaldi.exe"
call :CHECK_BROWSER "Opera" "opera.exe" "opera://extensions" "OperaStable" "%LOCALAPPDATA%\Programs\Opera\opera.exe" "%ProgramFiles%\Opera\opera.exe" "%ProgramFiles(x86)%\Opera\opera.exe"

if "%COUNT%"=="0" (
    echo [ERROR] No supported Chromium-based browser was detected.
    echo.
    pause
    exit /b 1
)

if not defined DEFAULT_INDEX set "DEFAULT_INDEX=1"

echo.
echo   Detected browsers:
for /l %%i in (1,1,%COUNT%) do (
    if "%%i"=="%DEFAULT_INDEX%" (
        call echo   [%%i] %%B_NAME_%%i%%  ^<-- Default
    ) else (
        call echo   [%%i] %%B_NAME_%%i%%
    )
)
echo   [0] Deploy files only (do not open browser)
echo.

:ASK_CHOICE
set "CHOICE="
set /p "CHOICE=Press Enter for [%DEFAULT_INDEX%], or enter a number (0-%COUNT%): "
if "%CHOICE%"=="" set "CHOICE=%DEFAULT_INDEX%"
if "%CHOICE%"=="0" goto DEPLOY_ONLY

set "SELECTED_EXE="
set "SELECTED_NAME="
set "SELECTED_URL="
for /l %%i in (1,1,%COUNT%) do (
    if "%CHOICE%"=="%%i" (
        call set "SELECTED_NAME=%%B_NAME_%%i%%"
        call set "SELECTED_EXE=%%B_EXE_%%i%%"
        call set "SELECTED_URL=%%B_URL_%%i%%"
    )
)
if not defined SELECTED_EXE (
    echo [INFO] Invalid selection. Please try again.
    goto ASK_CHOICE
)

:DEPLOY_ONLY
:: 3. Deploy extension to a stable per-user directory (auto-adapts to any username)
echo.
echo [3/4] Deploying %EXT_NAME% to:
echo       "%TARGET_DIR%"

if exist "%TARGET_DIR%" (
    rmdir /s /q "%TARGET_DIR%" >nul 2>&1
)
mkdir "%TARGET_DIR%" >nul 2>&1

if "%INSTALL_MODE%"=="zip" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%TARGET_DIR%' -Force"
    if errorlevel 1 (
        echo [ERROR] Failed to extract archive. Please verify the .zip file is valid.
        pause
        exit /b 1
    )
    if not exist "%TARGET_DIR%\manifest.json" (
        powershell -NoProfile -ExecutionPolicy Bypass -Command ^
            "$m = Get-ChildItem -LiteralPath '%TARGET_DIR%' -Filter 'manifest.json' -Recurse -File | Select-Object -First 1; " ^
            "if ($m) { $sub = $m.Directory.FullName; Get-ChildItem -LiteralPath $sub -Force | Move-Item -Destination '%TARGET_DIR%' -Force; Remove-Item -LiteralPath $sub -Recurse -Force }"
    )
) else (
    robocopy "%SRC_DIR%" "%TARGET_DIR%" /E /XD .git node_modules /XF *.bat *.crx *.pem CHROMEWEBSTORE.md .env .env.local >nul
    if errorlevel 8 (
        echo [ERROR] Failed to copy extension files.
        pause
        exit /b 1
    )
)

if not exist "%TARGET_DIR%\manifest.json" (
    echo [ERROR] manifest.json was not found in the deployed directory.
    pause
    exit /b 1
)

:: 4. Copy path to clipboard and open the browser extensions page
echo.
echo [4/4] Deployment complete!
echo %TARGET_DIR%| clip
echo       Extension path copied to clipboard:
echo       %TARGET_DIR%

if defined SELECTED_EXE (
    echo.
    echo Opening %SELECTED_NAME% extensions page...
    start "" "%SELECTED_EXE%" "%SELECTED_URL%"
    echo.
    echo ============================================================
    echo   First-time setup (3 quick steps; for updates, just re-run):
    echo     1. Turn on "Developer mode" in the top-right corner
    echo     2. Click "Load unpacked"
    echo     3. Press Ctrl + V to paste the path, then click "Select Folder"
    echo ============================================================
) else (
    echo.
    echo Files are ready. Load the path above in your browser's extensions page.
)

echo.
pause
exit /b 0

:: ------------------------------------------------------------
:: Subroutine: detect browser executable path & default status
:: Args: %1=Name %2=ExeName %3=ExtURL %4=ProgIdKeyword %5..%7=Paths
:: ------------------------------------------------------------
:CHECK_BROWSER
set "FOUND="
for %%P in (%5 %6 %7) do (
    if not defined FOUND (
        if exist "%%~P" (
            set "FOUND=%%~P"
        )
    )
)
if not defined FOUND (
    for /f "tokens=2*" %%A in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~2" /ve 2^>nul') do (
        if exist "%%~B" set "FOUND=%%~B"
    )
)
if not defined FOUND (
    for /f "tokens=2*" %%A in ('reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~2" /ve 2^>nul') do (
        if exist "%%~B" set "FOUND=%%~B"
    )
)
if defined FOUND (
    set /a COUNT+=1
    call set "B_NAME_%%COUNT%%=%~1"
    call set "B_EXE_%%COUNT%%=%FOUND%"
    call set "B_URL_%%COUNT%%=%~3"
    if defined DEFAULT_PROGID (
        echo %DEFAULT_PROGID%| findstr /I "%~4" >nul && (
            call set "DEFAULT_INDEX=%%COUNT%%"
        )
    )
)
exit /b 0
