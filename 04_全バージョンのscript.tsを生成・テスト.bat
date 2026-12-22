@echo off
setlocal
for /f "tokens=2 delims=:" %%C in ('chcp') do set "TPB_CP=%%C"
if defined TPB_CP chcp 65001 >nul
pushd "%~dp0" || goto :failed
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS and reopen this folder.
  set "RESULT=1"
) else (
  node.exe 92_ビルドツール/build.cjs verify standard && node.exe 92_ビルドツール/build.cjs verify custom
  if errorlevel 1 (set "RESULT=1") else (set "RESULT=0")
)
if not "%RESULT%"=="0" echo BUILD FAILED - do not import previous files.
popd
goto :done
:failed
set "RESULT=1"
:done
if defined TPB_CP chcp %TPB_CP% >nul
if /i not "%~1"=="--no-pause" pause
exit /b %RESULT%
