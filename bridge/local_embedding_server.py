#!/usr/bin/env python3
"""本地 OpenAI 兼容 Embedding 服务（给 Hzm-AI-Bot 的本地 Qwen 模式用）。

Hzm-AI-Bot 原本把 ZHIPU_API_KEY 指向智谱 embedding-3（2048 维）。
本地模式用已下载的 BAAI/bge-small-zh-v1.5（512 维）替代，端口 8090。
需要带 fastembed + onnxruntime + numpy 的 Python 环境（本机是
local/bot-env）。

接口：
    GET  /health          {"ok": true, ...}
    GET  /v1/models
    POST /v1/embeddings   OpenAI embeddings 格式
    POST /embeddings      同上
"""
from __future__ import annotations

import argparse
from pathlib import Path
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

DEFAULT_MODEL = "BAAI/bge-small-zh-v1.5"
DEFAULT_CACHE_DIR = str(Path(__file__).resolve().parent.parent / "local" / "models")
MAX_INPUTS = 256
MAX_TEXT_CHARS = 12000


class EmbeddingHandler(BaseHTTPRequestHandler):
    embedder = None
    model_name = DEFAULT_MODEL
    cache_dir = DEFAULT_CACHE_DIR
    lock = threading.Lock()

    def log_message(self, fmt, *args):
        print(f"[embed] {self.address_string()} {fmt % args}", flush=True)

    def _send_json(self, code: int, obj: Any) -> None:
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0].rstrip("/") or "/"
        if path in ("/health", "/healthz"):
            self._send_json(200, {
                "ok": True,
                "service": "hzm-local-embedding",
                "model": self.model_name,
                "dim": 512,
                "cache_dir": self.cache_dir,
            })
            return
        if path in ("/v1/models", "/models"):
            self._send_json(200, {
                "object": "list",
                "data": [{
                    "id": self.model_name,
                    "object": "model",
                    "created": 0,
                    "owned_by": "local-fastembed",
                }],
            })
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0].rstrip("/") or "/"
        if path not in ("/v1/embeddings", "/embeddings"):
            self._send_json(404, {"error": "Not found"})
            return
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > 8_000_000:
            self._send_json(413, {"error": "Body too large or empty"})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as e:
            self._send_json(400, {"error": f"Invalid JSON: {e}"})
            return
        raw = payload.get("input")
        if isinstance(raw, str):
            inputs = [raw]
        elif isinstance(raw, list):
            inputs = [str(x) for x in raw]
        else:
            self._send_json(400, {"error": "input must be a string or an array of strings"})
            return
        if not inputs or len(inputs) > MAX_INPUTS:
            self._send_json(400, {"error": f"input must contain 1..{MAX_INPUTS} items"})
            return
        if any(len(x) > MAX_TEXT_CHARS for x in inputs):
            self._send_json(400, {"error": f"input item exceeds {MAX_TEXT_CHARS} chars"})
            return
        try:
            with self.lock:
                vectors = [list(map(float, v)) for v in self.embedder.embed(inputs)]
        except Exception as e:
            self._send_json(500, {"error": f"embedding failed: {e}"})
            return
        data = [
            {"object": "embedding", "embedding": vec, "index": i}
            for i, vec in enumerate(vectors)
        ]
        self._send_json(200, {
            "object": "list",
            "data": data,
            "model": payload.get("model") or self.model_name,
            "usage": {
                "prompt_tokens": sum(max(1, len(x) // 2) for x in inputs),
                "total_tokens": sum(max(1, len(x) // 2) for x in inputs),
            },
        })


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Local OpenAI-compatible embeddings for Hzm-AI-Bot")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8090)
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--cache-dir", default=DEFAULT_CACHE_DIR)
    ap.add_argument("--batch-size", type=int, default=32)
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args(argv)

    try:
        from fastembed import TextEmbedding
    except Exception as e:
        print(f"[x] 缺少 fastembed/onnxruntime：{e}")
        print("    请用已安装依赖的 Python 启动，例如：")
        print(r"    local\bot-env\Scripts\python.exe bridge\local_embedding_server.py")
        return 2

    try:
        embedder = TextEmbedding(
            model_name=args.model,
            cache_dir=args.cache_dir,
            batch_size=args.batch_size,
            threads=args.threads,
        )
    except Exception as e:
        print(f"[x] 加载本地 embedding 模型失败：{e}")
        print(f"    模型：{args.model}；缓存目录：{args.cache_dir}")
        return 2

    EmbeddingHandler.embedder = embedder
    EmbeddingHandler.model_name = args.model
    EmbeddingHandler.cache_dir = args.cache_dir

    srv = ThreadingHTTPServer((args.host, args.port), EmbeddingHandler)
    print("=" * 60)
    print("  Hzm-AI-Bot 本地 Embedding 服务")
    print(f"  模型      : {args.model} (512 dim)")
    print(f"  缓存目录  : {args.cache_dir}")
    print(f"  端点      : http://{args.host}:{args.port}/v1/embeddings")
    print("=" * 60)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
