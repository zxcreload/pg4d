@echo off
setlocal

set ROOT=%~dp0
set TOOLS=%ROOT%tools
set TOOLCHAIN=%ROOT%tools\llvm-mingw-20260505-ucrt-x86_64
set CMAKE_DIR=%ROOT%tools\cmake-4.3.2-windows-x86_64
set CMAKE_ZIP=%TOOLS%\cmake.zip
set CMAKE_URL=https://github.com/Kitware/CMake/releases/download/v4.3.2/cmake-4.3.2-windows-x86_64.zip
set BUILD_DIR=%ROOT%overlay_dll\build
set BUILD_EXT_DIR=%ROOT%overlay_ext\build
set OUT_DIR=%ROOT%deploy
set GAME_DIR=E:\SteamLibrary\steamapps\common\Pixel Gun 3D PC Edition

echo [STEP] Preparing tools...
if not exist "%TOOLS%" mkdir "%TOOLS%"

if not exist "%CMAKE_DIR%\bin\cmake.exe" (
  echo [*] Downloading CMake...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '%CMAKE_URL%' -OutFile '%CMAKE_ZIP%'"
  if errorlevel 1 (
    echo [ERROR] Failed to download CMake.
    exit /b 1
  )
  echo [*] Extracting CMake...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Path '%CMAKE_ZIP%' -DestinationPath '%TOOLS%' -Force"
  if errorlevel 1 (
    echo [ERROR] Failed to extract CMake.
    exit /b 1
  )
)

if not exist "%CMAKE_DIR%\bin\cmake.exe" (
  echo [ERROR] CMake not found: %CMAKE_DIR%\bin\cmake.exe
  exit /b 1
)

if not exist "%TOOLCHAIN%\bin\x86_64-w64-mingw32-g++.exe" (
  echo [ERROR] Compiler not found: %TOOLCHAIN%\bin\x86_64-w64-mingw32-g++.exe
  echo Install llvm-mingw toolchain into: %TOOLCHAIN%
  exit /b 1
)

set PATH=%CMAKE_DIR%\bin;%TOOLCHAIN%\bin;%PATH%

if not exist "%BUILD_DIR%" mkdir "%BUILD_DIR%"
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

echo.
echo [STEP] Building internal overlay DLL...

cmake -S "%ROOT%overlay_dll" -B "%BUILD_DIR%" -G "MinGW Makefiles" ^
  -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_C_COMPILER=x86_64-w64-mingw32-gcc ^
  -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-g++
if errorlevel 1 exit /b 1

cmake --build "%BUILD_DIR%" --config Release -j 4
if errorlevel 1 exit /b 1

copy /Y "%BUILD_DIR%\PG3DOverlay.dll" "%OUT_DIR%\PG3DOverlay.dll" >nul
if errorlevel 1 (
  echo [ERROR] Build succeeded but DLL copy failed.
  exit /b 1
)

copy /Y "%TOOLCHAIN%\bin\libc++.dll" "%OUT_DIR%\libc++.dll" >nul
if errorlevel 1 (
  echo [ERROR] Failed to copy libc++.dll
  exit /b 1
)

copy /Y "%TOOLCHAIN%\bin\libunwind.dll" "%OUT_DIR%\libunwind.dll" >nul
if errorlevel 1 (
  echo [ERROR] Failed to copy libunwind.dll
  exit /b 1
)

copy /Y "%TOOLCHAIN%\bin\libwinpthread-1.dll" "%OUT_DIR%\libwinpthread-1.dll" >nul
if errorlevel 1 (
  echo [ERROR] Failed to copy libwinpthread-1.dll
  exit /b 1
)

echo [OK] Built: %BUILD_DIR%\PG3DOverlay.dll
echo [OK] Copied: %OUT_DIR%\PG3DOverlay.dll
echo [OK] Runtime DLLs copied to deploy folder.

echo.
echo [STEP] Building external overlay EXE...

if not exist "%BUILD_EXT_DIR%" mkdir "%BUILD_EXT_DIR%"

cmake -S "%ROOT%overlay_ext" -B "%BUILD_EXT_DIR%" -G "MinGW Makefiles" ^
  -DCMAKE_BUILD_TYPE=Release ^
  -DCMAKE_C_COMPILER=x86_64-w64-mingw32-gcc ^
  -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-g++
if errorlevel 1 exit /b 1

cmake --build "%BUILD_EXT_DIR%" --config Release -j 4
if errorlevel 1 exit /b 1

copy /Y "%BUILD_EXT_DIR%\PG3DOverlayExt.exe" "%OUT_DIR%\PG3DOverlayExt.exe" >nul
if errorlevel 1 (
  echo [ERROR] Failed to copy PG3DOverlayExt.exe
  exit /b 1
)

:: Runtime DLLs also needed by the EXE (same toolchain).
copy /Y "%TOOLCHAIN%\bin\libc++.dll"         "%OUT_DIR%\" >nul 2>&1
copy /Y "%TOOLCHAIN%\bin\libunwind.dll"       "%OUT_DIR%\" >nul 2>&1
copy /Y "%TOOLCHAIN%\bin\libwinpthread-1.dll" "%OUT_DIR%\" >nul 2>&1

echo [OK] Built: %BUILD_EXT_DIR%\PG3DOverlayExt.exe
echo [OK] Copied: %OUT_DIR%\PG3DOverlayExt.exe

echo.
echo [STEP] Building C# launcher (optional)...
where dotnet >nul 2>&1
if errorlevel 1 (
  echo [WARN] dotnet SDK not found - skipping injector build.
  echo        Install .NET 8 SDK from https://dotnet.microsoft.com/download
) else (
  dotnet publish "%ROOT%injector\injector.csproj" -c Release -r win-x64 --self-contained false -o "%OUT_DIR%"
  if errorlevel 1 (
    echo [WARN] Injector build failed.
  ) else if exist "%OUT_DIR%\PG3DLauncher.exe" (
    echo [OK] Built: %OUT_DIR%\PG3DLauncher.exe
  ) else (
    echo [WARN] dotnet finished but PG3DLauncher.exe was not produced.
  )
)

echo.
echo [STEP] Deploying files to game folder...
if not exist "%GAME_DIR%\Pixel Gun 3D.exe" (
  echo [ERROR] Game executable not found at:
  echo         %GAME_DIR%\Pixel Gun 3D.exe
  exit /b 1
)

copy /Y "%OUT_DIR%\PG3DOverlay.dll" "%GAME_DIR%\PG3DOverlay.dll" >nul
copy /Y "%OUT_DIR%\libc++.dll" "%GAME_DIR%\libc++.dll" >nul
copy /Y "%OUT_DIR%\libunwind.dll" "%GAME_DIR%\libunwind.dll" >nul
copy /Y "%OUT_DIR%\libwinpthread-1.dll" "%GAME_DIR%\libwinpthread-1.dll" >nul
copy /Y "%OUT_DIR%\PG3DOverlayExt.exe" "%GAME_DIR%\PG3DOverlayExt.exe" >nul
if exist "%OUT_DIR%\PG3DLauncher.exe" copy /Y "%OUT_DIR%\PG3DLauncher.exe" "%GAME_DIR%\PG3DLauncher.exe" >nul

if errorlevel 1 (
  echo [ERROR] Failed to copy one or more files to game folder.
  exit /b 1
)

echo [OK] Deploy completed.
echo [OK] Game folder: %GAME_DIR%
echo [DONE] Use only this script: build_overlay.bat

exit /b 0
