@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if not exist local\bot-env\Scripts\python.exe (echo Run 01-Setup.cmd first & pause & exit /b 1)
local\bot-env\Scripts\python.exe assistant_setup.py chat
pause
