"""Optional Hzm-AI-Bot adapter. The caller selects an initialized module.

No credentials, chat history, or default assistant replies ship with the lab.
The selected module owns its own network, logs, memory, and configuration.
"""
from __future__ import annotations

import asyncio
import importlib
import inspect
import threading


async def reply_text(core, user_id: str, message: str) -> str:
    reply = await core.handle_chat(user_id=user_id, user_msg=message,
                                   is_group=False, authored_text=message)
    if reply is None:
        raise RuntimeError("Bot returned no text")
    text = str(reply).strip()
    fallback = getattr(core, "is_fallback_reply", None)
    if not text or (callable(fallback) and fallback(text)):
        raise RuntimeError("Bot returned a fallback")
    return text[:4000]


class Bot:
    """Use one thread and event loop for persistent async clients."""

    def __init__(self, module: str, user_id: str):
        self.user_id = user_id
        self._busy = threading.Lock()
        self._loop = asyncio.new_event_loop()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()
        try:
            self.core = asyncio.run_coroutine_threadsafe(
                self._load(module), self._loop
            ).result(timeout=90)
        except BaseException:
            self.close()
            raise

    @staticmethod
    async def _load(module: str):
        core = importlib.import_module(module)
        if not inspect.iscoroutinefunction(getattr(core, "handle_chat", None)):
            raise TypeError("Expected async handle_chat")
        return core

    def _run(self) -> None:
        asyncio.set_event_loop(self._loop)
        try:
            self._loop.run_forever()
        finally:
            pending = asyncio.all_tasks(self._loop)
            for task in pending:
                task.cancel()
            if pending:
                self._loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
            self._loop.run_until_complete(self._loop.shutdown_asyncgens())
            self._loop.close()

    def ask(self, message: str) -> str:
        if not self._busy.acquire(blocking=False):
            raise BlockingIOError("Another request is still active")
        try:
            pending = asyncio.run_coroutine_threadsafe(
                reply_text(self.core, self.user_id, message), self._loop
            )
            try:
                return pending.result(timeout=60)
            except TimeoutError:
                pending.cancel()
                raise
        finally:
            self._busy.release()

    def close(self) -> None:
        if not self._loop.is_closed():
            self._loop.call_soon_threadsafe(self._loop.stop)
        self._thread.join(timeout=3)
