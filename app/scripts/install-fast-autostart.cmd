@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-fast-autostart.ps1" %*
echo.
pause
