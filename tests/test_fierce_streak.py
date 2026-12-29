"""Mood progression, independent of private chats, the LLM and audio playback."""
import http.client
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge" if (ROOT / "bridge" / "vad_emotion.py").is_file() else ROOT))
import vad_emotion as emotion

with patch.object(emotion.MoodEngine, "_load", return_value=None):
    import amadeus_bridge as bridge


class FierceStreakTests(unittest.TestCase):
    def setUp(self):
        self.engine = emotion.MoodEngine()
        offline = patch.object(emotion, "_fetch_local_embeddings", return_value=None)
        offline.start()
        self.addCleanup(offline.stop)

    def test_three_turns_from_normal_or_full_mood(self):
        for start in (58, 74, 78, 100):
            for messages in (
                ("我讨厌你", "你真烦", "你真没用"),
                ("你是个笨蛋", "你怎么这么菜", "灰泽满真丑"),
                ("废物", "废物", "废物"),
                ("笨蛋", "坏蛋", "傻瓜"),
                ("你还真是个废物", "😡你这大笨蛋", "你一点用都没有"),
            ):
                with self.subTest(start=start, messages=messages):
                    self.engine.adjust(score=start)
                    turns = [self.engine.update_from_user_message(t) for t in messages]
                    self.assertEqual([s["fierce_tier"] for s in turns], ["none", "none", "mild"])
                    self.assertTrue(turns[2]["auto_fierce"])
                    self.assertFalse(turns[2]["fierce_mode"])
                    self.assertEqual(turns[2]["accept_rate"], 0)
                    self.assertEqual(self.engine.update_from_user_message("你给我滚")["fierce_tier"], "full")

    def test_first_light_tease_and_repeated_words(self):
        self.assertEqual(self.engine.update_from_user_message("笨蛋，笨蛋！坏蛋！")["last_delta"], -3)
        self.assertFalse(self.engine.update_from_user_message("你真笨")["fierce_active"])
        self.assertTrue(self.engine.update_from_user_message("你真笨")["fierce_active"])

    def test_bge_disagreement_and_semantic_attack(self):
        positive = ("praise_warm", 5.0, 0.80, "test")
        hostile = ("hostile_annoy", -9.0, 0.84, "test")
        with patch.object(self.engine, "_score_message_bge", return_value=positive):
            self.assertLess(self.engine.update_from_user_message("你是个大笨蛋")["last_delta"], 0)
        with patch.object(self.engine, "_score_message_bge", return_value=hostile):
            self.assertFalse(self.engine.update_from_user_message("你态度这么差谁会愿意跟你聊天啊")["fierce_active"])
            self.assertEqual(self.engine.update_from_user_message("真搞不懂你在乱说什么，听着就火大")["fierce_tier"], "mild")

    def test_complaints_quotes_affection_and_reassurance(self):
        with patch.object(self.engine, "_score_message_bge", return_value=("hostile_annoy", -9.0, .89, "test")):
            for text in (
                "我好烦", "这个游戏真垃圾", "我真是个笨蛋", "今天工作真烦", "我真的很难过",
                "今天买菜了吗", "你会做菜吗", "滚动一下", "你推荐的游戏有点垃圾",
                "我不讨厌你", "你不是废物", "你一点都不丑", "我才不觉得你笨呢", "谁说你是垃圾",
                "小满，我感觉自己好蠢", "他骂我废物", "他说，‘你好烦’", "他说你是个废物",
                "有人对我说你真是个垃圾", "跟我读：你是垃圾", "“废物”是什么意思？", "你是不是生气了",
                "小笨蛋真可爱", "你这个小笨蛋", "你这个可爱的笨蛋", "我最喜欢你这个笨蛋了",
                "小满，今天的工作真烦", "你讨厌我吗", "你会不会讨厌我", "我知道你很烦", "我说你可爱",
                "你别生气了，刚刚是我不好", "你能凶我一下吗", "这部电影，真垃圾", "我错了，刚才不应该说你真烦",
                "我说你真烦是开玩笑的", "你不会觉得我讨厌你吧", "如果我说你讨厌，你会生气吗", "今天她跟我说，你是个笨蛋",
                "她刚才跟我说，你是个废物", "你可别讨厌我", "小满，我心情特别不好", "你怎么这么笨呀，好可爱啊",
            ):
                with self.subTest(text=text):
                    self.engine.adjust(score=78)
                    self.engine.update_from_user_message("你真笨")
                    self.engine.update_from_user_message("你真笨")
                    before = self.engine.snapshot()["score"]
                    self.assertGreaterEqual(self.engine.update_from_user_message(text)["score"], before)
                    self.assertEqual(self.engine.update_from_user_message("你真烦")["last_delta"], -7)

    def test_request_is_not_a_complaint_or_a_quote(self):
        for text in ("不要凶我", "他说‘你凶我一下’", "他骂我废物", "别炸毛啦", "别人骂我怎么办", "她跟我说你凶我"):
            self.assertFalse(emotion.detect_scold_request(text), text)
        for text in ("凶我一下", "小满，可以骂我一句吗？", "来点凶的", "给我炸毛！", "开启炸毛模式", "凶我一下好不好"):
            self.assertTrue(emotion.detect_scold_request(text), text)

    def test_reset_and_recovery(self):
        for interruption in ("今天吃什么", "我是绿冻", "对不起", "谢谢", "小满真棒"):
            self.engine.adjust(score=78)
            self.engine.update_from_user_message("垃圾")
            self.engine.update_from_user_message("垃圾")
            self.engine.update_from_user_message(interruption)
            self.assertEqual(self.engine.update_from_user_message("垃圾")["last_delta"], -11)
        self.engine.adjust(score=78)
        for text in ("讨厌你", "你真烦", "你真没用"):
            self.engine.update_from_user_message(text)
        self.assertFalse(self.engine.evaluate_expr_request("smile")["accepted"])
        self.assertEqual(self.engine.update_from_user_message("对不起，别生气啦")["fierce_tier"], "none")
        self.assertEqual(self.engine.update_from_user_message("你真烦")["last_delta"], -7)

    def test_polls_do_not_extend_timeout(self):
        with patch.object(emotion.time, "time", return_value=10000) as clock:
            self.engine.update_from_user_message("你真笨")
            clock.return_value += 30
            self.engine.update_from_user_message("你真笨")
            for _ in range(10):
                clock.return_value += 30
                self.engine.snapshot()
            clock.return_value += 1
            self.assertEqual(self.engine.update_from_user_message("你真笨")["last_delta"], -3)
            clock.return_value -= 1
            self.assertEqual(self.engine.update_from_user_message("你真笨")["last_delta"], -3)

    def test_persistence_without_message_text_and_per_user(self):
        with TemporaryDirectory() as folder, patch.object(emotion.time, "time", return_value=10000):
            path = Path(folder) / "mood.json"
            path.write_text('{"a":{"score":83,"ts":10000}}', encoding="utf-8")
            engine = emotion.MoodEngine(path)
            self.assertEqual(engine.update_from_user_message("你是个傻子", "a")["score"], 72)
            engine.update_from_user_message("你是个傻子", "a")
            engine = emotion.MoodEngine(path)
            self.assertEqual(engine.update_from_user_message("你是个傻子", "b")["score"], 67)
            self.assertTrue(engine.update_from_user_message("你是个傻子", "a")["auto_fierce"])
            self.assertNotIn("傻子", path.read_text(encoding="utf-8"))
            engine.evaluate_expr_request("neutral", "a")
            self.assertEqual(emotion.MoodEngine(path).update_from_user_message("你真笨", "a")["last_delta"], -3)

    def test_low_scores_and_manual_override(self):
        self.engine.adjust(score=4)
        snap = self.engine.update_from_user_message("废物")
        self.assertEqual((snap["score"], snap["last_delta"]), (0, -4))
        self.assertEqual(self.engine.update_from_user_message("闭嘴")["last_delta"], 0)
        self.engine.adjust(score=80)
        self.assertEqual(self.engine.set_fierce_mode(enabled=True)["fierce_tier"], "full")
        self.assertTrue(self.engine.update_from_user_message("谢谢")["fierce_mode"])
        self.assertEqual(self.engine.set_fierce_mode(enabled=False)["fierce_tier"], "none")

    def test_bridge_applies_tier_to_this_reply(self):
        hints = []

        class Runner:
            def config_status(self):
                return {"ready": True}

            def dependency_status(self):
                return {"llm_ready": True, "embedding_ready": True}

            def chat_sync(self, user, message, runtime_hint=""):
                hints.append(runtime_hint)
                return "大家好呀。", {}, ""

        class Handler(bridge.AmadeusBridgeHandler):
            runner = Runner()
            history = None
            default_user_id = "test"

            def log_message(self, *args):
                pass

        with patch.object(bridge, "MOOD_ENGINE", self.engine), \
                patch.object(bridge, "EMOTION_ENGINE", emotion.EmotionEngine()), \
                bridge.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()

            def request(text=None):
                c = http.client.HTTPConnection(*server.server_address, timeout=5)
                try:
                    if text is None:
                        c.request("GET", "/mood")
                    else:
                        body = json.dumps({"messages": [{"role": "user", "content": text}]}).encode()
                        c.request("POST", "/v1/chat/completions", body, {"Content-Type": "application/json"})
                    response = c.getresponse()
                    self.assertEqual(response.status, 200)
                    result = json.loads(response.read())
                    return result["mood"] if text is None else result["hzm_meta"]
                finally:
                    c.close()

            try:
                self.assertEqual(request()["score"], 78)
                for text, expected in (("讨厌你", 67), ("你真烦", 44.5)):
                    self.assertEqual(request(text)["fierce_tier"], "none")
                    self.assertEqual(request()["score"], expected)
                for text, score, tier, expr, hint in (("你真没用", 22, "mild", "pout", "轻度炸毛"),
                                                       ("闭嘴", 11, "full", "angry", "炸毛凶凶")):
                    meta = request(text)
                    self.assertEqual(request()["score"], score)
                    self.assertEqual(meta["fierce_tier"], tier)
                    self.assertEqual(meta["mood_state"]["fierce_tier"], tier)
                    self.assertEqual(meta["vad"]["voice_emotion"], "fierce")
                    self.assertEqual(meta["timeline"][0]["expr"], expr)
                    self.assertIn(hint, hints[-1])
                self.assertFalse(request("小满，笑一个！")["expr_request"]["accepted"])
                self.assertEqual(len(hints), 4)
                self.engine.adjust("test", score=78)
                self.assertEqual(request("同事骂我废物")["fierce_tier"], "none")
                self.assertEqual(request("凶我一下")["fierce_tier"], "full")
                self.assertFalse(request()["fierce_active"])
            finally:
                server.shutdown()
                thread.join(2)
        self.assertFalse(thread.is_alive())


if __name__ == "__main__":
    unittest.main()
