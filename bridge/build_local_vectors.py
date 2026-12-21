#!/usr/bin/env python3
"""用本地 bge-small-zh-v1.5 重建 Hzm-AI-Bot 的两份预计算向量库。

原库是智谱 embedding-3（2048 维），本地模型是 512 维，不能混用。
本脚本调用 local_embedding_server.py，生成：
  persona/injection/11_corpus/corpus_vectors.local-bge.json
  persona/injection/05_core_stories/core_story_vectors.local-bge.json

原始 2048 维向量文件不会被修改；桥接在检测到 HZM_EMBED_BASE_URL 时
会自动切换到这份本地向量文件。

用法：
  python build_local_vectors.py --repo C:\\path\\to\\Hzm-AI-Bot
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def embed_texts(base_url: str, texts: list[str], batch_size: int = 32) -> list[list[float]]:
    url = base_url.rstrip("/") + "/embeddings"
    out: list[list[float]] = []
    for start in range(0, len(texts), batch_size):
        batch = texts[start:start + batch_size]
        body = json.dumps({"model": "local", "input": batch}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        with LOCAL_OPENER.open(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        items = sorted(data.get("data") or [], key=lambda x: int(x.get("index", 0)))
        if len(items) != len(batch):
            raise RuntimeError(f"embedding 返回条数不符：期望 {len(batch)}，实际 {len(items)}")
        out.extend([list(map(float, it["embedding"])) for it in items])
        print(f"  已向量化 {min(start + batch_size, len(texts))}/{len(texts)}", flush=True)
    return out


def atomic_write_json(path: Path, obj) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(path)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build local bge-small vectors for Hzm-AI-Bot")
    ap.add_argument("--repo", required=True, help="Hzm-AI-Bot 仓库根目录")
    ap.add_argument("--embed-url", default="http://127.0.0.1:8090/v1", help="Embedding 服务 /v1 地址")
    ap.add_argument("--model", default="BAAI/bge-small-zh-v1.5")
    ap.add_argument("--batch-size", type=int, default=32)
    args = ap.parse_args(argv)

    repo = Path(args.repo).resolve()
    corpus_src = repo / "persona" / "injection" / "11_corpus" / "corpus_vectors.json"
    corpus_out = corpus_src.with_name("corpus_vectors.local-bge.json")
    story_src = repo / "persona" / "injection" / "05_core_stories" / "core_story_vectors.json"
    story_out = story_src.with_name("core_story_vectors.local-bge.json")

    t0 = time.perf_counter()
    stmt_src = repo / "persona" / "injection" / "11_corpus" / "statement_final.json"
    if stmt_src.is_file():
        stmt_doc = json.loads(stmt_src.read_text(encoding="utf-8"))
        raw_stmts = stmt_doc.get("statements") if isinstance(stmt_doc, dict) else stmt_doc
        texts = [
            str(item.get("statement") if isinstance(item, dict) else item or "").strip()
            for item in (raw_stmts or [])
        ]
        texts = [t for t in texts if t]
        print(f"[corpus from statement_final.json] {len(texts)} 条")
    else:
        corpus = json.loads(corpus_src.read_text(encoding="utf-8"))
        if not isinstance(corpus, list):
            raise SystemExit("corpus_vectors.json 不是列表")
        texts = [str(item.get("text") or "") for item in corpus]
        print(f"[corpus from corpus_vectors.json] {len(texts)} 条")
    vectors = embed_texts(args.embed_url, texts, args.batch_size)
    corpus_local = [
        {"text": text, "vector": vec}
        for text, vec in zip(texts, vectors)
    ]
    atomic_write_json(corpus_out, corpus_local)
    print(f"[ok] {corpus_out}  dim={len(vectors[0]) if vectors else 0}")

    story_doc = json.loads(story_src.read_text(encoding="utf-8"))
    stories = story_doc.get("stories") or []
    story_texts = [str(item.get("text") or "") for item in stories]
    print(f"[core_stories] {len(story_texts)} 条")
    story_vectors = embed_texts(args.embed_url, story_texts, args.batch_size)
    stories_out = [
        {**item, "vector": vec}
        for item, vec in zip(stories, story_vectors)
    ]
    out_doc = {
        "model": args.model,
        "dim": len(story_vectors[0]) if story_vectors else 0,
        "stories": stories_out,
    }
    atomic_write_json(story_out, out_doc)
    print(f"[ok] {story_out}  dim={out_doc['dim']}")
    print(f"完成，用时 {time.perf_counter() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
