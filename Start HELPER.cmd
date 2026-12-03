@echo off
setlocal
cd /d "%~dp0"
if not exist "tools\open-local.mjs" (
  echo Open the already-extracted HELPER Local folder and run this launcher there.
  pause
  exit /b 1
)
set "NODE_OPTIONS=--preserve-symlinks --preserve-symlinks-main"
node.exe tools\open-local.mjs
if errorlevel 1 (
  echo HELPER could not start. If it is already running, open http://127.0.0.1:8787/workspace.html
  pause
  exit /b 1
)
