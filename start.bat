@echo off
REM ============================================================
REM DropScribe — one-click launcher
REM Double-click this file to start the app.
REM ============================================================

cd /d "%~dp0"

if not exist "node_modules" (
  echo [DropScribe] First run — installing dependencies...
  call npm install
  if errorlevel 1 (
    echo.
    echo [DropScribe] npm install failed. Press any key to close.
    pause >nul
    exit /b 1
  )
)

echo [DropScribe] Starting...
call npm start

if errorlevel 1 (
  echo.
  echo [DropScribe] Exited with an error. Press any key to close.
  pause >nul
)
