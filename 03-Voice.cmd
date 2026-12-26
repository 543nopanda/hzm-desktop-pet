@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if not defined HZM_VOICE_PY set "HZM_VOICE_PY=local\voice-env\Scripts\python.exe"
if not exist "%HZM_VOICE_PY%" (echo See voice\README.md for GPT-SoVITS setup & pause & exit /b 1)
set "HZM_PROFILE=natural"
if /i "%~1"=="classic" set "HZM_PROFILE=classic"
"%HZM_VOICE_PY%" assistant_setup.py weights && "%HZM_VOICE_PY%" -B -u voice\voice_server.py --host 127.0.0.1 --profile %HZM_PROFILE%
pause
