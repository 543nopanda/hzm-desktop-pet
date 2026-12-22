"""Create the Windows release from reviewed Git files and an official Electron distribution."""
from pathlib import Path
import argparse
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
from assistant_setup import ROOT, WEIGHTS, weights

APP = 'main.cjs window-layout.cjs preload.cjs service.cjs music-library.cjs pet.css pet.js portrait.html portrait.js panel.html panel.css panel.js music-panel.js panel-preload.cjs chat.html chat.js chat.css chat-preload.cjs offline-history.cjs hazel-chat.png lvdong.webp cherry.ico package.json'.split()


def package(runtime, output, include_weights):
    if (runtime / 'version').read_text('utf8').strip().lstrip('v') != '45.8.2':
        raise ValueError('Expected Electron 45.8.2 win32-x64')
    if include_weights:
        weights()
    tree = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().strip('\0').split('\0')
    for rel in tree:
        path = Path(rel)
        if (set(path.parts) & {'user_memory', 'cache', 'local', 'music', 'node_modules', 'logs', 'covers_lipsync'}
                or path.name.startswith('.env') or path.name in {'mood_state.json', 'covers_playlist.json'}
                or (ROOT / rel).is_symlink()):
            raise ValueError(rel)
    with ZipFile(output, 'x', compression=ZIP_DEFLATED, compresslevel=4) as z:
        for rel in tree:
            z.write(ROOT / rel, rel)
        for src in sorted(runtime.rglob('*')):
            if not src.is_file():
                continue
            name = src.relative_to(runtime).as_posix()
            if name == 'resources/default_app.asar':
                continue
            if name == 'electron.exe':
                name = '灰泽满桌宠.exe'
            elif name == 'LICENSE':
                name = 'LICENSE.electron.txt'
            elif not (name == 'LICENSES.chromium.html' or name == 'version'
                      or src.suffix in ('.dll', '.pak', '.bin', '.dat', '.json')):
                raise ValueError(name)
            z.write(src, name)
        for name in APP:
            z.write(ROOT / 'hazel/desktop' / name, 'resources/app/' + name)
        if include_weights:
            for name in WEIGHTS:
                rel = 'voice/model/weights/' + name
                z.write(ROOT / rel, rel, compress_type=ZIP_STORED)
    print(output, output.stat().st_size)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--electron', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--with-weights', action='store_true')
    args = parser.parse_args()
    package(args.electron, args.out, args.with_weights)
