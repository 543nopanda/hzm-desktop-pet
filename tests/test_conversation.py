"""Local-only history and profile tests using a temporary installation and no model."""
import base64
import http.client
import json
import sqlite3
import struct
import sys
import tempfile
import threading
import unittest
import zlib
from concurrent.futures import ThreadPoolExecutor, wait
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
import vad_emotion as emotion
from chat_history import ChatHistory, avatar_png, PAGE, AVATAR_SIZE, AVATAR, PNG

with patch.object(emotion.MoodEngine, "_load", return_value=None):
    import amadeus_bridge as bridge


def make_avatar(side=AVATAR_SIZE):
    def chunk(name, value):
        return struct.pack(">I", len(value)) + name + value + struct.pack(">I", zlib.crc32(name + value))
    header = struct.pack(">IIBBBBB", side, side, 8, 6, 0, 0, 0)
    raw = (b"\0" + b"\x66\xaa\x55\xff" * side) * side
    data = (PNG + chunk(b"IHDR", header) + chunk(b"tEXt", b"private") +
            chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return AVATAR + base64.b64encode(data).decode("ascii")


class HistoryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)

    def test_migrate_once_and_clear(self):
        path = self.folder / "short_term"
        path.mkdir()
        entries = [{"text": value, "t": 100} for value in
                   ["灰泽满：缺了上句", "用户：早呀🌱", "灰泽满：[softsmile] 早上好", "用户：尚未回复"]]
        (path / "test.json").write_text(json.dumps(entries), "utf-8")
        history = ChatHistory(self.folder, "test")
        first = history.page({})
        self.assertEqual([(r["user"], r["reply"]) for r in first["turns"]], [("早呀🌱", "早上好")])
        self.assertEqual(ChatHistory(self.folder, "test").page({}), first)
        self.assertEqual(ChatHistory(self.folder, "other").page({})["turns"], [])
        cleared = history.update({"thread": first["thread"], "clear": True})
        self.assertNotEqual(first["thread"], cleared["thread"])
        self.assertEqual(ChatHistory(self.folder, "test").page({})["turns"], [])
        self.assertEqual(json.loads((path / "test.json").read_text("utf-8")), entries)
        with self.assertRaises(ValueError):
            history.update({"thread": first["thread"], "clear": True})

    def test_pages_search_restart_and_isolation(self):
        store = ChatHistory(self.folder, "test")
        count = PAGE * 2 + 4
        with ThreadPoolExecutor(max_workers=4) as pool:
            ids = list(pool.map(lambda i: store.append(str(i), "[lean] 试读 "+str(i), i), range(count)))
        self.assertEqual(len(set(ids)), count)
        latest = store.page({})
        self.assertTrue(latest["more"])
        seen = list(latest["turns"])
        store.append("隐藏\n💚", "Look 100%", count)
        args = {"thread": latest["thread"], "version": 0}
        old = latest
        while old["more"]:
            old = store.page({**args, "before": seen[0]["id"]})
            seen = old["turns"] + seen
        self.assertEqual([r["id"] for r in seen], sorted(ids))
        store = ChatHistory(self.folder, "test")
        delta = store.page({**args, "after": seen[-1]["id"]})
        self.assertNotIn("avatar", delta)
        self.assertEqual(len(delta["turns"]), 1)
        for term in ["look", "%", "💚"]:
            self.assertEqual(store.page({"query": term})["turns"], delta["turns"])
        other = ChatHistory(self.folder, "other")
        other.append("私聊", "另一位", 1)
        other.update({"thread": other.page({})["thread"], "clear": True})
        self.assertEqual(store.page({"query": "私聊"})["turns"], [])
        self.assertEqual(store.page({**args, "after": seen[-1]["id"]}), delta)

    def test_slow_commit_does_not_lose_concurrent_turns(self):
        store = ChatHistory(self.folder, "test")
        committing = threading.Event()
        release = threading.Event()

        class SlowCommit(sqlite3.Connection):
            def __exit__(self, *args):
                committing.set()
                if not release.wait(5):
                    raise TimeoutError("test commit was not released")
                return super().__exit__(*args)

        # Fail immediately on SQLite contention. The store must coordinate the
        # two requests independently of the disk speed or SQLite retry budget.
        def connect():
            return sqlite3.connect(store.path, timeout=0, factory=SlowCommit)

        started = threading.Event()

        def second_turn():
            started.set()
            return store.append("web", "ok", 2)

        with patch.object(store, "connect", connect), ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(store.append, "pet", "ok", 1)
            try:
                self.assertTrue(committing.wait(5))
                second = pool.submit(second_turn)
                self.assertTrue(started.wait(5))
                completed, _ = wait([second], timeout=0.1)
                self.assertFalse(completed)
            finally:
                release.set()
            self.assertLess(first.result(), second.result())
        self.assertEqual([row["user"] for row in store.page({})["turns"]], ["pet", "web"])

    def test_avatar_round_trip_and_input_limits(self):
        db = ChatHistory(self.folder, "test")
        thread = db.page({})["thread"]
        uploaded = db.update({"thread": thread, "avatar": make_avatar()})
        self.assertNotIn(b"private", base64.b64decode(uploaded["avatar"][len(AVATAR):]))
        self.assertEqual(ChatHistory(self.folder, "test").page({}), uploaded)
        self.assertEqual(ChatHistory(self.folder, "other").page({})["avatar"], "")
        self.assertEqual(db.update({"thread": thread, "avatar": ""})["avatar"], "")
        for bad in ("data:image/svg+xml;base64,PHN2Zz4=", "https://example.invalid/test",
                    AVATAR + "@", AVATAR + "a"*155001, make_avatar(33), make_avatar()[:-7], None):
            with self.subTest(why=str(bad)[:30]), self.assertRaises(ValueError):
                avatar_png(bad)
        for bad in ({"before": -1}, {"query": []}, {"after": 9, "before": 1}, {"user_id": "other"}):
            with self.assertRaises(ValueError):
                db.page(bad)


class ConversationEndpointTests(unittest.TestCase):
    def test_origin_scope_and_chat(self):
        class Runner:
            def config_status(self):
                return {"ready": True}

            def dependency_status(self):
                return {"llm_ready": True, "embedding_ready": True}

            def chat_sync(self, user, message, runtime_hint=""):
                return "下午好。", {}, ""

        class Handler(bridge.AmadeusBridgeHandler):
            runner = Runner()
            default_user_id = "demo"

            def log_message(self, *args):
                pass

        engine = emotion.MoodEngine()
        engine._score_message_bge = lambda text: None
        path = "/v1/conversation"
        with tempfile.TemporaryDirectory() as temp, patch.object(bridge, "MOOD_ENGINE", engine), \
                patch.object(bridge, "EMOTION_ENGINE", emotion.EmotionEngine()), \
                bridge.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            Handler.history = ChatHistory(Path(temp), "demo")
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            origin = "http://127.0.0.1:" + str(server.server_port)

            def post(route, body, site=origin):
                con = http.client.HTTPConnection(*server.server_address, timeout=5)
                try:
                    con.request("POST", route, json.dumps(body).encode(),
                                {"Content-Type": "application/json", "Origin": site})
                    result = con.getresponse()
                    self.assertEqual(result.getheader("Cache-Control"), "no-store")
                    return result.status, json.loads(result.read())
                finally:
                    con.close()

            try:
                for foreign in ("null", "https://example.invalid", "http://localhost:9233"):
                    self.assertEqual(post(path, {}, foreign)[0], 403)
                    self.assertEqual(post(path + "/profile", {}, foreign)[0], 403)
                self.assertEqual(post(path, {"owner": "other"})[0], 400)
                self.assertEqual(post("/v1/chat/completions", {"messages": []})[0], 400)
                self.assertEqual(post(path, {})[1]["turns"], [])
                payload = {"messages": [{"role": "user", "content": "不要重复保存这句"},
                                        {"role": "user", "content": "午安"}]}
                status, reply = post("/v1/chat/completions", payload)
                self.assertEqual(status, 200)
                rows = post(path, {})[1]["turns"]
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["id"], reply["hzm_meta"]["history_id"])
                self.assertEqual((rows[0]["user"], rows[0]["reply"]), ("午安", "下午好。"))
                with patch.object(Handler.history, "append", side_effect=sqlite3.OperationalError()), \
                        self.assertLogs(level="WARNING"):
                    status, response = post("/v1/chat/completions", payload)
                self.assertEqual(status, 200)
                self.assertIsNone(response["hzm_meta"]["history_id"])
                self.assertEqual(post(path, {})[1]["turns"], rows)
            finally:
                server.shutdown()
                thread.join(2)
