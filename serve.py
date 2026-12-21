"""Serve a fixed set of files and an optional chat adapter on IPv4 loopback."""
from __future__ import annotations

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from bot_adapter import Bot
from studio_link import StudioLink

WEB = Path(__file__).resolve().parent / "web"
PAGES = {"/", "/stage", "/index.html"}
SCRIPTS = {"avatar.js", "locks.js", "mesh.js", "optics.js", "pose.js", "runtime.js", "studio.js"}
ASSETS = {"/" + name: name for name in SCRIPTS | {"style.css"}}
MAX_CHAT_SIZE = 4096


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args) -> None:
        # Avoid logging URLs or typed messages.
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def _allowed(self, require_origin=False) -> bool:
        port = self.server.server_port
        host = self.headers.get("Host")
        if host not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            return False
        origin = self.headers.get("Origin")
        return (origin is None and not require_origin) or origin == f"http://{host}"

    def _write(self, status: int, data: bytes, mime: str):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Content-Security-Policy", (
            "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; "
            "form-action 'none'; connect-src 'self' ws://127.0.0.1:" + str(self.server.link.port)
        ))
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status: int, item: dict):
        self._write(status, json.dumps(item, ensure_ascii=False).encode("utf-8"), "application/json")

    def do_GET(self):
        if not self._allowed():
            return self._json(403, {})
        route = urlsplit(self.path).path
        if route == "/studio/link":
            return self._json(200, {"app": "hzm-desktop-pet", "port": self.server.link.port,
                                    "chatReady": self.server.bot is not None})
        if route == "/favicon.ico":
            return self._write(204, b"", "image/x-icon")
        if route in PAGES:
            name, mime = "index.html", "text/html"
        elif route in ASSETS:
            name = ASSETS[route]
            mime = "text/css" if name.endswith(".css") else "text/javascript"
        else:
            return self._json(404, {})
        self._write(200, (WEB / name).read_bytes(), mime)

    def do_POST(self):
        if not self._allowed(require_origin=True):
            return self._json(403, {})
        if self.path != "/chat" or self.server.bot is None:
            return self._json(404, {})
        if self.headers.get_content_type() != "application/json":
            return self._json(415, {})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_CHAT_SIZE or self.headers.get("Transfer-Encoding"):
                return self._json(413, {})
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            message = data.get("message") if isinstance(data, dict) else None
            if not isinstance(message, str) or not 1 <= len(message.strip()) <= 400:
                return self._json(400, {})
            message.encode("utf-8")
        except (ValueError, RecursionError):
            return self._json(400, {})
        try:
            text = self.server.bot.ask(message.strip())
        except BlockingIOError:
            return self._json(429, {})
        except TimeoutError:
            return self._json(504, {})
        except Exception:
            return self._json(502, {})
        self._json(200, {"text": text})


class LabServer(ThreadingHTTPServer):
    def __init__(self, port=0, bot=None):
        super().__init__(("127.0.0.1", port), Handler)
        self.bot = bot
        try:
            self.link = StudioLink(self.server_port)
        except BaseException:
            super().server_close()
            raise

    def server_close(self):
        super().server_close()
        if hasattr(self, "link"):
            self.link.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8768)
    parser.add_argument("--bot-module", help="Trusted Python module exposing async handle_chat")
    parser.add_argument("--user-id", default="desktop-lab")
    args = parser.parse_args()
    bot = Bot(args.bot_module, args.user_id) if args.bot_module else None
    try:
        with LabServer(args.port, bot) as server:
            print(f"http://127.0.0.1:{server.server_port}/", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if bot:
            bot.close()


if __name__ == "__main__":
    main()
