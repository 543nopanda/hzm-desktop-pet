@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
py -3.11 -m venv local\voice-env || goto done
set "PY=local\voice-env\Scripts\python.exe"
"%PY%" -m pip install --upgrade pip "setuptools<81" wheel || goto done
"%PY%" -m pip install torch==2.11.0 torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cu128 || goto done
"%PY%" -m pip install -r voice\requirements.txt || goto done
"%PY%" -m nltk.downloader -d local\nltk_data cmudict averaged_perceptron_tagger averaged_perceptron_tagger_eng || goto done
"%PY%" voice\prepare.py && "%PY%" assistant_setup.py weights
:done
pause
