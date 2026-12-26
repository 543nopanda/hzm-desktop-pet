"""Offline checks for the two GPT-SoVITS profiles. No downloads or CUDA required."""
import importlib.util
import io
import json
import tempfile
import threading
import unittest
import wave
from http.client import HTTPConnection
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from voice import natural_voice, natural_weights, voice_server

MODEL = voice_server.HERE / "model"
HAS_AUDIO = all(importlib.util.find_spec(name) for name in ("numpy", "soundfile", "scipy"))


def references():
    default, expr, presets = voice_server.load_emotion_config(MODEL)
    radio = (voice_server.REF_AUDIO, voice_server.REF_TEXT)
    refs = natural_voice.load_references(MODEL, presets, radio)
    return default, expr, presets, refs


class NaturalPrompts(unittest.TestCase):
    def test_bundled_references(self):
        default, _, presets, refs = references()
        self.assertEqual(default, "neutral")
        self.assertEqual(set(presets), natural_voice.EMOTIONS)
        self.assertEqual(set(refs), natural_voice.PROMPTS | {"radio", "curious"})
        self.assertEqual(refs["curious"][0], presets["curious"]["path"])
        self.assertEqual(refs["radio"][0], voice_server.REF_AUDIO)
        files = {p.name for p in (MODEL / "natural").iterdir() if p.is_file()}
        expected = {key + ".wav" for key in natural_voice.PROMPTS}
        self.assertEqual(files, expected | {"references.json", "weights.json", "gpt-e6-s164.xz"})
        for key in natural_voice.PROMPTS:
            path, transcript = refs[key]
            with self.subTest(key=key), wave.open(str(path), "rb") as wav:
                self.assertTrue(transcript)
                self.assertEqual((wav.getframerate(), wav.getnchannels(), wav.getsampwidth()), (32000, 1, 2))
                self.assertTrue(3 <= wav.getnframes() / wav.getframerate() <= 7)
                self.assertEqual(len(wav.readframes(wav.getnframes())), 2 * wav.getnframes())

    def test_missing_or_modified_prompt_is_rejected(self):
        _, _, presets, refs = references()
        with self.assertRaises(ValueError):
            natural_voice.load_references(MODEL, {"curious": presets["curious"]}, refs["radio"])
        with patch.object(Path, "read_bytes", return_value=b"incomplete"):
            with self.assertRaisesRegex(ValueError, "校验失败"):
                natural_voice.load_references(MODEL, presets, refs["radio"])

    def test_name_contexts(self):
        for text, prompt, tone, seed in [
            ("灰泽满？", "radio", True, 59),
            ("我叫灰泽满。", "radio", True, 59),
            ("这里是灰泽满！", "radio", True, 59),
            ("晚上好，我是灰泽满。", "name", False, 42),
            ("看见灰泽满了吗？", "name", True, 42),
            ("别忘了灰泽满！", "name", False, 42),
            ("灰泽满今天想出去走走。", "name", True, 42),
            ("我叫灰泽满。今天聊什么？", "name", True, 89),
        ]:
            route = natural_voice.choose_route(text, "playful")
            with self.subTest(text=text):
                self.assertEqual((route.prompt, route.use_tone, route.seed), (prompt, tone, seed))
        original = "我是灰泽满。要去哪里呀？"
        intro = natural_voice.choose_route(original, "curious")
        self.assertEqual(intro.prepare(original), "我是灰泽满，要去哪里呀？")
        self.assertEqual(intro.sampling({}), dict(seed=89, temperature=0.735, top_k=11, top_p=0.84))
        self.assertEqual(intro.prepare("等一下。我叫灰泽满。你好。"), "等一下。我叫灰泽满。你好。")

    def test_conversation_presets(self):
        for emotion in natural_voice.EMOTIONS:
            route = natural_voice.choose_route("今天有点冷。", emotion, 23)
            self.assertEqual(route.prompt, emotion)
            self.assertEqual(route.use_tone, emotion != "soft_low")
            self.assertFalse(route.connected)
            seed = {"neutral": 638, "gentle": 207, "playful": 42}.get(emotion, 23)
            self.assertEqual(route.sampling({"top_k": 18}), {"seed": seed, "top_k": 18})


class VoiceService(unittest.TestCase):
    def test_health_and_requests_share_one_warmed_worker(self):
        calls = []

        def load(args):
            calls.append(threading.get_ident())
            voice_server.STATE.update(engine=object(), voice_profile="natural", natural_refs={"tone": True})

        def synth(text, rate=None, emotion=None, vad=None):
            calls.append(threading.get_ident())
            self.assertEqual((text, emotion), ("晚上好。", "gentle"))
            return b"audio", {"ref_name": "gentle.wav", "emotion": emotion}

        def request(address, path, data=None):
            conn = HTTPConnection(*address, timeout=5)
            try:
                conn.request("POST" if data else "GET", path, body=json.dumps(data) if data else None)
                response = conn.getresponse()
                self.assertEqual(response.status, 200)
                return response.getheader("X-Voice-Reference"), response.read()
            finally:
                conn.close()

        args = SimpleNamespace(host="127.0.0.1", port=0)
        with patch.dict(voice_server.STATE, {}), patch.object(voice_server, "load_engine", load), \
                patch.object(voice_server, "synth_wav", synth), voice_server.voice_service(args) as srv:
            thread = threading.Thread(target=srv.serve_forever, daemon=True)
            thread.start()
            try:
                _, payload = request(srv.server_address, "/health")
                info = json.loads(payload)
                self.assertTrue(info["ok"])
                self.assertEqual(info["profile"], "natural")
                self.assertEqual(info["gpt_update"], "gpt-e6-s164.xz")
                for _ in range(2):
                    reply = request(srv.server_address, "/tts", {"text": "晚上好。", "emotion": "gentle"})
                    self.assertEqual(reply, ("gentle.wav", b"audio"))
                self.assertEqual(len(calls), 3)
                self.assertEqual(len(set(calls)), 1)
            finally:
                srv.shutdown()
                thread.join(timeout=5)


class NaturalWeights(unittest.TestCase):
    def test_archive(self):
        manifest = natural_weights.verify_archive()
        self.assertEqual(set(manifest), {"changed", "format", "sha256", "before", "after"})
        self.assertEqual(manifest["after"], "7ed717b062929f71d1cceda7d16fe68d8871aa486097da9df982b8933a483c7f")
        self.assertEqual(len(set(manifest["changed"])), 119)
        self.assertEqual(manifest["changed"], sorted(manifest["changed"]))
        # The upstream mute-token cosine matrix is built before loading the update.
        self.assertNotIn("model.ar_audio_embedding.weight", manifest["changed"])
        with self.assertRaisesRegex(ValueError, "不完整"):
            natural_weights.verify_archive(path=natural_weights.INDEX)

    @unittest.skipUnless(importlib.util.find_spec("torch") and HAS_AUDIO, "requires voice environment")
    def test_fp16_round_trip_and_wrong_base(self):
        import torch

        layer = torch.nn.Linear(3, 2, dtype=torch.float16)
        with torch.no_grad():
            layer.weight.fill_(0.125)
            layer.bias.fill_(0.5)
        target = {name: value.clone() for name, value in layer.state_dict().items()}
        target["weight"][0] = torch.tensor([0., -0.0625, 1.25], dtype=torch.float16)
        with tempfile.TemporaryDirectory() as tmp:
            info = natural_weights.export_delta(layer.state_dict(), target, tmp)
            paths = (Path(tmp) / natural_weights.DELTA.name, Path(tmp) / natural_weights.INDEX.name)
            self.assertEqual(info["changed"], ["weight"])
            self.assertEqual(natural_weights.apply_delta(layer, *paths), info["after"])
            self.assertTrue(torch.equal(layer.weight, target["weight"]))
            self.assertTrue(torch.equal(layer.bias, target["bias"]))
            with self.assertRaisesRegex(ValueError, "GPT 参数不匹配"):
                natural_weights.apply_delta(layer, *paths)


@unittest.skipUnless(HAS_AUDIO, "requires voice environment")
class NaturalAudio(unittest.TestCase):
    def test_request_cache_and_classic_fallback(self):
        from voice.studio_clean import purify_wav

        default, expr, presets, refs = references()
        calls = []

        def render(text, **kwargs):
            calls.append((text, kwargs))
            buf = io.BytesIO()
            with wave.open(buf, "wb") as wav:
                wav.setparams((1, 2, 48000, 0, "NONE", ""))
                wav.writeframes(b"\0\0" * 4800)
            return buf.getvalue(), {}

        state = dict(engine=render, emotion_default=default, emotion_presets=presets,
                     emotion_expr_map=expr, natural_refs=refs, model_key=natural_voice.MODEL_ID,
                     purify_fn=purify_wav, postprocess_profile="dialogue_plus")
        with tempfile.TemporaryDirectory() as tmp, patch.object(voice_server, "CACHE_DIR", Path(tmp)), \
                patch.dict(voice_server.STATE, state):
            line = "我是灰泽满。你刚才是不是叫我来着？"
            data, meta = voice_server.synth_wav(line)
            self.assertFalse(meta["cached"])
            self.assertEqual(calls[-1][0], line.replace("。", "，"))
            self.assertEqual(calls[-1][1]["reference"], refs["name"])
            self.assertEqual(calls[-1][1]["tone_reference"], refs["tone"])
            self.assertEqual(calls[-1][1]["override_seed"], 89)
            repeated, hit = voice_server.synth_wav(line)
            self.assertTrue(hit["cached"])
            self.assertEqual(data, repeated)
            self.assertEqual(len(calls), 1)
            voice_server.synth_wav("今天就说到这里吧。", emotion="soft_low")
            self.assertIsNone(calls[-1][1]["tone_reference"])
            voice_server.STATE.update(natural_refs={}, model_key="classic")
            _, classic = voice_server.synth_wav(line)
            self.assertFalse(classic["cached"])
            self.assertIsNone(calls[-1][1]["tone_reference"])
            self.assertEqual(calls[-1][1]["reference"][0], presets["curious"]["path"])
            self.assertEqual(calls[-1][0], line)

    def test_processing_preserves_length_and_headroom(self):
        import numpy as np
        from voice.studio_clean import apply_dialogue_plus

        signal = np.zeros(48000)
        signal[18000:20000] = 2
        result = apply_dialogue_plus(signal, 48000)
        self.assertEqual(signal.shape, result.shape)
        self.assertTrue(np.isfinite(result).all())
        self.assertLessEqual(abs(result).max(), 0.940001)
        for invalid, sr in ((signal, 32000), (signal[:10], 48000), (signal[:, None], 48000),
                            (np.full(500, np.nan), 48000)):
            with self.assertRaises(ValueError):
                apply_dialogue_plus(invalid, sr)
