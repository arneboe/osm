@echo off
rem Builds Open Sound Meter from this folder into app\ and prepares the bridge for Claude. Run it again after a git pull.
rem Needed: Visual Studio Build Tools 2022 with C++, Qt 5.15.2, Node.js, Python. If one is missing, the command to install it is shown.
rem Other places can be given with the variables QT, VS and OUT (folder for temporary files).
setlocal
set "SRC=%~dp0"
set "SRC=%SRC:~0,-1%"
set "APP=%SRC%\app"
if not defined QT set "QT=C:\Qt\5.15.2\msvc2019_64"
if not defined OUT set "OUT=%LOCALAPPDATA%\osm-build"
set "WEBVIEW2_VERSION=1.0.4443.33"
rem the same package as nuget.org lists it with its SHA-512, checked on 2026-12-27
set "WEBVIEW2_SHA256=a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b"
set "ASIO_VERSION=2.3.5_2026-12-10"
set "ASIO_SHA256=ef5c3d2d6ce0ee83adfd90dad9fc1c77a7e0e82e46218312ff610919503d8da6"
set "MISSING="

if not defined VS for /f "usebackq delims=" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -products * -latest -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2^>nul`) do set "VS=%%i"
if not exist "%VS%\VC\Auxiliary\Build\vcvars64.bat" (
    set MISSING=1
    echo Missing: C++ compiler. Install it with
    echo   winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
)
if not exist "%QT%\bin\qmake.exe" (
    set MISSING=1
    echo Missing: Qt 5.15.2 in %QT%. Install it with Python and
    echo   pip install aqtinstall
    echo   python -m aqt install-qt windows desktop 5.15.2 win64_msvc2019_64 -O C:\Qt
)
where node >nul 2>nul || (
    set MISSING=1
    echo Missing: Node.js 24. Install it with
    echo   winget install OpenJS.NodeJS.LTS
)
rem not simply "python": other programs bring their own along, and Windows has a fake one that opens the store
if not defined PYTHON for /f "usebackq delims=" %%i in (`py -3 -c "import sys;print(sys.executable)" 2^>nul`) do set "PYTHON=%%i"
if not defined PYTHON (
    set MISSING=1
    echo Missing: Python 3. Install it with
    echo   winget install Python.Python.3.14
)
if defined MISSING echo Then open a new window and start build.cmd again.& exit /b 1
node -e "const [a,b]=process.versions.node.split('.');process.exit(a>22||(a==22&&b>=18)?0:1)" || (echo Node.js is too old, at least 22.18 is needed: winget upgrade OpenJS.NodeJS.LTS& exit /b 1)
"%PYTHON%" -c "import sys;sys.exit(sys.version_info<(3,12))" || (echo Python is too old, at least 3.12 is needed: winget install Python.Python.3.14& exit /b 1)

if not exist "%OUT%" mkdir "%OUT%"
if not defined WEBVIEW2_SDK set "WEBVIEW2_SDK=%OUT%\webview2-%WEBVIEW2_VERSION%"
if exist "%WEBVIEW2_SDK%\build\native\include\WebView2.h" goto asio
echo Loading the WebView2 SDK from Microsoft
curl -sSfL --retry 4 --retry-all-errors -o "%OUT%\webview2.zip" https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/%WEBVIEW2_VERSION% || exit /b 1
certutil -hashfile "%OUT%\webview2.zip" SHA256 | findstr /i "%WEBVIEW2_SHA256%" >nul || (echo The WebView2 SDK which was loaded is not the expected one, its SHA-256 differs& exit /b 1)
if not exist "%WEBVIEW2_SDK%" mkdir "%WEBVIEW2_SDK%"
"%SystemRoot%\System32\tar.exe" -xf "%OUT%\webview2.zip" -C "%WEBVIEW2_SDK%" || exit /b 1

:asio
if not defined ASIO_SDK set "ASIO_SDK=%OUT%\asio-%ASIO_VERSION%"
if exist "%ASIO_SDK%\common\asio.h" goto compile
echo Loading the ASIO SDK from Steinberg
curl -sSfL --retry 4 --retry-all-errors -o "%OUT%\asio.zip" https://download.steinberg.net/sdk_downloads/ASIO-SDK_%ASIO_VERSION%.zip || goto noasio
certutil -hashfile "%OUT%\asio.zip" SHA256 | findstr /i "%ASIO_SHA256%" >nul || goto noasio
if not exist "%ASIO_SDK%" mkdir "%ASIO_SDK%"
"%SystemRoot%\System32\tar.exe" -xf "%OUT%\asio.zip" -C "%ASIO_SDK%" --strip-components 1 ASIOSDK/common ASIOSDK/host ASIOSDK/LICENSE.txt && goto compile
:noasio
echo The ASIO SDK could not be loaded. Open Sound Meter is built without ASIO and uses the audio devices of Windows.

:compile
echo Building Open Sound Meter, the first time takes a few minutes
call "%VS%\VC\Auxiliary\Build\vcvars64.bat" >nul 2>nul || exit /b 1
set "PATH=%QT%\bin;%PATH%"
rem two cores stay free
set /a JOBS=%NUMBER_OF_PROCESSORS%-2
if %JOBS% LSS 1 set JOBS=1
set "CL=/MP%JOBS%"
cd /d "%OUT%" || exit /b 1
rem qmake and nmake do not get along with spaces, so such a folder gets a second name without them
set "PROJECT=%SRC%"
if exist src rmdir src
if not "%SRC: =%"=="%SRC%" (
    mklink /j src "%SRC%" >nul || exit /b 1
    set "PROJECT=src"
)
qmake -o Makefile "%PROJECT%\OpenSoundMeter.pro" -spec win32-msvc "CONFIG+=release" "CONFIG-=debug" >"%OUT%\build.log" 2>&1 || goto failed
rem nmake does not notice when ASIO is added or missing
if exist release\client.obj del release\client.obj
nmake /nologo >>"%OUT%\build.log" 2>&1 || goto failed

if not exist "%APP%" mkdir "%APP%"
copy /y "%OUT%\release\OpenSoundMeter.exe" "%APP%" >nul || (echo app\OpenSoundMeter.exe could not be replaced. Close Open Sound Meter and start build.cmd again.& exit /b 1)
windeployqt --release --qmldir "%SRC%\qml" --no-translations "%APP%\OpenSoundMeter.exe" >"%OUT%\windeployqt.log" 2>&1 || (echo windeployqt failed, see %OUT%\windeployqt.log& exit /b 1)

echo Preparing the bridge
cd /d "%SRC%\bridge" || exit /b 1
rem Claude itself is part of the VS Code extension, so the optional copy of it (300 MB) is not needed
if exist node_modules\typescript (call npm install --no-audit --no-fund --loglevel=error) else (call npm ci --omit=dev --omit=optional --no-audit --no-fund --loglevel=error)
if errorlevel 1 echo The packages of the bridge could not be loaded.& exit /b 1
if not exist .venv\Scripts\python.exe "%PYTHON%" -m venv .venv || (echo The Python environment could not be created.& exit /b 1)
.venv\Scripts\python.exe -m pip install --quiet --disable-pip-version-check --only-binary :all: -r analysis\requirements.txt || (echo The Python packages could not be loaded.& exit /b 1)
echo BUILD OK - start it with "Start OSM.cmd"
exit /b 0

:failed
findstr /r /c:"error [CL]" /c:"fatal error" "%OUT%\build.log"
echo The build failed, the complete output is in %OUT%\build.log
exit /b 1
