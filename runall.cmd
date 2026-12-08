@echo off
REM Double-click or run "runall [command]" on Windows. Forwards to runall.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0runall.ps1" %*
if "%~1"=="" pause
