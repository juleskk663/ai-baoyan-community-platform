@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0setup-environment.ps1" -NoLaunch
if errorlevel 1 goto failed
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0website.ps1" -Action restart
:failed
if errorlevel 1 pause
