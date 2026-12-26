"""灰泽满桌宠的可选本地服务。命令行和日志中均不传 API 密钥。"""
import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.request
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
# The macOS launchers keep configuration, memories and music outside the bundle.
DATA = Path(os.environ.get('HZM_DESKTOP_DATA', ROOT))
LOCAL = DATA / 'local'
SETTINGS = LOCAL / 'settings.json'
BOT = ROOT / 'vendor/Hzm-AI-Bot'
BRIDGE = ROOT / 'bridge'
PAGE = ROOT / 'hazel/haizawa_mitsuru_live2d.html'
EMBED = 'BAAI/bge-small-zh-v1.5'
GEMINI = 'https://generativelanguage.googleapis.com/v1beta'
WEIGHTS = {
    'hazel_v5_expressive_gpt-e6.ckpt': '092d64500b6b687d1d65fcbd575d6a77bed02199592d621f22d082a5c72f83eb',
    'hazel_v5dev_lastmonth_clean2_e2_s1156.pth': '7cc3053213d571e0dd4d646b01f1a37397ae7ecc752be01f42cdc96f45d99b81',
}


def check_url(url):
    p = urlsplit(url)
    local = p.hostname in ('127.0.0.1', 'localhost', '::1')
    if (not p.hostname or p.username or p.password or p.query or p.fragment or
            (p.scheme != 'https' and not (local and p.scheme == 'http'))):
        raise SystemExit('请使用 HTTPS 地址或本机 HTTP 地址，不要在地址中填入密钥。')
    return local


def configure():
    print('只向你选择的服务提交聊天及相关上下文。密钥明文保存在 local/settings.json，请勿分享。')
    url = input('兼容 OpenAI 的 Base URL（含 /v1）或输入 gemini 使用 Google 原生服务：').strip().rstrip('/')
    if url.lower() == 'gemini':
        url = GEMINI
    local = check_url(url)
    model = input('服务商提供的聊天模型 ID：').strip()
    key = getpass.getpass('API Key（本机无鉴权可留空）：').strip()
    if not model or not (key or local):
        raise SystemExit('缺少模型名或密钥，未修改配置。')
    LOCAL.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = SETTINGS.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(url=url, model=model, key=key or 'local'), indent=2), 'utf8')
    tmp.replace(SETTINGS)
    launcher = '02-Chat.command' if sys.platform == 'darwin' else '02-Chat.cmd'
    print(f'已保存。接下来运行 {launcher}，修改配置后需重启对话。')


def chat_env(cfg):
    url = cfg['url']
    check_url(url)
    env = os.environ.copy()
    for name in ('OPENAI', 'REPLY', 'AUX'):
        env[name + '_API_BASE'] = url
        env[name + '_API_KEY'] = cfg['key']
        env[name + '_MODEL'] = cfg.get(name.lower() + '_model') or cfg['model']
    env['GEMINI_API_KEY'] = cfg['key'] if url == GEMINI else ''
    env.update(HZM_EMBED_BASE_URL='http://127.0.0.1:8090/v1', HZM_EMBED_MODEL=EMBED,
               ZHIPU_API_KEY='local-embed', INJECTION_V3='1', MEMORY_V2_SHADOW='1',
               MEMORY_V2_INJECT='1', VOICE_ENABLED='0')
    if DATA != ROOT:
        env['HZM_BOT_DATA'] = str(DATA / 'vendor/Hzm-AI-Bot')
    return env


def ready():
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open('http://127.0.0.1:8090/health', timeout=1) as r:
            return json.load(r).get('model') == EMBED
    except (ValueError, OSError):
        return False


def chat():
    if not SETTINGS.is_file():
        configure()
    env = chat_env(json.loads(SETTINGS.read_text('utf-8-sig')))
    python = [sys.executable, '-B', '-X', 'utf8', '-u']
    embed = None
    try:
        if not ready():
            print('正在启动本机检索，首次可能下载 BGE。请保留此窗口。', flush=True)
            embed = subprocess.Popen(python + [BRIDGE / 'local_embedding_server.py',
                                               '--cache-dir', LOCAL / 'models'], cwd=ROOT)
            while not ready():
                if embed.poll() is not None:
                    raise SystemExit('检索启动失败，请检查网络、模型缓存与 8090 端口。')
                time.sleep(1)
        return subprocess.call(python + [BRIDGE / 'amadeus_bridge.py', '--repo', BOT,
                                         '--html', PAGE, '--host', '127.0.0.1'], cwd=ROOT, env=env)
    finally:
        if embed and embed.poll() is None:
            embed.terminate()
            embed.wait()


def weights():
    folder = ROOT / 'voice/model/weights'
    folder.mkdir(parents=True, exist_ok=True)
    for name, expected in WEIGHTS.items():
        path = folder / name
        source = path
        if not path.exists():
            source = path.with_suffix('.partial')
            print('从本仓库下载', name, flush=True)
            url = 'https://github.com/543nopanda/hzm-desktop-pet/releases/download/v1.0-models/' + name
            with urllib.request.urlopen(url, timeout=120) as r, source.open('wb') as out:
                shutil.copyfileobj(r, out)
        with source.open('rb') as f:
            if hashlib.file_digest(f, 'sha256').hexdigest() != expected:
                raise SystemExit(f'校验失败，请移出 {source} 后重试。')
        if source != path:
            source.replace(path)
        print('SHA256 OK', name)


def music():
    from http.server import ThreadingHTTPServer
    sys.path.insert(0, str(BRIDGE))
    from amadeus_bridge import AmadeusBridgeHandler

    class MusicOnly(AmadeusBridgeHandler):
        html_path = PAGE
        voice_health_url = ''

        def do_POST(self):
            self.send_error(405)

    with ThreadingHTTPServer(('127.0.0.1', 8767), MusicOnly) as server:
        print('请打开 http://127.0.0.1:8767/ ，在翻唱面板选歌。Ctrl+C 停止。', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    actions = dict(configure=configure, chat=chat, weights=weights, music=music)
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=actions)
    try:
        sys.exit(actions[parser.parse_args().action]())
    except KeyboardInterrupt:
        pass
