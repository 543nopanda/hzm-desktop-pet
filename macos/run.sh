#!/bin/bash
# Shared by Finder launchers and direct source checkouts. The .app is read-only.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export PYTHONUTF8=1
export PYTHONDONTWRITEBYTECODE=1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/3.11/bin"
export HZM_DESKTOP_DATA="$HOME/Library/Application Support/HzmDesktopPet"
venv="$HZM_DESKTOP_DATA/local/bot-env"
python="$venv/bin/python"
mkdir -p "$HZM_DESKTOP_DATA/bridge/music"
need_python() {
    if ! command -v python3.11 >/dev/null; then
        echo '请从 https://www.python.org/downloads/macos/ 安装 Python 3.11，再重新打开此脚本。' >&2
        exit 1
    fi
}

case "$1" in
    setup)
        need_python
        echo "对话配置和记忆将保存在 $HZM_DESKTOP_DATA"
        python3.11 -m venv "$venv"
        "$python" -m pip install -r bridge/requirements.txt
        "$python" -m pip check
        "$python" -c 'import onnxruntime,fastembed,websockets'
        exec "$python" assistant_setup.py configure
        ;;
    chat)
        if [[ ! -x "$python" || ! -f "$HZM_DESKTOP_DATA/local/settings.json" ]]; then
            echo '请先运行 01-Setup.command 完成对话配置。' >&2
            exit 1
        fi
        exec "$python" assistant_setup.py chat
        ;;
    music)
        need_python
        exec python3.11 assistant_setup.py music
        ;;
    *)
        echo '请选择 setup、chat 或 music。' >&2
        exit 2
        ;;
esac
