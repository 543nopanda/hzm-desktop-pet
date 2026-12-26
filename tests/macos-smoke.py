"""Exercise the extracted Mac kit on an isolated GitHub-hosted runner."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import platform
import plistlib
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request


ORIGIN = 'http://127.0.0.1:8767'
http = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def request(route, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(ORIGIN + route, data=data, headers={
        'Origin': ORIGIN, 'Content-Type': 'application/json'})
    with http.open(req, timeout=5) as response:
        return json.load(response) if route != '/' else response.read()


@contextmanager
def launch(cmd, **options):
    # Keep descendants of the Python launcher in a dedicated process group.
    proc = subprocess.Popen(cmd, start_new_session=True, **options)
    try:
        yield proc
    finally:
        if proc.poll() is None:
            os.killpg(proc.pid, signal.SIGTERM)
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()


def wait_for(proc, probe):
    for _ in range(240):
        if proc.poll() is not None:
            raise RuntimeError(f'{proc.args[0]} exited ({proc.returncode})')
        try:
            result = probe()
            if result:
                return result
        except (OSError, json.JSONDecodeError):
            pass
        time.sleep(.25)
    raise TimeoutError(str(proc.args[0]))


def check_app(kit):
    app = kit / '灰泽满桌宠.app'
    contents = app / 'Contents'
    info = plistlib.loads((contents / 'Info.plist').read_bytes())
    exe = contents / 'MacOS' / info['CFBundleExecutable']
    assert info['CFBundleIdentifier'] == 'org.hzm.desktop.pet'
    assert (contents / 'Frameworks/Electron Framework.framework/Versions/Current').is_symlink()
    subprocess.run(['codesign', '--verify', '--deep', '--strict', app], check=True)
    assert subprocess.check_output(['lipo', '-archs', exe], text=True).strip() == platform.machine()
    report = Path.home() / 'Library/Application Support/HzmDesktopPet/performance.json'
    assert not report.exists(), 'Use a clean CI runner'
    with launch([exe, '--check-render']) as proc:
        stats = wait_for(proc, lambda: json.loads(report.read_text()))
        print(stats, flush=True)
        assert stats['visible'] and stats['fps'] > 0 and stats['backend']
    subprocess.run(['codesign', '--verify', '--deep', '--strict', app], check=True)


class LocalModels(BaseHTTPRequestHandler):
    """Only model discovery. No private key, model requests or cloud traffic."""
    def do_GET(self):
        model = 'BAAI/bge-small-zh-v1.5'
        if self.path == '/health':
            data = {'model': model}
        elif self.path == '/v1/models':
            data = {'data': [{'id': model}, {'id': 'test-mac'}]}
        else:
            self.send_error(404)
            return
        body = json.dumps(data).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def check_services(kit, home):
    env = dict(os.environ, HOME=str(home))
    data = home / 'Library/Application Support/HzmDesktopPet'
    scripts = kit / 'macos'
    setup = scripts / '01-Setup.command'
    chat = scripts / '02-Chat.command'
    music = scripts / '04-Music.command'
    before = set(kit.rglob('*'))
    subprocess.run([setup], env=env, check=True, text=True,
                   input='http://127.0.0.1:8090/v1\ntest-mac\n\n')
    settings = data / 'local/settings.json'
    assert settings.stat().st_mode & 0o077 == 0
    assert json.loads(settings.read_text())['model'] == 'test-mac'
    memory = data / 'vendor/Hzm-AI-Bot/user_memory'
    with ThreadingHTTPServer(('127.0.0.1', 8090), LocalModels) as models:
        threading.Thread(target=models.serve_forever, daemon=True).start()
        try:
            with launch([chat], env=env) as proc:
                status = wait_for(proc, lambda: request('/v1/health'))
                assert status['ok'], status.get('error')
                assert request('/health')['chat_ready']
                assert request('/studio/link')['port']
                assert request('/v1/conversation', {})['turns'] == []
                assert (memory / 'chat_history.sqlite3').is_file()
            # Seed a local fixture with the shipped writer. The restarted
            # browser API and the desktop's offline reader must agree.
            subprocess.run([data / 'local/bot-env/bin/python', '-B', '-c',
                            'import sys; from pathlib import Path; from chat_history import ChatHistory; '
                            'ChatHistory(Path(sys.argv[1]),"amadeus_web_user").append("测试","收到",1)',
                            memory], env=env, cwd=kit / 'bridge', check=True)
            with launch([chat], env=env) as proc:
                page = wait_for(proc, lambda: request('/v1/conversation', {}))
                assert page['turns'][0]['reply'] == '收到'
        finally:
            models.shutdown()
    reader = kit / '灰泽满桌宠.app/Contents/Resources/app/offline-history.cjs'
    subprocess.run(['node', '-e',
                    'const r=require(process.argv[1]).readPage({},process.argv[2]);'
                    'if(!r.readonly||r.turns[0].reply!=="收到")process.exit(1);',
                    reader, data], check=True)
    with launch([music], env=env) as proc:
        assert wait_for(proc, lambda: request('/covers')) == {'ok': True, 'tracks': []}
        assert request('/') == (kit / 'hazel/haizawa_mitsuru_live2d.html').read_bytes()
    assert set(kit.rglob('*')) == before, 'A service wrote into the distributed folder'
    print('PASS 01/02/04, chat restart, web and desktop history, isolated data')


if __name__ == '__main__':
    if sys.platform != 'darwin' or os.environ.get('GITHUB_ACTIONS') != 'true':
        raise SystemExit('This integration test requires a fresh macOS GitHub runner')
    folder = Path(sys.argv[1]).resolve(strict=True)
    if sys.argv[2] == 'app':
        check_app(folder)
    elif sys.argv[2] == 'services':
        with tempfile.TemporaryDirectory(prefix='测试 用户 ') as tmp:
            check_services(folder, Path(tmp))
    else:
        raise SystemExit('Select app or services')
