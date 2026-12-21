import json
import sys
import threading
import types
import unittest
from http.client import HTTPConnection

from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import connect

from bot_adapter import Bot
from serve import LabServer
from studio_link import frame_payload


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.server = LabServer()
        self.port = self.server.server_port
        self.origin = f"http://127.0.0.1:{self.port}"
        self.endpoint = f"ws://127.0.0.1:{self.server.link.port}"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(3)

    def request(self, path, body=None, origin=None, host=None):
        headers = {"Content-Type": "application/json"}
        if origin:
            headers["Origin"] = origin
        if host:
            headers["Host"] = host
        conn = HTTPConnection("127.0.0.1", self.port, timeout=3)
        try:
            conn.request("GET" if body is None else "POST", path, body, headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_private_files_are_not_routes(self):
        for path in ["/", "/index.html", "/mesh.js", "/style.css", "/stage"]:
            self.assertEqual(self.request(path)[0], 200)
        for path in ["/.env", "/serve.py", "/../LICENSE", "/%2e%2e/.git/config", "/.git/HEAD"]:
            self.assertEqual(self.request(path)[0], 404)
        self.assertEqual(self.request("/", host="invalid.example")[0], 403)
        self.assertEqual(self.request("/chat", "{}", self.origin)[0], 404)
        self.assertEqual(self.request("/chat", "{}")[0], 403)
        with self.assertRaises(InvalidStatus):
            connect(self.endpoint+"/studio", origin="https://invalid.example", proxy=None)

    def test_desktop_identity(self):
        status, data = self.request("/studio/link", origin=self.origin)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data), {
            "app": "hzm-desktop-pet", "port": self.server.link.port, "chatReady": False
        })
        self.assertEqual(self.request("/desktop/main.cjs")[0], 404)

    def test_chat_is_opt_in(self):
        core = types.ModuleType("fake_core")

        async def handle_chat(*, user_id, user_msg, authored_text, is_group):
            self.assertEqual(user_id, "local-test")
            self.assertEqual(user_msg, authored_text)
            self.assertFalse(is_group)
            return "reply " + user_msg

        core.handle_chat = handle_chat
        sys.modules[core.__name__] = core
        self.addCleanup(sys.modules.pop, core.__name__)
        bot = Bot(core.__name__, "local-test")
        self.addCleanup(bot.close)
        self.server.bot = bot
        self.assertTrue(json.loads(self.request("/studio/link", origin=self.origin)[1])["chatReady"])
        self.assertEqual(self.request("/chat", "{}", self.origin)[0], 400)
        self.assertEqual(self.request("/chat", "x"*5000, self.origin)[0], 413)
        self.assertEqual(self.request("/chat", "{}", "http://other.invalid")[0], 403)
        code, raw = self.request("/chat", '{"message":"test"}', self.origin)
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(raw), {"text": "reply test"})

    def test_publish_and_release(self):
        options = dict(origin=self.origin, proxy=None, close_timeout=1)
        with connect(self.endpoint+"/studio", **options) as studio, \
             connect(self.endpoint+"/stage", **options) as stage:
            self.assertEqual(stage.recv(timeout=2), "[]")
            studio.send('{"action":"publish"}')
            for _ in range(4):
                if json.loads(studio.recv(timeout=2))["publishing"]:
                    break
            else:
                self.fail("No publisher")
            packet = [1] + [0]*39
            studio.send(json.dumps(packet))
            self.assertEqual(json.loads(stage.recv(timeout=2)), packet)
            studio.send('{"action":"release"}')
            self.assertEqual(stage.recv(timeout=2), "[]")
            studio.send('{"action":"connect"}')
            with self.assertRaises(ConnectionClosed):
                for _ in range(5):
                    studio.recv(timeout=2)

    def test_pose_constraints(self):
        for value in (None, [], [1]*39, [1]*769, [2]+[0]*39,
                      [1]*39+[True], [1]*39+[float("nan")], [1]*39+["x"]):
            self.assertIsNone(frame_payload(value))


if __name__ == "__main__":
    unittest.main()
