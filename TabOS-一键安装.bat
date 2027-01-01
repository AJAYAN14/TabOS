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
set "OLD_VERSION="
set "IS_UPDATE=0"
set "AUTO_MODE=0"

for %%A in (%*) do (
    if /I "%%~A"=="--auto" set "AUTO_MODE=1"
    if /I "%%~A"=="/auto" set "AUTO_MODE=1"
    if /I "%%~A"=="-auto" set "AUTO_MODE=1"
)

title %EXT_NAME% 浏览器扩展一键安装引导
echo ============================================================
echo   %EXT_NAME% 浏览器扩展一键安装引导
echo ============================================================
if "%AUTO_MODE%"=="1" echo   [自动模式] 将跳过交互确认并直接部署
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
        echo 请检查网络（或稍后重试），也可前往以下地址手动下载 TabOS-extension.zip 并放到本脚本旁后重试：
        echo https://github.com/AJAYAN14/TabOS/releases/latest
        echo.
        if not "%AUTO_MODE%"=="1" pause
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
    if not "%AUTO_MODE%"=="1" pause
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
if "%AUTO_MODE%"=="1" (
    set "CHOICE=%DEFAULT_INDEX%"
    echo   [自动模式] 已自动选择: [%DEFAULT_INDEX%]
) else (
    set /p "CHOICE=直接按回车使用 [%DEFAULT_INDEX%]，或输入编号 (0-%COUNT%): "
    if "%CHOICE%"=="" set "CHOICE=%DEFAULT_INDEX%"
)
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

if exist "%TARGET_DIR%\manifest.json" (
    set "IS_UPDATE=1"
    for /f "usebackq delims=" %%V in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "(Get-Content -LiteralPath '%TARGET_DIR%\manifest.json' -Raw -Encoding UTF8 | ConvertFrom-Json).version"`) do (
        set "OLD_VERSION=%%V"
    )
)

if exist "%TARGET_DIR%" (
    rmdir /s /q "%TARGET_DIR%" >nul 2>&1
)
mkdir "%TARGET_DIR%" >nul 2>&1

if "%INSTALL_MODE%"=="zip" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%TARGET_DIR%' -Force"
    if errorlevel 1 (
        echo [错误] 解压失败，请确认压缩包文件完好。
        if not "%AUTO_MODE%"=="1" pause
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
        if not "%AUTO_MODE%"=="1" pause
        exit /b 1
    )
)

if not exist "%TARGET_DIR%\manifest.json" (
    echo [错误] 部署后的目录中未找到 manifest.json，请检查构建产物。
    if not "%AUTO_MODE%"=="1" pause
    exit /b 1
)

:: 4. 复制路径到剪贴板并打开浏览器扩展页
echo.
if "%IS_UPDATE%"=="1" (
    if defined OLD_VERSION (
        echo [4/4] 更新部署完成！（v%OLD_VERSION% -^> v%EXT_VERSION%）
    ) else (
        echo [4/4] 更新部署完成！
    )
) else (
    echo [4/4] 部署完成！
)
echo %TARGET_DIR%| clip
echo       已将扩展路径复制到剪贴板：
echo       %TARGET_DIR%

if defined SELECTED_EXE (
    echo.
    echo 正在打开 %SELECTED_NAME% 扩展管理页...
    start "" "%SELECTED_EXE%" "%SELECTED_URL%"
    echo.
    echo ============================================================
    if "%IS_UPDATE%"=="1" (
        echo   检测到这是版本更新：
        echo     只需在打开的扩展页找到 TabOS，点击刷新图标即可！
        echo     （如未加载过，请开启开发者模式并拖入 TabOS 文件夹）
    ) else (
        echo   首次安装只需 3 步（推荐直接拖拽文件夹）：
        echo     1. 在打开的页面右上角开启「开发者模式」
        echo     2. 直接将 TabOS 文件夹拖进扩展页，或点「加载已解压的扩展程序」
        echo     3. 若使用弹窗，按 Ctrl + V 粘贴路径并点击「选择文件夹」
    )
    echo ============================================================
    if not "%AUTO_MODE%"=="1" (
        set "TABOS_EXT_NAME=%EXT_NAME%"
        set "TABOS_TARGET_DIR=%TARGET_DIR%"
        set "TABOS_EXT_VERSION=%EXT_VERSION%"
        set "TABOS_OLD_VERSION=%OLD_VERSION%"
        set "TABOS_IS_UPDATE=%IS_UPDATE%"
        set "TABOS_BROWSER_NAME=%SELECTED_NAME%"
        set "TABOS_BROWSER_EXE=%SELECTED_EXE%"
        set "TABOS_BROWSER_URL=%SELECTED_URL%"
        start "" powershell -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; [System.Windows.Forms.Application]::EnableVisualStyles(); $nl=[Environment]::NewLine; $f=New-Object System.Windows.Forms.Form; $f.Text='TabOS 安装引导'; $f.Size=New-Object System.Drawing.Size(440,305); $f.StartPosition='Manual'; $wa=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; $f.Location=New-Object System.Drawing.Point(($wa.Right-460),($wa.Top+40)); $f.TopMost=$true; $f.FormBorderStyle='FixedDialog'; $f.MaximizeBox=$false; $f.MinimizeBox=$false; $f.Font=New-Object System.Drawing.Font('Microsoft YaHei UI',9); $t=New-Object System.Windows.Forms.Label; $t.Location=New-Object System.Drawing.Point(18,16); $t.Size=New-Object System.Drawing.Size(390,26); $t.Font=New-Object System.Drawing.Font('Microsoft YaHei UI',11,[System.Drawing.FontStyle]::Bold); $ver=$env:TABOS_EXT_VERSION; $old=$env:TABOS_OLD_VERSION; if($env:TABOS_IS_UPDATE -eq '1'){$t.Text=('TabOS 更新文件已就绪 (v'+$ver+')')}else{$t.Text=('TabOS 扩展已部署完成 (v'+$ver+')')}; $f.Controls.Add($t); $b=New-Object System.Windows.Forms.Label; $b.Location=New-Object System.Drawing.Point(18,50); $b.Size=New-Object System.Drawing.Size(390,108); $verHint=''; if($old){$verHint='（v'+$old+' -> v'+$ver+'）'}; if($env:TABOS_IS_UPDATE -eq '1'){$msg='已覆盖更新'+$verHint+'。'+$nl+$nl+'1. 在已打开的 '+$env:TABOS_BROWSER_NAME+' 扩展页找到 TabOS'+$nl+'2. 点击卡片右下角的「刷新」图标即可完成更新'+$nl+$nl+'路径已复制：'+$env:TABOS_TARGET_DIR}else{$msg='只需 3 步（本窗口会保持置顶）：'+$nl+$nl+'1. 在 '+$env:TABOS_BROWSER_NAME+' 右上角开启「开发者模式」'+$nl+'2. 点下方「打开文件夹」，把 TabOS 文件夹直接拖进扩展页'+$nl+'   或点「加载已解压的扩展程序」后按 Ctrl + V 粘贴路径'+$nl+'3. 以后更新版本只需重跑本脚本并点刷新图标'}; $b.Text=$msg; $f.Controls.Add($b); $s=New-Object System.Windows.Forms.Label; $s.Location=New-Object System.Drawing.Point(18,166); $s.Size=New-Object System.Drawing.Size(390,20); $s.ForeColor=[System.Drawing.Color]::FromArgb(16,124,16); $s.Text=''; $f.Controls.Add($s); $bc=New-Object System.Windows.Forms.Button; $bc.Text='重新复制路径'; $bc.Location=New-Object System.Drawing.Point(18,196); $bc.Size=New-Object System.Drawing.Size(120,34); $bc.Add_Click({[System.Windows.Forms.Clipboard]::SetText($env:TABOS_TARGET_DIR); $s.Text='已重新复制路径到剪贴板！'}); $f.Controls.Add($bc); $bo=New-Object System.Windows.Forms.Button; $bo.Text='打开文件夹'; $bo.Location=New-Object System.Drawing.Point(150,196); $bo.Size=New-Object System.Drawing.Size(120,34); $bo.Add_Click({Start-Process explorer.exe -ArgumentList ('/select,'+[char]34+$env:TABOS_TARGET_DIR+[char]34)}); $f.Controls.Add($bo); $be=New-Object System.Windows.Forms.Button; $be.Text='再开扩展页'; $be.Location=New-Object System.Drawing.Point(282,196); $be.Size=New-Object System.Drawing.Size(120,34); $be.Add_Click({Start-Process -FilePath $env:TABOS_BROWSER_EXE -ArgumentList $env:TABOS_BROWSER_URL}); $f.Controls.Add($be); $bx=New-Object System.Windows.Forms.Button; $bx.Text='已完成，关闭窗口'; $bx.Location=New-Object System.Drawing.Point(140,236); $bx.Size=New-Object System.Drawing.Size(140,28); $bx.Add_Click({$f.Close()}); $f.Controls.Add($bx); [void]$f.ShowDialog()"
    )
) else (
    echo.
    echo 文件已就绪，请自行在浏览器扩展管理页加载上述路径。
)

echo.
if not "%AUTO_MODE%"=="1" (
    timeout /t 2 >nul 2>&1
)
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
