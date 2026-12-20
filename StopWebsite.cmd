@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0website.ps1" -Action stop
if errorlevel 1 pause
