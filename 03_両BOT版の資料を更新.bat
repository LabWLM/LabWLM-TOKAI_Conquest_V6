@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS and reopen this folder.
  set "RESULT=1"
) else (
  node.exe 92_BuildTools/build.cjs docs standard && node.exe 92_BuildTools/build.cjs docs custom
  if errorlevel 1 (set "RESULT=1") else (set "RESULT=0")
)
if not "%RESULT%"=="0" echo Documentation refresh failed.
popd
if /i not "%~1"=="--no-pause" pause
exit /b %RESULT%
