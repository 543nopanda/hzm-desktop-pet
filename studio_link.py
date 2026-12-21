"""In-memory, loopback-only transport for transparent stage poses."""
from __future__ import annotations

import json
import math
import threading
import time
from typing import Any


def frame_payload(value: Any) -> str | None:
    """The Web Item receives a bounded numeric vector, never a chat or a token."""
    if not isinstance(value, list) or not 40 <= len(value) <= 768:
        return None
    if not all(type(x) in (int, float) and -1e12 <= x <= 1e12 and math.isfinite(x) for x in value):
        return None
    if value[0] != 1:
        return None
    return json.dumps(value, separators=(",", ":"), allow_nan=False)


class StudioLink:
    """Only a controller that requested the output can replace its own frame."""

    def __init__(self, http_port: int):
        from websockets.sync.server import serve

        self.guard = threading.Condition()
        self.source = None
        self.output_count = 0
        self.latest = ""
        self.serial = 0
        self.closed = False
        allowed = [f"http://{host}:{http_port}" for host in ("127.0.0.1", "localhost")]
        self.server = serve(self._accept, "127.0.0.1", 0, origins=allowed, compression=None,
                            max_size=16384, close_timeout=.6, open_timeout=3)
        self.port = self.server.socket.getsockname()[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def close(self) -> None:
        with self.guard:
            self.closed = True
            self.guard.notify_all()
        for connection in tuple(self.server.connections):
            connection.close(1001, "studio stopped")
        self.server.shutdown()
        self.thread.join(timeout=2)

    def _accept(self, ws) -> None:
        from websockets.exceptions import ConnectionClosed

        try:
            if ws.request.path == "/stage":
                self._stage(ws)
            elif ws.request.path == "/studio":
                self._studio(ws)
            else:
                ws.close(1008, "unknown channel")
        except (ConnectionClosed, TimeoutError, OSError):
            return
        except (ValueError, TypeError, KeyError, RecursionError):
            ws.close(1008, "invalid message")

    def _stage(self, ws) -> None:
        with self.guard:
            self.output_count += 1
        try:
            seen = -1
            while not self.closed:
                with self.guard:
                    self.guard.wait_for(lambda: self.serial != seen or self.closed, timeout=1)
                    if self.closed:
                        return
                    live = self.serial != seen
                    seen, frame = self.serial, self.latest
                # A ping detects a closed receiver even when no page is sending.
                if live:
                    ws.send(frame or "[]")
                else:
                    ws.ping()
        finally:
            with self.guard:
                self.output_count -= 1

    def _release(self, ws) -> None:
        with self.guard:
            if self.source is ws:
                self.source = None
                self.latest = ""
                self.serial += 1
                self.guard.notify_all()

    def _studio(self, ws) -> None:
        next_status = 0.0
        last = ""
        try:
            while not self.closed:
                now = time.monotonic()
                if now >= next_status:
                    status = {}
                    with self.guard:
                        status.update(publishing=self.source is ws, viewers=self.output_count,
                                      busy=self.source is not None and self.source is not ws)
                    payload = json.dumps(status, ensure_ascii=False, separators=(",", ":"))
                    if last != payload:
                        ws.send(payload)
                        last = payload
                    next_status = now + .15
                try:
                    raw = ws.recv(timeout=max(.001, next_status - time.monotonic()))
                except TimeoutError:
                    continue
                if not isinstance(raw, str):
                    raise ValueError()
                item = json.loads(raw)
                if isinstance(item, list):
                    if self.source is not ws:
                        continue
                    frame = frame_payload(item)
                    if not frame:
                        raise ValueError()
                    with self.guard:
                        if self.source is ws:
                            self.latest = frame
                            self.serial += 1
                            self.guard.notify_all()
                    continue
                if not isinstance(item, dict):
                    raise ValueError()
                action = item.get("action")
                if action == "publish":
                    with self.guard:
                        if not self.source:
                            self.source = ws
                elif action == "release":
                    self._release(ws)
                else:
                    raise ValueError()
                next_status = 0
        finally:
            self._release(ws)
