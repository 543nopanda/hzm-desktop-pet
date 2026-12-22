"""Exercise the fan-name rule entirely in memory, with no external chat requests."""
import http.client
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
import vad_emotion as emotion

with patch.object(emotion.MoodEngine, "_load", return_value=None):
    import amadeus_bridge as bridge


class FanMoodTests(unittest.TestCase):
    def setUp(self):
        self.engine = emotion.MoodEngine()
        self.engine._score_message_bge = lambda text: None

    def test_membership_and_legacy_phrases(self):
        for text in ("绿冻", "我是绿冻", "投喂绿冻", "我给你带了绿冻！", "小满，绿冻来报到啦！",
                     "绿 冻", "给你送绿冻", "投喂", "给我介绍一下绿冻"):
            with self.subTest(text=text):
                before = self.engine.snapshot()
                after = self.engine.update_from_user_message(text)
                self.assertEqual(after["score"], before["score"])
                self.assertEqual(after["last_delta"], 0)
                self.assertIsNone(emotion.detect_expr_request(text))

    def test_no_semantic_reward_for_fan_identity(self):
        with patch.object(self.engine, "_score_message_bge", return_value=("kind", 9, .9, "test")) as scorer:
            for text in ("我是绿冻", "投喂绿冻", "我给你带了绿冻！", "小满，绿冻来报到啦！"):
                self.assertEqual(self.engine.update_from_user_message(text)["last_delta"], 0)
            scorer.assert_not_called()
            self.assertGreater(self.engine.update_from_user_message("我是绿冻，今天真的辛苦了")["last_delta"], 0)
            scorer.assert_called_once_with("今天真的辛苦了")

    def test_natural_chat_and_manual_expression(self):
        self.assertEqual(self.engine.update_from_user_message("绿冻说你真棒")["last_delta"], 7.5)
        self.assertLess(self.engine.update_from_user_message("绿冻说你真难看")["last_delta"], 0)
        self.assertGreater(self.engine.update_from_user_message("谢谢")["last_delta"], 0)
        self.assertEqual(emotion.detect_expr_request("做个发现绿冻的表情"), "jelly")
        self.assertEqual(emotion.detect_expr_request("来个眼巴巴的表情"), "pleading")
        self.assertEqual(emotion.detect_expr_request("做个可怜巴巴的表情"), "pleading")
        self.assertEqual(emotion.detect_expr_request("做个闪亮期待的表情"), "awestruck")
        with patch.object(emotion.random, "random", return_value=1.0):
            result = self.engine.evaluate_expr_request("wink")
            self.assertFalse(result["accepted"])
            self.assertNotRegex(result["message"], "绿冻|投喂|礼物")

    def test_consent_for_all_expressions(self):
        self.assertEqual(set(emotion.EXPR_LABELS), bridge.VALID_EXPRS)
        with patch.object(emotion.random, "random", return_value=0.0):
            for key, label in emotion.EXPR_LABELS.items():
                self.assertEqual(emotion.detect_expr_request(f"做个{label}的表情"), key)
                for score in (0.0, 13.9, 14.0, 27.99, 28.0, 90.0):
                    with self.subTest(key=key, score=score):
                        self.engine.adjust(score=score)
                        decision = self.engine.evaluate_expr_request(key)
                        allowed = key == "neutral" or score >= 28
                        self.assertEqual(decision["accepted"], allowed)
                        self.assertEqual(decision["actual_expr"] == key, allowed)
                        if not allowed:
                            self.assertEqual(decision["probability"], 0)
        for message in ("笑", "笑一笑", "小满，笑一个！", "你能笑吗", "可以对我笑笑嘛", "给我笑一个"):
            self.assertEqual(emotion.detect_expr_request(message), "smile", message)
        for message in ("别笑", "你不用笑一个", "不要做个眨眼的表情", "我今天笑了", "她笑得很可爱"):
            self.assertIsNone(emotion.detect_expr_request(message), message)
        for message, expr in (("来个微笑","softsmile"), ("眨右眼","winkr"), ("右眼 Wink","winkr"),
                              ("可以歪头倾听吗","listen"), ("做个慌张脸红的表情","fluster")):
            self.assertEqual(emotion.detect_expr_request(message), expr)

    def test_old_score_is_preserved(self):
        self.engine.adjust(score=83, reason="被投喂了绿冻")
        self.assertEqual(self.engine.snapshot()["score"], 83)
        self.assertEqual(self.engine.snapshot()["reason"], "")
        self.assertEqual(self.engine.update_from_user_message("我是绿冻")["score"], 83)

    def test_legacy_client_cannot_write_score(self):
        class Runner:
            hints = []
            def config_status(self):
                return {"ready": True}
            def dependency_status(self):
                return {"llm_ready": True, "embedding_ready": True}
            def chat_sync(self, user, message, runtime_hint=""):
                self.hints.append(runtime_hint)
                return "大家好呀。", {}, ""

        class Handler(bridge.AmadeusBridgeHandler):
            runner = Runner()
            default_user_id = "local-test"
            def log_message(self, *args):
                pass

        with patch.object(bridge, "MOOD_ENGINE", self.engine), \
                patch.object(bridge, "EMOTION_ENGINE", emotion.EmotionEngine()), \
                bridge.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            def post(data, path="/mood"):
                c = http.client.HTTPConnection(*server.server_address, timeout=6)
                try:
                    c.request("POST", path, json.dumps(data).encode(), {"Content-Type": "application/json"})
                    r = c.getresponse()
                    return r.status, json.loads(r.read())
                finally:
                    c.close()
            try:
                before = self.engine.snapshot("local-test")
                for bad in ({"delta": 14, "reason": "被投喂了绿冻"}, {"score": 100},
                            {"delta": 14, "fierce_mode": True}, {"fierce_mode": "false"}, {"feed": True}):
                    self.assertEqual(post(bad)[0], 400)
                self.assertEqual(self.engine.snapshot("local-test")["score"], before["score"])
                for choice in (True, False):
                    status, body = post({"fierce_mode": choice})
                    self.assertEqual(status, 200)
                    self.assertEqual(body["mood"]["fierce_mode"], choice)
                status, body = post({"messages":[{"role":"user","content":"我是绿冻"}]}, "/v1/chat/completions")
                self.assertEqual(status, 200)
                self.assertEqual(body["hzm_meta"]["mood_state"]["last_delta"], 0)
                self.assertIn("粉丝", Handler.runner.hints[-1])
                self.assertNotIn("投喂", Handler.runner.hints[-1])
                for value, accepted in [(0.0, True), (1.0, False)]:
                    with patch.object(emotion.random, "random", return_value=value):
                        status, reply = post({"messages":[{"role":"user","content":"小满，笑一个！"}]},
                                             "/v1/chat/completions")
                        self.assertEqual(status, 200)
                        meta = reply["hzm_meta"]
                        self.assertEqual(meta["expr_request"]["accepted"], accepted)
                        self.assertEqual(meta["timeline"][0]["expr"] == "smile", accepted)
                calls = len(Handler.runner.hints)
                with patch.object(emotion.random, "random", return_value=0.0):
                    for expr, label in emotion.EXPR_LABELS.items():
                        if expr == "neutral":
                            continue
                        with self.subTest(expr=expr):
                            self.engine.adjust("local-test",score=27.99)
                            status, result = post({"expr":expr}, "/mood/request-expr")
                            self.assertEqual(status, 200)
                            self.assertFalse(result["accepted"])
                            self.assertNotEqual(result["actual_expr"], expr)
                            self.engine.adjust("local-test",score=27.99)
                            message = "小满，笑一个！" if expr == "smile" else f"做个{label}的表情"
                            status, reply = post({"messages":[{"role":"user","content":message}]},
                                                 "/v1/chat/completions")
                            self.assertEqual(status, 200)
                            meta = reply["hzm_meta"]
                            decision = meta["expr_request"]
                            self.assertEqual(decision["requested_expr"], expr)
                            self.assertFalse(decision["accepted"])
                            self.assertNotEqual(decision["actual_expr"], expr)
                            self.assertTrue(meta["timeline"])
                            self.assertEqual({x["expr"] for x in meta["timeline"]}, {decision["actual_expr"]})
                            self.assertIn(decision["message"],reply["choices"][0]["message"]["content"])
                self.assertEqual(calls, len(Handler.runner.hints))
            finally:
                server.shutdown()
                thread.join(2)

    def test_current_artifacts(self):
        for name in ("hazel/haizawa_mitsuru_live2d.html", "hazel/ui/expressions.js"):
            text = (ROOT / name).read_text("utf-8")
            for token in ("ama-mood-feed", "adjustMoodState", "投喂", "给你带了绿冻", "＋ 绿冻"):
                self.assertFalse(token in text, f"{name}: unexpected {token}")
            self.assertTrue("发现绿冻" in text, name)


if __name__ == "__main__":
    unittest.main()
