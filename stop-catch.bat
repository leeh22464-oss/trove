@echo off
rem Stop Catch background service by recorded PID (won't touch other processes)
cd /d "%~dp0"
if exist data\catch.pid (
  for /f "usebackq delims=" %%p in ("data\catch.pid") do taskkill /PID %%p /F >nul 2>&1 && echo Stopped Catch service ^(PID %%p^)
  del data\catch.pid >nul 2>&1
) else (
  echo catch.pid not found - service may not have been started via start-catch.bat
)
echo.
pause
