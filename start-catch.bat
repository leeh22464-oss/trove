@echo off
rem Catch background launcher (no window, survives terminal close)
cd /d "%~dp0"
if not exist data mkdir data
powershell -NoProfile -WindowStyle Hidden -Command "$p = Start-Process node -ArgumentList '--disable-warning=ExperimentalWarning','src\server.js' -WorkingDirectory '%~dp0' -WindowStyle Hidden -PassThru; Set-Content -Path '%~dp0data\catch.pid' -Value $p.Id"
echo.
echo  Catch is running in background: http://127.0.0.1:5173
echo  Closing this window does NOT stop the service.
echo  To stop it, run stop-catch.bat
ping -n 3 127.0.0.1 >nul
