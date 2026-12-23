"""Local, user-scoped transcript for the desktop pet and the loopback studio.

Only complete turns are appended. The model's context window, prompts, audio,
and the user's original avatar file never come from this database.
"""
from __future__ import annotations

import base64
import json
import re
import secrets
import sqlite3
import struct
import time
import zlib
from contextlib import closing
from pathlib import Path
from threading import Lock

PAGE = 24
AVATAR_SIZE = 160
PNG = b"\x89PNG\r\n\x1a\n"
AVATAR = "data:image/png;base64,"
TAG = re.compile(r"\[[a-zA-Z_-]+\]")
STORAGE_ERRORS = (OSError, sqlite3.Error)


def avatar_png(value: str) -> str:
    """Keep only a small canvas PNG. Drop EXIF and all ancillary chunks."""
    if value == "":
        return ""
    if not isinstance(value, str) or len(value) > 155000 or not value.startswith(AVATAR):
        raise ValueError("avatar")
    data = base64.b64decode(value[len(AVATAR):], validate=True)
    if not data.startswith(PNG):
        raise ValueError("PNG")
    offset = len(PNG)
    result = bytearray(PNG)
    image = bytearray()
    header = struct.pack(">IIBBBBB", AVATAR_SIZE, AVATAR_SIZE, 8, 6, 0, 0, 0)
    while offset + 12 <= len(data):
        size = int.from_bytes(data[offset:offset + 4], "big")
        end = offset + size + 12
        kind = data[offset + 4:offset + 8]
        chunk = data[offset + 8:end - 4]
        if end > len(data) or zlib.crc32(kind + chunk) != int.from_bytes(data[end - 4:end], "big"):
            raise ValueError("chunk")
        if offset == len(PNG):
            if kind != b"IHDR" or chunk != header:
                raise ValueError("size")
        elif kind == b"IDAT":
            image.extend(chunk)
        elif kind == b"IEND" and size == 0 and end == len(data):
            count = AVATAR_SIZE * (1 + AVATAR_SIZE * 4)
            try:
                stream = zlib.decompressobj()
                pixels = stream.decompress(image, count + 1)
            except zlib.error as exc:
                raise ValueError("pixels") from exc
            if (not stream.eof or stream.unused_data or len(pixels) != count
                    or max(pixels[::AVATAR_SIZE * 4 + 1]) > 4):
                raise ValueError("pixels")
            result.extend(data[offset:end])
            return AVATAR + base64.b64encode(result).decode("ascii")
        elif not kind[0] & 32:
            raise ValueError("unsupported PNG")
        if kind in (b"IHDR", b"IDAT"):
            result.extend(data[offset:end])
        offset = end
    raise ValueError("incomplete PNG")


def previous_turns(folder: Path, owner: str):
    """Seed once from intact pairs in this profile's legacy short-term file."""
    if not re.fullmatch(r"[\w.-]+", owner):
        return
    source = folder / "short_term" / (owner + ".json")
    try:
        if source.is_symlink() or source.stat().st_size > 1_000_000:
            return
        entries = json.loads(source.read_text("utf-8-sig"))
    except (OSError, ValueError):
        return
    if not isinstance(entries, list):
        return
    recent = entries[-10:]
    for a, b in zip(recent, recent[1:]):
        if not isinstance(a, dict) or not isinstance(b, dict):
            continue
        first, last = a.get("text"), b.get("text")
        if not isinstance(first, str) or not first.startswith("用户："):
            continue
        if not isinstance(last, str) or not last.startswith("灰泽满："):
            continue
        sent, received = a.get("t"), b.get("t")
        if not all(type(t) in (float, int) and 0 < t < 1e11 for t in (sent, received)):
            continue
        user = first[3:].strip()
        reply = TAG.sub("", last[4:]).strip()
        if user and reply:
            yield owner, user[:4000], reply[:4000], int(sent * 1000), int(received * 1000)


class ChatHistory:
    """Each request gets its own connection. IDs give stable pagination across restarts."""

    insert = "INSERT INTO turns(owner, user, reply, sent, received) VALUES(?, ?, ?, ?, ?)"

    def __init__(self, folder: Path, owner: str):
        self.owner = owner
        # Web and pet requests share this store. Queue writers before opening
        # SQLite connections so a run of slow commits cannot starve another writer.
        self._writer = Lock()
        self.path = folder / "chat_history.sqlite3"
        folder.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db, db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS profiles(
                    owner TEXT PRIMARY KEY, thread TEXT NOT NULL,
                    avatar TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS turns(
                    id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL,
                    user TEXT NOT NULL, reply TEXT NOT NULL, sent INTEGER NOT NULL, received INTEGER NOT NULL);
                CREATE INDEX IF NOT EXISTS chronological ON turns(owner, id);
            """)
            created = db.execute("INSERT OR IGNORE INTO profiles(owner, thread) VALUES(?, ?)",
                                 (owner, secrets.token_hex(12)))
            if created.rowcount:
                db.executemany(self.insert, previous_turns(folder, owner))
            self.thread = db.execute("SELECT thread FROM profiles WHERE owner=?", (owner,)).fetchone()[0]

    def connect(self):
        return sqlite3.connect(self.path, timeout=3)

    def append(self, user: str, tagged: str, sent: int) -> int | None:
        reply = TAG.sub("", tagged).strip()
        if not reply or not user.strip():
            return None
        with self._writer, closing(self.connect()) as db, db:
            return db.execute(self.insert, (self.owner, user.strip()[:4000], reply[:4000],
                                            sent, int(time.time() * 1000))).lastrowid

    def page(self, data: dict) -> dict:
        if set(data) - {"before", "after", "query", "version", "thread"}:
            raise ValueError("fields")
        before, after, query = data.get("before", 0), data.get("after", 0), data.get("query", "")
        if (not all(type(i) is int and 0 <= i < 2**53 for i in (before, after))
                or (before and after) or not isinstance(query, str) or len(query) > 80):
            raise ValueError("cursor")
        with closing(self.connect()) as db:
            db.row_factory = sqlite3.Row
            db.execute("BEGIN")
            profile = db.execute("SELECT thread, version FROM profiles WHERE owner=?", (self.owner,)).fetchone()
            current = data.get("thread") == profile["thread"]
            if not current:
                before = after = 0
            response = {"ok": True, **dict(profile)}
            if not current or profile["version"] != data.get("version"):
                response["avatar"] = db.execute("SELECT avatar FROM profiles WHERE owner=?", (self.owner,)).fetchone()[0]
            sql = "SELECT id, user, reply, sent, received FROM turns WHERE owner=?"
            params = [self.owner]
            if query:
                sql += " AND (instr(lower(user),lower(?)) OR instr(lower(reply),lower(?)))"
                params.extend((query, query))
            if before or after:
                sql += " AND id < ?" if before else " AND id > ?"
                params.append(before or after)
            sql += " ORDER BY id ASC" if after else " ORDER BY id DESC"
            rows = db.execute(sql + " LIMIT ?", [*params, PAGE + 1]).fetchall()
            page = [dict(row) for row in rows[:PAGE]]
            response["more"] = len(rows) > PAGE
            response["turns"] = page if after else page[::-1]
            return response

    def update(self, data: dict) -> dict:
        """An old window cannot change a profile after the installation changes."""
        if not isinstance(data.get("thread"), str):
            raise ValueError("thread")
        if set(data) == {"thread", "avatar"}:
            sql, value = "UPDATE profiles SET avatar=?, version=version+1", avatar_png(data["avatar"])
        elif set(data) == {"thread", "clear"} and data["clear"] is True:
            sql, value = "UPDATE profiles SET thread=?", secrets.token_hex(12)
        else:
            raise ValueError("fields")
        with self._writer:
            with closing(self.connect()) as db, db:
                changed = db.execute(sql + " WHERE owner=? AND thread=?", (value, self.owner, data["thread"]))
                if not changed.rowcount:
                    raise ValueError("stale thread")
                if data.get("clear"):
                    db.execute("DELETE FROM turns WHERE owner=?", (self.owner,))
            if data.get("clear"):
                self.thread = value
        return self.page({})
