"""Build a macOS test ZIP from a reviewed checkout and the official Electron ZIP."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from package_windows import APP, ROOT

DESKTOP = ROOT / 'hazel/desktop'
PACKAGE = json.loads((DESKTOP / 'package.json').read_text('utf-8'))
TITLE = PACKAGE['productName']
BUNDLE = 'org.hzm.desktop.pet'
VERSION = PACKAGE['version']
ELECTRON = '45.8.2'
# https://github.com/electron/electron/releases/download/v45.8.2/SHASUMS256.txt
DIGESTS = {
    'arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
    'x64': '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f',
}
LAUNCHERS = ('01-Setup.command', '02-Chat.command', '04-Music.command', 'run.sh')
SUPPORT = {
    'assistant_setup.py', 'studio_link.py', 'LICENSE', 'THIRD_PARTY.md',
    'hazel/haizawa_mitsuru_live2d.html', 'vendor/Hzm-AI-Bot/LICENSE',
    'vendor/Hzm-AI-Bot/UPSTREAM.md', 'bridge/amadeus_bridge.py', 'bridge/chat_history.py',
    'bridge/fierce_corpus.json', 'bridge/local_embedding_server.py',
    'bridge/requirements.txt', 'bridge/vad_emotion.py', 'macos/README.md',
    *('macos/' + name for name in LAUNCHERS),
}


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def verify_runtime(archive, arch):
    if PACKAGE['devDependencies']['electron'] != ELECTRON or digest(archive) != DIGESTS[arch]:
        raise ValueError(f'需要官方 Electron {ELECTRON} darwin-{arch} ZIP，请检查版本和 SHA-256')


def support_files(tracked):
    # Only the public bot code and read-only persona are selected. No models,
    # .env, user_memory, logs, recordings or installed virtual environments.
    bot = 'vendor/Hzm-AI-Bot/'
    files = set(SUPPORT)
    for name in tracked:
        if name.startswith(bot + 'src/plugins/chatbot/') and name.endswith('.py'):
            files.add(name)
        elif name.startswith(bot + 'persona/') and name.endswith(('.json', '.txt')):
            files.add(name)
    required = {
        bot + 'src/plugins/chatbot/core.py', bot + 'persona/core/system_prompt.txt',
        bot + 'persona/injection/05_core_stories/core_story_vectors.local-bge.json',
        bot + 'persona/injection/11_corpus/corpus_vectors.local-bge.json',
    }
    if not required <= files or not files <= tracked:
        raise ValueError('缺少打包所需的公开文件')
    for name in files:
        p = Path(name)
        if '\\' in name or p.is_absolute() or any(part.startswith('.') or part.lower() in {
                'user_memory', 'logs', 'music', 'local', 'cache', 'node_modules',
                'covers_lipsync', 'weights'} for part in p.parts):
            raise ValueError(name)
    return sorted(files)


def copy_support(folder, tracked):
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    for name in support_files(tracked):
        source = ROOT / name
        if source.is_symlink() or source.resolve() != source:
            raise ValueError(name)
        dest = folder / ('使用说明.md' if name == 'macos/README.md' else name)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if name == 'THIRD_PARTY.md':
            # The small Mac kit omits the Windows-only and calibration trees.
            contents = re.sub(r'\]\((?!https?://)([^)]+)\)',
                              rf'](https://github.com/543nopanda/hzm-desktop-pet/blob/{commit}/\1)',
                              source.read_text('utf-8'))
            dest.write_text(contents, encoding='utf-8')
        else:
            shutil.copyfile(source, dest)
        dest.chmod(0o755 if dest.name in LAUNCHERS else 0o644)
    (folder / 'BUILD.txt').write_text(f'{TITLE} {VERSION}\n{commit}\n', encoding='utf-8')


def icon_data(ico):
    # Reuse the PNG renditions already in the official Windows icon.
    parts = []
    types = {16: b'icp4', 32: b'icp5', 64: b'icp6', 128: b'ic07', 256: b'ic08'}
    count = struct.unpack_from('<H', ico, 4)[0]
    for i in range(count):
        width, height, size, offset = struct.unpack_from('<BB6xII', ico, 6 + i * 16)
        kind = types.pop(width or 256, None)
        if kind is None:
            continue
        png = ico[offset:offset + size]
        if width != height or len(png) != size or not png.startswith(b'\x89PNG\r\n\x1a\n'):
            raise ValueError('cherry.ico')
        parts.append(struct.pack('>4sI', kind, size + 8) + png)
    if types:
        raise ValueError('缺少图标尺寸')
    return struct.pack('>4sI', b'icns', 8 + sum(map(len, parts))) + b''.join(parts)


def rename_bundle(bundle):
    # Chromium resolves its helpers from the name of the main executable.
    suffix = bundle.stem.removeprefix('Electron')
    new_name = TITLE + suffix
    path = bundle / 'Contents/Info.plist'
    info = plistlib.loads(path.read_bytes())
    version, _, beta = VERSION.partition('-beta.')
    info.update(CFBundleDisplayName=new_name, CFBundleName=new_name,
                CFBundleIdentifier=BUNDLE + ('.helper' if suffix else ''),
                CFBundleExecutable=new_name, CFBundleShortVersionString=version,
                CFBundleVersion=version + ('b' + beta if beta else ''))
    if not suffix:
        info['CFBundleIconFile'] = 'cherry.icns'
        info['CFBundleDevelopmentRegion'] = 'zh_CN'
        for key in ('NSCameraUsageDescription', 'NSMicrophoneUsageDescription',
                    'NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription',
                    'NSBluetoothPeripheralUsageDescription'):
            info.pop(key, None)
    path.write_bytes(plistlib.dumps(info))
    exe = bundle / 'Contents/MacOS' / bundle.stem
    exe.rename(exe.with_name(new_name))
    return bundle.rename(bundle.with_name(new_name + '.app'))


def sign_bundle(bundle):
    # Ad hoc test signatures only. Sign nested code before sealing its parent.
    def sign(path):
        run('codesign', '--force', '--sign', '-', '--timestamp=none', path)

    frameworks = bundle / 'Contents/Frameworks'
    for framework in sorted(frameworks.glob('*.framework')):
        for file in sorted(framework.rglob('*')):
            if file.is_file() and not file.is_symlink() and (file.suffix == '.dylib' or
                    file.name in {'chrome_crashpad_handler', 'app_shim_loader', 'ShipIt'}):
                sign(file)
        sign(framework)
    for helper in sorted(frameworks.glob('*.app')):
        sign(helper)
    sign(bundle)
    run('codesign', '--verify', '--deep', '--strict', '--verbose=2', bundle)


def prepare_app(runtime, folder):
    app = folder / 'Electron.app'
    shutil.copytree(runtime / 'Electron.app', app, symlinks=True)
    resources = app / 'Contents/Resources'
    (resources / 'default_app.asar').unlink()
    (resources / 'cherry.icns').write_bytes(icon_data((DESKTOP / 'cherry.ico').read_bytes()))
    (resources / 'app').mkdir()
    for name in APP:
        source = DESKTOP / name
        if source.is_symlink() or source.resolve() != source:
            raise ValueError(name)
        shutil.copyfile(source, resources / 'app' / name)
    shutil.copyfile(runtime / 'LICENSE', resources / 'LICENSE.electron.txt')
    shutil.copyfile(runtime / 'LICENSES.chromium.html', resources / 'LICENSES.chromium.html')
    shutil.copyfile(ROOT / 'LICENSE', resources / 'LICENSE.txt')
    for helper in list((app / 'Contents/Frameworks').glob('Electron Helper*.app')):
        rename_bundle(helper)
    return rename_bundle(app)


def zip_bundle(folder, archive):
    # Explicit UTF-8 file names avoid garbled Chinese names in non-Apple ZIP
    # readers. Store framework links as links, never as duplicate libraries.
    with ZipFile(archive, 'x', compression=ZIP_DEFLATED, compresslevel=5) as output:
        for path in [folder, *sorted(folder.rglob('*'))]:
            name = path.relative_to(folder.parent).as_posix()
            if path.is_symlink():
                target = os.readlink(path)
                if os.path.isabs(target) or not path.resolve(strict=True).is_relative_to(folder):
                    raise ValueError(f'无效的应用内链接 {name}')
                info = ZipInfo(name)
                info.create_system = 3
                info.external_attr = path.lstat().st_mode << 16
                output.writestr(info, os.fsencode(target))
            else:
                output.write(path, name)


def package(archive, output, arch):
    if sys.platform != 'darwin' or platform.machine() != {'arm64': 'arm64', 'x64': 'x86_64'}[arch]:
        raise SystemExit('请在对应架构的 Mac 上构建和验证签名。')
    if output.exists():
        raise FileExistsError(output)
    verify_runtime(archive, arch)
    run('git', 'diff', '--quiet', 'HEAD', '--')
    run(sys.executable, '-B', 'hazel/build_ui.py', '--check')
    run(sys.executable, '-B', 'hazel/build_desktop.py', '--check')
    tracked = set(subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0'))
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='hzm-macos-', dir=output.parent) as temp:
        runtime = Path(temp) / 'runtime'
        run('ditto', '-x', '-k', archive, runtime)
        folder = Path(temp) / f'{TITLE}-macOS-{arch}'
        folder.mkdir()
        copy_support(folder, tracked)
        app = prepare_app(runtime, folder)
        sign_bundle(app)
        packed = Path(temp) / 'test.zip'
        zip_bundle(folder, packed)
        packed.rename(output)
    print(output.name, digest(output), flush=True)


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--arch', choices=DIGESTS, required=True)
    args.add_argument('--electron', type=Path, required=True, help='官方 Electron darwin ZIP')
    args.add_argument('--out', type=Path, required=True)
    opts = args.parse_args()
    package(opts.electron.resolve(), opts.out.resolve(), opts.arch)
