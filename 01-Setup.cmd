@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
py -3.11 -m venv local\bot-env || goto done
local\bot-env\Scripts\python.exe -m pip install -r bridge\requirements.txt || goto done
local\bot-env\Scripts\python.exe assistant_setup.py configure
:done
pause
