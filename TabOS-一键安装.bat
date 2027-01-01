@echo off
chcp 65001 >nul
setlocal EnableExtensions

:: ============================================================
::  TabOS 浏览器扩展一键安装引导脚本 (中文版)
::  自动检测当前 Windows 用户名、已安装浏览器与系统默认浏览器
::  支持 Chrome / Edge / Brave / Vivaldi / Opera
:: ============================================================

set "EXT_NAME=TabOS"
set "RELEASE_ZIP_URL=https://github.com/AJAYAN14/TabOS/releases/latest/download/TabOS-extension.zip"
set "DOWNLOAD_ZIP=%TEMP%\TabOS-extension.zip"
set "SCRIPT_DIR=%~dp0"
set "ZIP_FILE="
set "SRC_DIR="
set "INSTALL_MODE="
set "EXT_VERSION="

title %EXT_NAME% 浏览器扩展一键安装引导
echo ============================================================
echo   %EXT_NAME% 浏览器扩展一键安装引导
echo ============================================================
echo.

:: 1. 自动检测扩展源（优先 dist\ -> 任意含 manifest.json 的 .zip -> 当前目录）
echo [1/4] 正在检测 %EXT_NAME% 扩展文件...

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
    echo       本地未检测到扩展文件，正在从 GitHub Releases 下载最新 TabOS-extension.zip...
    echo       下载地址: %RELEASE_ZIP_URL%
    powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '%RELEASE_ZIP_URL%' -OutFile '%DOWNLOAD_ZIP%' -UseBasicParsing -TimeoutSec 60; Add-Type -AssemblyName System.IO.Compression.FileSystem; $arc=[IO.Compression.ZipFile]::OpenRead('%DOWNLOAD_ZIP%'); $has=$arc.Entries | Where-Object { $_.Name -eq 'manifest.json' }; $arc.Dispose(); if(-not $has){ exit 2 } } catch { Write-Host $_.Exception.Message; exit 1 }"
    if errorlevel 1 (
        echo [错误] 自动下载失败，或下载的压缩包中不包含 manifest.json！
        echo 请检查网络，或前往以下地址手动下载 TabOS-extension.zip 并放到本脚本旁后重试：
        echo https://github.com/AJAYAN14/TabOS/releases/latest
        echo.
        pause
        exit /b 1
    )
    set "ZIP_FILE=%DOWNLOAD_ZIP%"
    set "INSTALL_MODE=zip"
)

if "%INSTALL_MODE%"=="zip" (
    echo       已找到压缩包: "%ZIP_FILE%"
    for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $arc=[IO.Compression.ZipFile]::OpenRead('%ZIP_FILE%'); $e=$arc.Entries | Where-Object { $_.Name -eq 'manifest.json' } | Sort-Object { $_.FullName.Length } | Select-Object -First 1; if($e){ $sr=New-Object IO.StreamReader($e.Open(),[Text.Encoding]::UTF8); $j=$sr.ReadToEnd()|ConvertFrom-Json; $sr.Close(); $j.version }; $arc.Dispose()"`) do (
        set "EXT_VERSION=%%V"
    )
) else (
    echo       已找到扩展目录: "%SRC_DIR%"
    for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "(Get-Content -LiteralPath '%SRC_DIR%\manifest.json' -Raw -Encoding UTF8 | ConvertFrom-Json).version"`) do (
        set "EXT_VERSION=%%V"
    )
)

if defined EXT_VERSION (
    echo       识别版本: v%EXT_VERSION%
)
set "TARGET_DIR=%LOCALAPPDATA%\BrowserExtensions\%EXT_NAME%"

:: 2. 检测本机已安装的 Chromium 内核浏览器 + 系统默认浏览器
echo.
echo [2/4] 正在自动检测本机支持的浏览器...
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
    echo [错误] 未检测到支持的 Chromium 内核浏览器。
    echo.
    pause
    exit /b 1
)

if not defined DEFAULT_INDEX set "DEFAULT_INDEX=1"

echo.
echo   检测到以下浏览器：
for /l %%i in (1,1,%COUNT%) do (
    if "%%i"=="%DEFAULT_INDEX%" (
        call echo   [%%i] %%B_NAME_%%i%%  ^<-- 默认
    ) else (
        call echo   [%%i] %%B_NAME_%%i%%
    )
)
echo   [0] 仅部署文件，不打开浏览器
echo.

:ASK_CHOICE
set "CHOICE="
set /p "CHOICE=直接按回车使用 [%DEFAULT_INDEX%]，或输入编号 (0-%COUNT%): "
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
    echo [提示] 无效的编号，请重新输入。
    goto ASK_CHOICE
)

:DEPLOY_ONLY
:: 3. 部署扩展到当前用户的固定目录（自动适配任意用户名）
echo.
echo [3/4] 正在部署 %EXT_NAME% 到固定目录：
echo       "%TARGET_DIR%"

if exist "%TARGET_DIR%" (
    rmdir /s /q "%TARGET_DIR%" >nul 2>&1
)
mkdir "%TARGET_DIR%" >nul 2>&1

if "%INSTALL_MODE%"=="zip" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%TARGET_DIR%' -Force"
    if errorlevel 1 (
        echo [错误] 解压失败，请确认压缩包文件完好。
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
        echo [错误] 复制扩展文件失败。
        pause
        exit /b 1
    )
)

if not exist "%TARGET_DIR%\manifest.json" (
    echo [错误] 部署后的目录中未找到 manifest.json，请检查构建产物。
    pause
    exit /b 1
)

:: 4. 复制路径到剪贴板并打开浏览器扩展页
echo.
echo [4/4] 部署完成！
echo %TARGET_DIR%| clip
echo       已将扩展路径复制到剪贴板：
echo       %TARGET_DIR%

if defined SELECTED_EXE (
    echo.
    echo 正在打开 %SELECTED_NAME% 扩展管理页...
    start "" "%SELECTED_EXE%" "%SELECTED_URL%"
    echo.
    echo ============================================================
    echo   首次安装只需 3 步（以后更新只需重跑本脚本）：
    echo     1. 在打开的页面右上角开启「开发者模式」
    echo     2. 点击「加载已解压的扩展程序」
    echo     3. 按 Ctrl + V 粘贴路径，点击「选择文件夹」即可
    echo ============================================================
) else (
    echo.
    echo 文件已就绪，请自行在浏览器扩展管理页加载上述路径。
)

echo.
pause
exit /b 0

:: ------------------------------------------------------------
:: 子程序：检测浏览器路径及是否为默认浏览器
:: 参数：%1=名称 %2=进程名 %3=扩展页URL %4=ProgId关键字 %5..%7=常见路径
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
