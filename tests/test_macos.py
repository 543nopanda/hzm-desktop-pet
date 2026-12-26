"""Portable checks for the Mac distribution. Full launch tests require macOS."""
import json
from pathlib import Path
import plistlib
import struct
import tempfile
import unittest
from unittest.mock import patch

import assistant_setup
import package_macos as package


class MacPackageTests(unittest.TestCase):
    def test_distribution_files(self):
        vendor = 'vendor/Hzm-AI-Bot/'
        tracked = package.SUPPORT | {
            path.relative_to(package.ROOT).as_posix()
            for directory in ('persona', 'src/plugins/chatbot')
            for path in (package.ROOT / vendor / directory).rglob('*')
            if path.is_file() and '__pycache__' not in path.parts
        }
        private = {'local/settings.json', 'bridge/mood_state.json', 'bridge/music/test.mp3',
                   vendor + '.env', vendor + 'user_memory/chat_history.sqlite3',
                   vendor + 'logs/private.txt', 'voice/model/weights/private.pth'}
        public = package.support_files(tracked | private)
        self.assertFalse(private.intersection(public))
        self.assertTrue(all((package.ROOT / name).is_file() for name in public))
        with self.assertRaises(ValueError):
            package.support_files(tracked - {'bridge/requirements.txt'})
        for part in ['../private', 'user_memory/private', '.secret', 'Logs/profile']:
            with self.assertRaises(ValueError):
                package.support_files(tracked | {vendor + 'persona/' + part + '.json'})

    def test_profile_and_launcher(self):
        with tempfile.TemporaryDirectory() as folder:
            data = Path(folder) / '测试 用户'
            with patch.object(assistant_setup, 'DATA', data):
                env = assistant_setup.chat_env({
                    'url': 'http://127.0.0.1:1234/v1', 'key': 'local', 'model': 'demo'})
            self.assertEqual(Path(env['HZM_BOT_DATA']), data / 'vendor/Hzm-AI-Bot')
            self.assertFalse(data.exists())
        for name in package.LAUNCHERS:
            script = (package.ROOT / 'macos' / name).read_bytes()
            self.assertTrue(script.startswith(b'#!/bin/bash\n'))
            self.assertNotIn(b'\r', script)

    def test_icon_and_version(self):
        icon = package.icon_data((package.DESKTOP / 'cherry.ico').read_bytes())
        self.assertEqual(struct.unpack_from('>4sI', icon), (b'icns', len(icon)))
        lock = json.loads((package.DESKTOP / 'package-lock.json').read_text('utf8'))
        self.assertEqual(lock['version'], package.VERSION)
        self.assertEqual(lock['packages']['']['version'], package.VERSION)
        self.assertEqual(lock['packages']['node_modules/electron']['version'], package.ELECTRON)
        for arch in package.DIGESTS:
            with self.assertRaises(ValueError):
                package.verify_runtime(package.DESKTOP / 'package.json', arch)

    def test_zip_filenames(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp).resolve() / package.TITLE
            folder.mkdir()
            (folder / '使用说明.md').write_text('测试', 'utf8')
            archive = folder.parent / 'mac.zip'
            package.zip_bundle(folder, archive)
            with package.ZipFile(archive) as z:
                doc = z.getinfo(f'{package.TITLE}/使用说明.md')
                self.assertTrue(doc.flag_bits & 0x800)
                self.assertEqual(z.read(doc), '测试'.encode())

    def test_bundle_names(self):
        with tempfile.TemporaryDirectory() as tmp:
            for suffix in ['', ' Helper', ' Helper (Renderer)', ' Helper (GPU)']:
                name = 'Electron' + suffix
                bundle = Path(tmp) / (name + '.app')
                folder = bundle / 'Contents/MacOS'
                folder.mkdir(parents=True)
                (folder / name).touch()
                (folder.parent / 'Info.plist').write_bytes(plistlib.dumps({'CFBundleExecutable': name}))
                dest = package.rename_bundle(bundle)
                info = plistlib.loads((dest / 'Contents/Info.plist').read_bytes())
                self.assertEqual(info['CFBundleExecutable'], package.TITLE + suffix)
                self.assertTrue((dest / 'Contents/MacOS' / info['CFBundleExecutable']).is_file())
                self.assertEqual(info['CFBundleShortVersionString'], package.VERSION.split('-')[0])
