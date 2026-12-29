"""SoulLink-inspired continuous VAD emotion engine for Hazel Live2D & TTS.

Borrows the core design of nanlingyin/soullink-emotion-sdk:
- 10 canonical emotions with (Valence, Arousal, Dominance) centroids
- Chinese anchor utterances embedded via local BGE (http://127.0.0.1:8090/v1/embeddings)
  with graceful rule/lexicon fallback when 8090 is offline
- Per-user continuous VAD state with time-decayed conversational inertia
- Maps directly to both Live2D expression tags and the 6-slot voice emotion presets
"""

from __future__ import annotations

import json
import math
import os
import random
import re
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any

LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

BASELINE_VAD = (0.15, 0.30, 0.05)
DEFAULT_INTENSITY = 0.35

# 10 canonical emotions: (valence [-1,1], arousal [0,1], dominance [-1,1], expr, voice_emotion)
CANONICAL_EMOTIONS: dict[str, dict[str, Any]] = {
    "neutral":       {"v": 0.08,  "a": 0.28, "d": 0.05,  "expr": "neutral",   "voice": "neutral"},
    "calm":          {"v": 0.35,  "a": 0.22, "d": 0.10,  "expr": "softsmile", "voice": "gentle"},
    "happy":         {"v": 0.72,  "a": 0.66, "d": 0.30,  "expr": "smile",     "voice": "happy"},
    "excited":       {"v": 0.85,  "a": 0.88, "d": 0.45,  "expr": "grin",      "voice": "happy"},
    "shy":           {"v": 0.30,  "a": 0.48, "d": -0.35, "expr": "shy",       "voice": "gentle"},
    "affectionate":  {"v": 0.78,  "a": 0.42, "d": 0.15,  "expr": "warm",      "voice": "gentle"},
    "curious":       {"v": 0.22,  "a": 0.62, "d": 0.10,  "expr": "curious",   "voice": "curious"},
    "surprised":     {"v": 0.15,  "a": 0.85, "d": -0.10, "expr": "surprise",  "voice": "curious"},
    "playful_tease": {"v": 0.12,  "a": 0.72, "d": 0.55,  "expr": "pout",      "voice": "playful"},
    "fierce":        {"v": -0.58, "a": 0.88, "d": 0.78,  "expr": "angry",     "voice": "fierce"},
    "tired_sad":     {"v": -0.48, "a": 0.18, "d": -0.45, "expr": "half",      "voice": "soft_low"},
}

EXPR_TO_CANONICAL: dict[str, str] = {
    "neutral": "neutral",
    "softsmile": "calm",
    "smile": "happy",
    "grin": "excited",
    "jelly": "excited",
    "wink": "happy",
    "winkr": "happy",
    "smug": "playful_tease",
    "shy": "shy",
    "pout": "playful_tease",
    "angry": "fierce",
    "dark": "fierce",
    "curious": "curious",
    "surprise": "surprised",
    "half": "tired_sad",
    "cry": "tired_sad",
    "think": "curious",
    "tease": "playful_tease",
    "warm": "affectionate",
    "awestruck": "excited",
    "fluster": "shy",
    "sigh": "tired_sad",
    "serious": "neutral",
    "listen": "calm",
    "pleading": "affectionate",
}

ANCHOR_CORPUS: dict[str, list[str]] = {
    "neutral": [
        "嗯，知道了，收到。",
        "我刚到家，先坐一会儿。",
        "今天和平常一样，没什么特别的事。",
        "行吧，那就先这样安排。",
        "我在听呢，你继续说。",
        "明天再说吧，现在先放着。",
        "好的，记下了。",
    ],
    "calm": [
        "慢慢来就好，不用着急。",
        "今晚风很舒服，整个人放松了不少。",
        "安静待一会儿也挺自在的。",
        "没关系，都过去了，先歇会儿吧。",
        "听着雨声发会儿呆，很踏实。",
        "按自己的节奏来就好，别太紧绷。",
        "现在感觉很安稳，很舒服。",
    ],
    "happy": [
        "哈哈哈，今天心情真好！",
        "太棒了，听到这个我好开心呀。",
        "嘿嘿，算你有眼光嘛，真不错。",
        "今天过得还挺开心的，谢谢你！",
        "好耶，终于搞定了，轻松好多。",
        "嘻嘻，跟你聊天挺有意思的。",
        "真的吗，那太好啦！",
    ],
    "excited": [
        "哇塞！真的假的，这也太厉害了吧！",
        "好耶好耶！我超期待这个的！",
        "天哪这也太爽了，我整个人都精神了！",
        "太帅了吧！必须狠狠夸一下！",
        "哇，简直绝了，冲冲冲！",
        "啊啊啊太可爱了，我好喜欢！",
    ],
    "shy": [
        "呜…突然说这种话，怪不好意思的。",
        "别一直盯着我看啦，有点害羞。",
        "才…才没有很开心呢，少在那里乱说。",
        "谢谢你这么夸灰泽满，我有点心虚了。",
        "哎呀，突然这样好让人脸红哦。",
        "小声说一句，其实我挺受用的。",
    ],
    "affectionate": [
        "辛苦啦，忙完今天就早点休息吧。",
        "灰泽满会一直在这里陪着你的。",
        "要好好吃饭，别又熬夜了哦。",
        "晚安呀，做个好梦。",
        "抱抱你，今天已经很努力了。",
        "谢谢你一直这么照顾灰泽满。",
        "听你这么说，心里暖暖的。",
    ],
    "curious": [
        "诶？这是什么呀，快跟我说说。",
        "真的吗？为什么会这样呢？",
        "嗯？你今天怎么这么晚才回来？",
        "咦，我怎么没听说过这个？",
        "后来呢，事情怎么样了？",
        "你是怎么想到这个办法的呀？",
        "奇怪，这里是不是哪里不对？",
    ],
    "surprised": [
        "啊？！吓我一跳！",
        "什么！居然还有这种事情？",
        "不会吧！你认真的吗？",
        "诶？怎么突然变成这样了！",
        "天哪，完全没想到会是这个结果！",
        "吓死灰泽满了，真的假的啊！",
    ],
    "playful_tease": [
        "哼，才不是特意在等你呢！",
        "你少在那边自作多情了，笨蛋。",
        "哎呀，这也能怪灰泽满？不许赖皮！",
        "切，谁信你呀，嘴硬第一名。",
        "气鼓鼓，下次不理你了哦！",
        "哈哈，又抓到你在摸鱼了。",
        "不好意思，这招对灰泽满没用。",
    ],
    "tired_sad": [
        "唉，好困啊……有点撑不住了。",
        "今天好累哦，什么都不想干。",
        "呜呜，有点委屈，怎么这么倒霉。",
        "算了，感觉时间过得好快，不想动了。",
        "好难过啊，心里闷闷的。",
        "唉，可惜了，还是没赶上。",
        "整个人都蔫掉了，想早点睡觉。",
    ],
}

CUE_TO_CANONICAL: list[tuple[tuple[str, ...], str]] = [
    (("露齿", "大笑", "期待", "闪亮", "哇", "元气", "好耶", "grin", "jelly", "awestruck"), "excited"),
    (("放松", "惬意", "温柔", "浅笑", "安慰", "暖", "暖心", "宠溺", "晚安", "抱", "乖", "摸摸", "倾听", "softsmile", "warm", "listen"), "affectionate"),
    (("害羞", "脸红", "心虚", "不好意思", "慌张", "撒娇", "黏", "贴贴", "shy", "fluster"), "shy"),
    (("得意", "傲娇", "吐槽", "调侃", "嘴硬", "鼓腮", "气鼓鼓", "生气", "哼", "嫌弃", "smug", "pout", "angry", "dark", "tease"), "playful_tease"),
    (("惊讶", "震惊", "吓一跳", "惊吓", "surprise"), "surprised"),
    (("疑惑", "好奇", "歪头", "问号", "思索", "思考", "curious", "think"), "curious"),
    (("困", "累", "无奈", "无语", "叹气", "轻叹", "委屈", "哭", "难过", "泪", "懒", "half", "cry", "sigh"), "tired_sad"),
    (("认真", "专注", "正经", "serious"), "neutral"),
    (("开心", "笑", "乐", "嘻嘻", "哈哈", "赞", "比心", "加油", "棒", "眨眼", "wink", "smile"), "happy"),
]

CLAUSE_EXPR_RULES: list[tuple[str, str, str, float]] = [
    (r"(活了|(?<![a-zA-Z])sm(?![a-zA-Z])|wqndyd|iceb|艾斯比|有病吧|神经|赶紧滚|闭嘴|闹麻了|气死灰泽满|怎么这么区)", "angry", "fierce", 0.86),
    (r"(吓我一跳|吓了一跳|大吃一惊|震惊|什么[！!？?]+|不会吧[！!？?]|居然|天哪)", "surprise", "surprised", 0.88),
    (r"(诶诶|别乱说|别一直盯|才…才|才不是.*呢|乱讲|脸红|心虚|捂脸|讨厌啦|哪有)", "fluster", "shy", 0.82),
    (r"(哇塞|哇[！!，,]|太厉害|好厉害|太帅了|绝了|好期待|冲冲冲|超喜欢|闪闪|亮晶晶)", "awestruck", "excited", 0.84),
    (r"(哈哈哈|好耶|太爽了|笑死|开怀|大笑)", "grin", "excited", 0.84),
    (r"(笨蛋|自作多情|赖皮|摸鱼|嘴硬|少在那边|抓到你|这招.*没用|才不信|切[，,！!]|小样|逗你)", "tease", "playful_tease", 0.80),
    (r"(那当然|我就知道|算你有眼光|哼哼|得意|轻轻松松|小意思)", "tease", "playful_tease", 0.78),
    (r"(气鼓鼓|鼓腮|撅嘴|不理你|哼[！!，,]|过分)", "pout", "playful_tease", 0.78),
    (r"(风纪|违纪|不许|气死|皱眉|站住)", "angry", "playful_tease", 0.80),
    (r"(悄悄|秘密|给你个|眨眼|wink|嘿嘿|嘻嘻)", "wink", "happy", 0.76),
    (r"(辛苦啦|辛苦了|早点休息|陪着你|陪你|抱抱|晚安|好好吃饭|暖暖|照顾|乖|摸摸|别熬夜|放心)", "warm", "affectionate", 0.78),
    (r"(慢慢来|没关系|舒服|安稳|放松|挺好|自在|温柔|浅笑|还好)", "softsmile", "calm", 0.70),
    (r"(开心|太好了|太棒了|真棒|谢谢|真好|恭喜|喜欢|不错|好玩|搞定|哈哈)", "smile", "happy", 0.74),
    (r"(让我想想|仔细想想|这么说|话说|不过|可是|但是|其实|好像|大概|应该|如果|难道说|嗯…|嗯\.\.\.)", "think", "curious", 0.66),
    (r"(认真|必须|一定|记住|注意|说正经|老实说|首先|关键)", "serious", "neutral", 0.70),
    (r"(唉|算了|没办法|拿你没|可惜|叹气|无奈|好吧…|好吧\.\.\.)", "sigh", "tired_sad", 0.76),
    (r"(呜呜|委屈|难过|哭了|好痛|倒霉)", "cry", "tired_sad", 0.82),
    (r"(好困|想睡|好累|累了|撑不住|蔫掉|无语|不想动|困了)", "half", "tired_sad", 0.76),
    (r"(不好意思|害羞|小声|受用|夸灰泽满|突然这样)", "shy", "shy", 0.78),
    (r"([？?]|(吗|么|呢|诶|呀)[？?]?$|(怎么|为什么|真的吗|真的假的|后来呢|奇怪|咦|诶))", "curious", "curious", 0.68),
    (r"(嗯嗯|我在听|继续说|然后呢|对了|说到这个|原来如此)", "listen", "calm", 0.62),
    (r"(眼巴巴|可怜巴巴|巴巴地望着)", "pleading", "affectionate", 0.71),
]

EXPR_VARIETY_PARTNERS: dict[str, list[str]] = {
    "neutral": ["listen", "softsmile", "think"],
    "listen": ["softsmile", "curious", "think"],
    "pleading": ["listen", "shy", "softsmile"],
    "softsmile": ["warm", "listen", "smile"],
    "warm": ["softsmile", "smile", "wink"],
    "smile": ["softsmile", "wink", "grin"],
    "grin": ["smile", "awestruck", "winkr"],
    "awestruck": ["grin", "smile", "wink"],
    "jelly": ["awestruck", "grin", "smile"],
    "curious": ["think", "listen", "softsmile"],
    "surprise": ["curious", "awestruck", "fluster"],
    "think": ["listen", "curious", "serious"],
    "serious": ["think", "listen", "softsmile"],
    "tease": ["wink", "pout", "smile"],
    "smug": ["winkr", "smile", "tease"],
    "pout": ["tease", "fluster", "sigh"],
    "angry": ["pout", "serious", "sigh"],
    "shy": ["fluster", "softsmile", "warm"],
    "fluster": ["shy", "pout", "softsmile"],
    "sigh": ["half", "softsmile", "listen"],
    "half": ["sigh", "listen", "softsmile"],
    "cry": ["sigh", "shy", "softsmile"],
    "dark": ["half", "sigh", "serious"],
    "wink": ["smile", "tease", "softsmile"],
    "winkr": ["smile", "softsmile", "tease"],
}

_TAG_STRIP_RE = re.compile(r"\[[a-zA-Z_-]+\]")
_AUDIBLE_RE = re.compile(r"[\u4e00-\u9fffA-Za-z0-9]")
_STRONG_SPLIT_RE = re.compile(r"(?<=[。！？!?；;\n])|(?<=……)|(?<=\.\.\.)|(?<=…)")
_WEAK_SPLIT_RE = re.compile(r"(?<=[，,、：:])")
_TURN_SPLIT_RE = re.compile(r"(?=(?:但是|不过|可是|其实|结果|然后|还是|那就|所以|只是))")
_EXPRESSIVE_SHORT_RE = re.compile(r"(哇|哼|什么|唉|哈哈|嘿嘿|嘻嘻|诶|咦|呜|啊|切|哦|呀|嗯)[！!？?…~]*$")


def _audible_len(s: str) -> int:
    return len(_AUDIBLE_RE.findall(s))


def _normalize_strong_splits(text: str) -> list[str]:
    """Split on strong sentence terminators while keeping ellipsis intact."""
    parts = [p.strip() for p in _STRONG_SPLIT_RE.split(text) if p and p.strip()]
    merged: list[str] = []
    for p in parts:
        # Merge standalone punctuation (e.g., extra '…' or '！') into previous segment
        if merged and _audible_len(p) == 0:
            merged[-1] += p
        else:
            merged.append(p)
    return merged


def _split_speech_clauses(text: str) -> list[str]:
    clean = _TAG_STRIP_RE.sub("", str(text or "")).strip()
    if not clean:
        return []
    total_aud = _audible_len(clean)
    if total_aud == 0:
        return [clean]

    # Step 1: strong terminators
    segs = _normalize_strong_splits(clean)

    # Step 2: subdivide long segments on secondary pauses
    refined: list[str] = []
    for seg in segs:
        if _audible_len(seg) >= 10:
            sub = [s.strip() for s in _WEAK_SPLIT_RE.split(seg) if s and s.strip()]
            buf = ""
            for s in sub:
                if not buf:
                    buf = s
                elif _audible_len(buf) < 3:
                    buf += s
                elif _audible_len(s) < 3 and buf:
                    buf += s
                else:
                    refined.append(buf)
                    buf = s
            if buf:
                if refined and _audible_len(buf) < 3 and not _EXPRESSIVE_SHORT_RE.search(buf):
                    refined[-1] += buf
                else:
                    refined.append(buf)
        else:
            refined.append(seg)

    # Step 3: merge tiny fragments except punchy opening interjections
    clauses: list[str] = []
    for i, seg in enumerate(refined):
        aud = _audible_len(seg)
        is_opening_interj = (i == 0 and total_aud >= 8 and aud >= 1 and _EXPRESSIVE_SHORT_RE.search(seg) is not None)
        if clauses and aud < 3 and not is_opening_interj:
            clauses[-1] += seg
        elif (not clauses) and aud < 3 and not is_opening_interj and len(refined) > 1:
            refined[1] = seg + refined[1]
        else:
            clauses.append(seg)

    # Handle case where leading short non-interjection was pushed into next item
    if not clauses and refined:
        clauses = ["".join(refined)]

    # Step 4: if still 1 long clause with a mid-clause turn word, split into 2
    if len(clauses) == 1 and _audible_len(clauses[0]) >= 10:
        parts = [p.strip() for p in _TURN_SPLIT_RE.split(clauses[0]) if p and p.strip()]
        if len(parts) >= 2:
            left = parts[0]
            right = "".join(parts[1:])
            if _audible_len(left) >= 3 and _audible_len(right) >= 3:
                clauses = [left, right]

    # Step 5: cap at 5 beats by merging shortest adjacent pair
    while len(clauses) > 5:
        best_i = 0
        best_len = 10**9
        for i in range(len(clauses) - 1):
            pair_len = _audible_len(clauses[i]) + _audible_len(clauses[i + 1])
            if pair_len < best_len:
                best_len = pair_len
                best_i = i
        clauses[best_i] = clauses[best_i] + clauses[best_i + 1]
        del clauses[best_i + 1]

    return clauses


def _pause_bonus(clause: str) -> float:
    s = clause.rstrip()
    if not s:
        return 0.0
    if s.endswith(("……", "...", "…")):
        return 3.2
    if s[-1] in "。！？!?；;":
        return 2.4
    if s[-1] in "，,、：:":
        return 1.2
    return 0.0


def _blend_ms_for(expr: str) -> int:
    if expr in ("surprise", "fluster", "awestruck"):
        return 185
    if expr in ("shy", "cry", "warm", "sigh", "pleading"):
        return 320
    return 245

RULE_PATTERNS: list[tuple[str, str, float]] = [
    (r"(吓我一跳|吓一跳|大吃一惊|震惊|什么[！!？?]+|不会吧[！!]|居然)", "surprised", 0.85),
    (r"(哇塞|好耶|太棒了|太厉害|超喜欢|冲冲冲|啊啊啊|大笑|grin)", "excited", 0.85),
    (r"(呜呜|委屈|难过|哭了|好痛|好困|好累|累了|想睡|叹气|唉|撑不住|蔫掉)", "tired_sad", 0.78),
    (r"(哼[！!，,]|才不是|自作多情|笨蛋|讨厌|气鼓鼓|不许|过分|嘴硬|少在那边|赖皮|切[，,])", "playful_tease", 0.80),
    (r"(脸红|害羞|不好意思|心虚|捂脸|别一直盯|小声)", "shy", 0.78),
    (r"(晚安|辛苦啦|辛苦了|早点休息|陪着你|抱抱|慢慢来|没关系|温暖|温柔|浅笑)", "affectionate", 0.75),
    (r"(哈哈|嘿嘿|嘻嘻|开心|太好了|真棒|谢谢你|真好|好玩|舒服)", "happy", 0.72),
    (r"([？?]|(吗|么|呢|诶)$|(怎么|为什么|真的吗|真的假的|难道|奇怪))", "curious", 0.65),
]


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _norm_vec(vec: list[float]) -> list[float] | None:
    if not vec:
        return None
    s = sum(x * x for x in vec)
    if s <= 1e-12:
        return None
    inv = 1.0 / math.sqrt(s)
    return [x * inv for x in vec]


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


class EmotionEngine:
    """Continuous VAD emotion classifier with local BGE anchor cache & per-user inertia."""

    def __init__(self, embed_base_url: str = "", embed_model: str = "BAAI/bge-small-zh-v1.5"):
        self._embed_base = embed_base_url.strip().rstrip("/")
        self._embed_model = embed_model.strip() or "BAAI/bge-small-zh-v1.5"
        self._lock = threading.Lock()
        self._anchors: list[tuple[str, list[float]]] = []
        self._anchor_ready = False
        self._last_anchor_try = 0.0
        self._user_state: dict[str, tuple[float, float, float, float, float]] = {}  # (v, a, d, i, ts)

    def _fetch_embeddings(self, texts: list[str], timeout: float = 1.5) -> list[list[float]] | None:
        base = self._embed_base or (os.environ.get("HZM_EMBED_BASE_URL") or "").strip().rstrip("/")
        if not base:
            return None
        model = (os.environ.get("HZM_EMBED_MODEL") or "").strip() or self._embed_model
        url = base + "/embeddings"
        body = json.dumps({"model": model, "input": texts}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json", "Authorization": "Bearer local-embed"}, method="POST"
        )
        try:
            with LOCAL_OPENER.open(req, timeout=timeout) as r:
                if r.status != 200:
                    return None
                data = json.loads(r.read().decode("utf-8"))
            items = sorted(data.get("data") or [], key=lambda x: x.get("index", 0))
            out = []
            for it in items:
                nv = _norm_vec(it.get("embedding") or [])
                if nv is None:
                    return None
                out.append(nv)
            return out if len(out) == len(texts) else None
        except Exception:
            return None

    def _ensure_anchors(self) -> bool:
        if self._anchor_ready:
            return True
        now = time.monotonic()
        if now - self._last_anchor_try < 15.0:
            return False
        self._last_anchor_try = now
        labels, texts = [], []
        for label, sents in ANCHOR_CORPUS.items():
            for s in sents:
                labels.append(label)
                texts.append(s)
        vecs = self._fetch_embeddings(texts, timeout=3.0)
        if not vecs:
            return False
        self._anchors = list(zip(labels, vecs))
        self._anchor_ready = True
        return True

    def _classify_bge(self, text: str) -> tuple[str, float, float, float, float, str] | None:
        if not self._ensure_anchors():
            return None
        qvecs = self._fetch_embeddings([text], timeout=1.2)
        if not qvecs:
            return None
        q = qvecs[0]
        scored = sorted(((lbl, _dot(q, vec)) for lbl, vec in self._anchors), key=lambda x: x[1], reverse=True)[:5]
        if not scored or scored[0][1] < 0.45:
            return None
        max_s = scored[0][1]
        weights = [(lbl, math.exp((sim - max_s) * 14.0), sim) for lbl, sim in scored]
        w_sum = sum(w for _, w, _ in weights) or 1.0
        label_scores: dict[str, float] = {}
        v = a = d = 0.0
        for lbl, w, _ in weights:
            nw = w / w_sum
            c = CANONICAL_EMOTIONS[lbl]
            v += c["v"] * nw
            a += c["a"] * nw
            d += c["d"] * nw
            label_scores[lbl] = label_scores.get(lbl, 0.0) + nw
        top_label = max(label_scores, key=label_scores.get)
        intensity = _clamp((max_s - 0.35) / 0.50, 0.28, 0.96)
        return top_label, v, a, d, intensity, "bge_vad"

    def _classify_rule(self, text: str) -> tuple[str, float, float, float, float, str]:
        for pat, lbl, inten in RULE_PATTERNS:
            if re.search(pat, text, re.IGNORECASE):
                c = CANONICAL_EMOTIONS[lbl]
                return lbl, c["v"], c["a"], c["d"], inten, "rule_vad"
        c = CANONICAL_EMOTIONS["neutral"]
        return "neutral", c["v"], c["a"], c["d"], 0.35, "rule_vad"

    @staticmethod
    def _cue_label(sticker: str, mood: str, expr_hint: str) -> str | None:
        for probe in (sticker.casefold(), mood.casefold()):
            if not probe:
                continue
            for kws, lbl in CUE_TO_CANONICAL:
                if any(k.casefold() in probe for k in kws):
                    return lbl
        if expr_hint and expr_hint in EXPR_TO_CANONICAL and expr_hint != "neutral":
            return EXPR_TO_CANONICAL[expr_hint]
        return None

    def classify(
        self,
        text: str,
        *,
        sticker: str = "",
        mood: str = "",
        expr_hint: str = "",
        user_id: str = "default",
    ) -> dict[str, Any]:
        clean = str(text or "").strip()
        with self._lock:
            bge_res = self._classify_bge(clean) if clean else None
            if bge_res is not None:
                lbl, v, a, d, intensity, src = bge_res
            else:
                lbl, v, a, d, intensity, src = self._classify_rule(clean)

            # Fuse explicit Hzm sticker / mood cues with high weight
            cue_lbl = self._cue_label(sticker, mood, expr_hint)
            if cue_lbl is not None:
                c = CANONICAL_EMOTIONS[cue_lbl]
                if lbl == "neutral" or src == "rule_vad":
                    lbl = cue_lbl
                    v, a, d = c["v"], c["a"], c["d"]
                    intensity = max(intensity, 0.72)
                    src = f"{src}+cue"
                else:
                    # Blend semantic BGE VAD with sticker cue
                    v = 0.45 * v + 0.55 * c["v"]
                    a = 0.45 * a + 0.55 * c["a"]
                    d = 0.45 * d + 0.55 * c["d"]
                    intensity = max(intensity, 0.68)
                    lbl = cue_lbl
                    src = "bge_vad+cue"

            # Apply per-user continuous VAD inertia (half-life ~90 s)
            now = time.monotonic()
            prev = self._user_state.get(user_id)
            if prev is not None:
                pv, pa, pd, pi, pts = prev
                decay = math.exp(-max(0.0, now - pts) * math.log(2.0) / 90.0)
                pv = BASELINE_VAD[0] + (pv - BASELINE_VAD[0]) * decay
                pa = BASELINE_VAD[1] + (pa - BASELINE_VAD[1]) * decay
                pd = BASELINE_VAD[2] + (pd - BASELINE_VAD[2]) * decay
                v = 0.70 * v + 0.30 * pv
                a = 0.70 * a + 0.30 * pa
                d = 0.70 * d + 0.30 * pd
                intensity = _clamp(0.75 * intensity + 0.25 * pi * decay, 0.25, 1.0)

            v = _clamp(v, -1.0, 1.0)
            a = _clamp(a, 0.0, 1.0)
            d = _clamp(d, -1.0, 1.0)
            self._user_state[user_id] = (v, a, d, intensity, now)

            meta = CANONICAL_EMOTIONS.get(lbl, CANONICAL_EMOTIONS["neutral"])
            expr = expr_hint if (expr_hint and expr_hint != "neutral") else meta["expr"]
            return {
                "label": lbl,
                "expr": expr,
                "voice_emotion": meta["voice"],
                "valence": round(v, 3),
                "arousal": round(a, 3),
                "dominance": round(d, 3),
                "intensity": round(intensity, 3),
                "source": src,
            }

    def _score_vector(self, q: list[float]) -> tuple[str, float, float, float, float] | None:
        scored = sorted(((lbl, _dot(q, vec)) for lbl, vec in self._anchors), key=lambda x: x[1], reverse=True)[:5]
        if not scored or scored[0][1] < 0.45:
            return None
        max_s = scored[0][1]
        weights = [(lbl, math.exp((sim - max_s) * 14.0)) for lbl, sim in scored]
        w_sum = sum(w for _, w in weights) or 1.0
        label_scores: dict[str, float] = {}
        v = a = d = 0.0
        for lbl, w in weights:
            nw = w / w_sum
            c = CANONICAL_EMOTIONS[lbl]
            v += c["v"] * nw
            a += c["a"] * nw
            d += c["d"] * nw
            label_scores[lbl] = label_scores.get(lbl, 0.0) + nw
        top_label = max(label_scores, key=label_scores.get)
        intensity = _clamp((max_s - 0.35) / 0.50, 0.28, 0.96)
        return top_label, v, a, d, intensity

    def _pick_variety_partner(self, expr: str, clause: str, is_last: bool, valence: float) -> str:
        partners = EXPR_VARIETY_PARTNERS.get(expr) or ["softsmile", "listen"]
        if re.search(r"([？?]|(吗|么|呢)[？?]?$)", clause):
            for cand in ("curious", "think", "listen"):
                if cand != expr and cand in EXPR_TO_CANONICAL:
                    return cand
        if is_last and valence > 0.20:
            for cand in ("warm", "softsmile", "wink", "smile"):
                if cand != expr and cand in partners:
                    return cand
        for cand in partners:
            if cand != expr:
                return cand
        return partners[0]

    def build_timeline(
        self,
        text: str,
        *,
        base_vad: dict[str, Any] | None = None,
        actions: dict | None = None,
        mood: str = "",
    ) -> list[dict[str, Any]]:
        """Split a reply into 1-5 prosodic beats with SoulLink-style VAD & expression transitions."""
        clauses = _split_speech_clauses(text)
        b_v = float(base_vad.get("valence", BASELINE_VAD[0])) if isinstance(base_vad, dict) else BASELINE_VAD[0]
        b_a = float(base_vad.get("arousal", BASELINE_VAD[1])) if isinstance(base_vad, dict) else BASELINE_VAD[1]
        b_d = float(base_vad.get("dominance", BASELINE_VAD[2])) if isinstance(base_vad, dict) else BASELINE_VAD[2]
        b_i = float(base_vad.get("intensity", DEFAULT_INTENSITY)) if isinstance(base_vad, dict) else DEFAULT_INTENSITY
        b_expr = str(base_vad.get("expr") or "neutral") if isinstance(base_vad, dict) else "neutral"
        b_lbl = str(base_vad.get("label") or "neutral") if isinstance(base_vad, dict) else "neutral"
        if b_expr not in EXPR_TO_CANONICAL:
            b_expr = "neutral"

        if not clauses:
            return [{
                "index": 0,
                "text": "",
                "expr": b_expr,
                "label": b_lbl,
                "start_ratio": 0.0,
                "end_ratio": 1.0,
                "valence": round(_clamp(b_v, -1.0, 1.0), 3),
                "arousal": round(_clamp(b_a, 0.0, 1.0), 3),
                "dominance": round(_clamp(b_d, -1.0, 1.0), 3),
                "intensity": round(_clamp(b_i, 0.25, 1.0), 3),
                "blend_ms": _blend_ms_for(b_expr),
            }]

        # Single batched BGE embedding call for all clauses
        clause_vecs: list[list[float]] | None = None
        with self._lock:
            if self._ensure_anchors():
                clause_vecs = self._fetch_embeddings(clauses, timeout=1.5)

        beats: list[dict[str, Any]] = []
        for idx, clause in enumerate(clauses):
            bge_res = self._score_vector(clause_vecs[idx]) if (clause_vecs and idx < len(clause_vecs)) else None
            rule_match: tuple[str, str, float] | None = None
            for pat, r_expr, r_lbl, r_inten in CLAUSE_EXPR_RULES:
                if re.search(pat, clause, re.IGNORECASE):
                    rule_match = (r_expr, r_lbl, r_inten)
                    break

            if rule_match is not None and bge_res is not None:
                r_expr, r_lbl, r_inten = rule_match
                rc = CANONICAL_EMOTIONS[r_lbl]
                _, bv, ba, bd, bi = bge_res
                lbl = r_lbl
                expr = r_expr
                v = 0.55 * rc["v"] + 0.45 * bv
                a = 0.55 * rc["a"] + 0.45 * ba
                d = 0.55 * rc["d"] + 0.45 * bd
                inten = max(r_inten, 0.55 * r_inten + 0.45 * bi)
            elif rule_match is not None:
                r_expr, r_lbl, r_inten = rule_match
                rc = CANONICAL_EMOTIONS[r_lbl]
                lbl, expr = r_lbl, r_expr
                v, a, d, inten = rc["v"], rc["a"], rc["d"], r_inten
            elif bge_res is not None:
                lbl, v, a, d, inten = bge_res
                expr = CANONICAL_EMOTIONS[lbl]["expr"]
            else:
                lbl, expr = b_lbl, b_expr
                v, a, d, inten = b_v, b_a, b_d, b_i

            # Opening beat honors utterance-level cue/mood when rule didn't fire and valence sign agrees
            if idx == 0 and rule_match is None and b_expr != "neutral":
                if (v >= -0.05 and b_v >= -0.05) or (v < -0.05 and b_v < -0.05):
                    expr = b_expr
                    lbl = EXPR_TO_CANONICAL.get(expr, b_lbl)

            # Soft cohesion blend with utterance-level base VAD
            v = _clamp(0.72 * v + 0.28 * b_v, -1.0, 1.0)
            a = _clamp(0.72 * a + 0.28 * b_a, 0.0, 1.0)
            d = _clamp(0.72 * d + 0.28 * b_d, -1.0, 1.0)
            inten = _clamp(0.78 * inten + 0.22 * b_i, 0.25, 1.0)

            beats.append({
                "index": idx,
                "text": clause,
                "expr": expr,
                "label": lbl,
                "valence": round(v, 3),
                "arousal": round(a, 3),
                "dominance": round(d, 3),
                "intensity": round(inten, 3),
            })

        # Anti-monotony pass so adjacent beats show natural facial progression
        if len(beats) >= 2:
            for i in range(1, len(beats)):
                if beats[i]["expr"] == beats[i - 1]["expr"]:
                    alt = self._pick_variety_partner(
                        beats[i]["expr"],
                        beats[i]["text"],
                        is_last=(i == len(beats) - 1),
                        valence=beats[i]["valence"],
                    )
                    beats[i]["expr"] = alt
                    beats[i]["label"] = EXPR_TO_CANONICAL.get(alt, beats[i]["label"])

        # Compute cumulative timing ratios
        weights = []
        for i, b in enumerate(beats):
            pb = 0.0 if i == len(beats) - 1 else _pause_bonus(b["text"])
            weights.append(max(2.5, _audible_len(b["text"]) + pb))
        total_w = sum(weights) or 1.0
        acc = 0.0
        for i, b in enumerate(beats):
            start_r = 0.0 if i == 0 else round(acc / total_w, 3)
            acc += weights[i]
            end_r = 1.0 if i == len(beats) - 1 else round(acc / total_w, 3)
            b["start_ratio"] = start_r
            b["end_ratio"] = max(start_r + 0.05 if i < len(beats) - 1 else end_r, end_r)
            if i == len(beats) - 1:
                b["end_ratio"] = 1.0
            b["blend_ms"] = _blend_ms_for(b["expr"])

        return beats


# ---------------------------------------------------------------------------
# Mood ("心情") state & probabilistic expression request engine
# ---------------------------------------------------------------------------
EXPR_LABELS: dict[str, str] = {
    "neutral": "常规风纪", "softsmile": "温柔浅笑", "smile": "笑眼弯月", "grin": "开心露齿",
    "wink": "左眼 Wink", "winkr": "右眼 Wink", "curious": "歪头疑惑", "surprise": "惊讶",
    "angry": "生气瞪视", "pout": "气鼓鼓", "cry": "委屈含泪", "dark": "无语黑脸",
    "shy": "害羞脸红", "jelly": "发现绿冻", "half": "半眯懒眼", "smug": "得意侧目",
    "think": "托腮思索", "tease": "俏皮调侃", "warm": "暖心宠溺", "awestruck": "闪亮期待",
    "fluster": "慌张脸红", "sigh": "轻叹无奈", "serious": "认真专注", "listen": "歪头倾听",
    "pleading": "眼巴巴",
}

SHY_OR_PLAYFUL_EXPRS = {"shy", "fluster", "cry", "wink", "winkr"}

EXPR_REQUEST_VERBS = re.compile(
    r"(做个|做一下|做一个|摆个|摆一个|换个|换一个|露出|露个|给.*看|给.*来个|给.*做个|"
    r"来个|来一个|表现一下|演示一下|表情.*一下|能不能|可以.*吗|装个|假装|学一下|变成)"
)

EXPR_REQUEST_ALIASES: list[tuple[tuple[str, ...], str]] = [
    (("右眼wink", "眨右眼", "右眼眨", "winkr"), "winkr"),
    (("左眼wink", "眨左眼", "眨眼", "眨个眼", "wink", "抛媚眼"), "wink"),
    (("开心露齿", "露齿笑", "露齿", "大笑", "笑开", "grin"), "grin"),
    (("温柔浅笑", "浅笑", "微笑", "温柔地笑", "温柔笑", "softsmile"), "softsmile"),
    (("笑眼弯月", "笑眼", "笑一个", "笑一下", "笑一笑", "开心点", "smile"), "smile"),
    (("歪头倾听", "倾听", "listen"), "listen"),
    (("眼巴巴", "可怜巴巴", "眼巴巴地看着我", "pleading"), "pleading"),
    (("歪头疑惑", "疑惑", "好奇", "歪头", "问号", "curious"), "curious"),
    (("闪亮期待", "闪亮", "亮晶晶", "星星眼", "期待", "awestruck"), "awestruck"),
    (("发现绿冻", "jelly"), "jelly"),
    (("气鼓鼓", "鼓腮", "鼓起腮", "嘟嘴", "撅嘴", "pout"), "pout"),
    (("生气瞪视", "生气", "瞪我", "瞪眼", "凶一点", "发火", "angry"), "angry"),
    (("无语黑脸", "黑脸", "无语", "黑化", "dark"), "dark"),
    (("委屈含泪", "委屈", "含泪", "哭一个", "哭一下", "哭哭", "泪眼", "cry"), "cry"),
    (("慌张脸红", "慌张", "fluster"), "fluster"),
    (("害羞脸红", "害羞", "脸红", "羞一个", "shy"), "shy"),
    (("半眯懒眼", "半眯", "懒眼", "犯困", "困了", "half"), "half"),
    (("得意侧目", "侧目", "得意", "smug"), "smug"),
    (("托腮思索", "托腮", "思索", "思考", "想想", "think"), "think"),
    (("俏皮调侃", "调侃", "坏笑", "俏皮", "tease"), "tease"),
    (("暖心宠溺", "暖心", "宠溺", "warm"), "warm"),
    (("轻叹无奈", "轻叹", "叹气", "叹口气", "无奈", "sigh"), "sigh"),
    (("认真专注", "认真", "专注", "正经", "serious"), "serious"),
    (("惊讶", "震惊", "吓一跳", "surprise"), "surprise"),
    (("常规风纪", "恢复正常", "回正", "中性", "neutral"), "neutral"),
]

_APOLOGY_PATTERN = r"(对不起|抱歉|别生气|不要生气|原谅|哄哄|哄你|乖啦|乖哦|是我不好|我错了)"
_MOOD_POSITIVE_RULES: list[tuple[str, float]] = [
    (_APOLOGY_PATTERN, 10.0),
    (r"(最喜欢|好喜欢|爱你|超可爱|太可爱|好漂亮|真好看|好听|天才|真棒|好棒|厉害|夸夸)", 7.5),
    (r"(抱抱|摸摸|贴贴|蹭蹭|陪你|辛苦啦|辛苦了|晚安|早安|谢谢|感谢|开心)", 5.5),
    (r"(你好|嗨|嘿嘿|嘻嘻|哈哈|不错|挺好)", 2.0),
]

_MOOD_NEGATIVE_RULES: list[tuple[str, float]] = [
    (r"(差评|别吵|别烦|凶你|不理你|生气了)", -7.0),
    (r"(慢死|无聊|切[，,！!]|哼[！!]|才不要)", -3.0),
]

# An isolated adjective is ambiguous in free-form chat. Only direct addresses,
# standalone insults and dismissive commands can build a streak. In particular
# "菜" and "滚" must not match 买菜 / 滚动 as isolated substrings.
_HAZEL_NAME = r"(?:灰泽满|小满|满满|满酱|满桑|hazel)"
_INSULT = re.compile(
    rf"(?:{_HAZEL_NAME}[啊呀]?)?(?:我(?:觉得|看))?(?:你|妳|{_HAZEL_NAME})?"
    r"(?:这(?:个?人|家伙))?"
    r"(?:的?(?:声音|样子|态度|说话|唱歌|长得|唱得|说得|做得|画得|看起来))?"
    r"(?:怎么|为什么|咋|也|还|简直|实在|又)?(?:真的是|真是|就是|是不是|是|这个|这|真的|真|也)?"
    r"(?:太|很|好|这么|那么|最|特别|非常|超级|真|真是)?(?:个|一个|一只|一坨)?大?"
    r"(?P<word>笨蛋|蠢货|蠢材|笨比|傻瓜|傻子|傻逼|傻比|sb|白痴|智障|坏蛋|坏女人|笨|傻|蠢|猪头|蠢猪|猪|"
    r"垃圾(?:东西)?|废物|废柴|没有?用(?:的(?:东西|家伙|废物))?|没脑子|脑子有病|有病|恶心|丑八怪|丑|难听|难看|讨厌|惹人烦|"
    r"烦人|烦|菜狗|菜鸡|菜|差劲|差|烂|无能|无聊|没意思|一无是处|让人失望|让人不舒服|"
    r"(?:啥|什么)(?:都不会|也不是)|一点用(?:都|也)没有|就这点本事|烦不烦|笨又蠢|讨人厌)"
    rf"(?:死|透|爆|极)?[了啦啊呀呢吧哇哦哈的诶哎嘛哼吗]*(?:你|{_HAZEL_NAME})?",
    re.IGNORECASE,
)
_DISMISSAL = re.compile(
    rf"(?:{_HAZEL_NAME})?(?:(?:我)?(?:真的?|真是)?(?:最|很|好|太|特别|非常|超级|越来越|有点|一点也)?"
    rf"(?:讨厌|恨|烦|受够|不喜欢|不想理|不想再理)(?:死|透)?了?(?:你|{_HAZEL_NAME})|"
    r"(?:你)?(?:赶紧|快|快点|能不能)?(?:给我)?(?:闭嘴|滚开|滚蛋|滚远点|滚出去|滚|离我远一?点|去死|别来?烦我|别吵|别这么烦|烦死我)"
    r"|越看你越(?:觉得)?烦)(?:死|透)?[了啦啊呀呢吧哇哦哈的嘛]*", re.IGNORECASE,
)
_QUOTED_SPEECH = re.compile(r"""“[^“”]*”|「[^「」]*」|『[^『』]*』|"[^"]*"|‘[^‘’]*’|'[^']*'""")
_REPORTED = re.compile(r"谁说|跟我读|复述|造句|例如|比如|你说自己|被骂|如果我说|开玩笑|才怪|(?:跟我|对我|告诉我)说|"
                       r"(?:他|她|人家|别人|同事|朋友|有人)(?:刚才|刚刚|昨天|刚|曾经)?(?:跟我|对我)?(?:说|骂|讨厌)")
_AFFECTION = re.compile(r"(?:小|可爱的?)(?:笨蛋|傻瓜|坏蛋|笨笨)|(?:笨蛋|傻瓜|坏蛋).{0,6}(?:可爱|喜欢|爱你)|"
                        r"(?<!不)(?:喜欢|爱).{0,6}(?:笨蛋|傻瓜|坏蛋)|(?<!不)可爱")
_OTHER_TOPIC = re.compile(r"(?:这|那|这个|那个|这部|那部|这首|那首|你的?|你推荐的)(?:件衣服|电影|歌|游戏|工作|视频|朋友)|"
                          r"你(?:觉不觉得|觉得|知道我|会做菜|说的那)|陪我聊|我(?:感觉|觉得)?自己")
# Asking how Hazel feels or whether she dislikes the speaker reverses the target.
_FEELING_QUESTION = re.compile(
    r"(?:讨厌|不喜欢|嫌弃|生气)我|(?<!别)(?<!别来)烦我(?:吗|么|了么)|你(?:是不是|现在|看上去|看起来|好像).{0,4}(?:不高兴|难过|心情|烦)"
    r"|我知道你|你怎么了|你(?:今天|现在)?(?:很|好)?烦吗|你没(?:有)?让我失望"
)
_VOCATIVE = re.compile(rf"^{_HAZEL_NAME}[啊呀啦嘛~～\s]*[，,。！!、\s]+", re.IGNORECASE)
_ADDRESSEE = re.compile(rf"你|妳|{_HAZEL_NAME}", re.IGNORECASE)
_EDGE_SYMBOLS = re.compile(r"^\W+|\W+$")


SCOLD_REQUEST_RE = re.compile(
    r"骂我|骂一下|骂一句|凶我|凶一下|来点凶的|炸毛|开麦骂|骂醒我|怼我|嫌弃我|骂得凶|给我骂|来句活了"
)
_SCOLD_COMMAND = re.compile(
    rf"(?:{_HAZEL_NAME})?(?:请|麻烦|求求|快|再|我想让|我想看|我想听|让|希望|想看)?(?:你|小满)?"
    r"(?:能不能|能|可以|可不可以|给我|帮我|对我|来个|来一个|表演一下|试试|再|快|狠狠地?|开启|打开|切换到|进入){0,3}"
    rf"(?:{SCOLD_REQUEST_RE.pattern})"
    r"(?:一下|一句|几句|一顿|一个|一点|模式|给我看|试试|看看|行不行|好不好|可以吗){0,2}"
    r"[呀吧吗嘛呗啊啦哦]*", re.IGNORECASE,
)


def detect_scold_request(text: str) -> bool:
    """Only an explicit request, not a quote or a complaint, forces a full reply."""
    message = _QUOTED_SPEECH.sub("引用", str(text or ""))
    if not SCOLD_REQUEST_RE.search(message) or _REPORTED.search(message):
        return False
    return bool(_SCOLD_COMMAND.fullmatch(re.sub(r"[\s,，。!！?？~～.]+", "", message)))


def _protect_context(text: str) -> bool:
    """Exclude reported, affectionate and negated speech before any escalation."""
    return bool(
        _FEELING_QUESTION.search(text) or SCOLD_REQUEST_RE.search(text)
        or _REPORTED.search(text) or _AFFECTION.search(text)
        or re.search(_APOLOGY_PATTERN, text) or re.search(
            r"(?<!是)(?<!啥也)(?<!什么也)不是|不(?:会觉得|敢骂|觉得|认为|讨厌|嫌弃|笨|丑|傻|蠢|差|难听|难看)|"
            r"(?<!烦)不烦|没(?:有)?(?:说|觉得|讨厌)|自己|是不是生气", text
        )
    )


def _direct_insult_cost(text: str) -> float:
    """Return one first-offence cost per message, independent of repetitions."""
    other_topic = _OTHER_TOPIC.search(text)
    for part in re.split(r"[，,。.!！?？;；\n~～…]+", _QUOTED_SPEECH.sub("引用", text)):
        clause = _EDGE_SYMBOLS.sub("", re.sub(r"\s+", "", part))
        if (other_topic or clause.startswith(("这", "那"))) and not _ADDRESSEE.search(clause):
            continue
        # An emphatic repetition in one send still counts as a single turn.
        repeated = re.fullmatch(r"(笨蛋|坏蛋|傻瓜|废物|垃圾|讨厌你|滚)\1+", clause)
        if repeated:
            clause = repeated[1]
        if _DISMISSAL.fullmatch(clause):
            return 11.0
        insult = _INSULT.fullmatch(clause)
        if not insult:
            continue
        word = insult["word"]
        if word in ("烦", "差", "菜", "无聊", "傻", "烂", "猪") and not _ADDRESSEE.search(clause):
            continue
        if word in ("笨蛋", "坏蛋", "傻瓜", "笨", "傻", "菜", "坏女人"):
            return 3.0
        if word in ("难看", "难听", "烦", "烦人", "讨厌", "无聊", "差", "差劲"):
            return 7.0
        return 11.0
    return 0.0


MOOD_SEMANTIC_ANCHORS: dict[str, tuple[float, str, list[str]]] = {
    "praise_warm": (
        8.5,
        "语义感受到善意与夸奖",
        [
            "听你说话整个人都放松下来了，今天多亏有你。",
            "跟你聊天真的让人觉得很安心很舒服。",
            "你总是这么靠谱，有你在感觉真不错。",
            "今天被你治愈到了，真的好喜欢你的声音。",
            "你认真做事的样子特别有魅力，太让人佩服了。",
            "觉得能遇见你真是件很幸运的事。",
        ],
    ),
    "coax_apology": (
        9.5,
        "语义感受到在认真哄她",
        [
            "刚刚是我说错话了，别跟我计较啦。",
            "别生闷气了嘛，我给你认错还不行吗。",
            "刚才态度不好是我的问题，请你消消气。",
            "好啦好啦不逗你了，下次一定顺着你。",
            "请你吃好吃的补偿你，原谅我这一次吧。",
        ],
    ),
    "neutral_chat": (
        1.0,
        "日常闲聊",
        [
            "今天中午外面在下雨，出门得带伞。",
            "刚刚吃完饭，准备继续看看书或者打会游戏。",
            "明天周一了，好像又得早起赶时间。",
            "你平时晚上一般几点睡呀？",
            "这首歌的前奏还挺好听的。",
            "刚打开电脑，准备处理一点事情。",
        ],
    ),
    "sarcasm_tease": (
        -4.0,
        "语义感受到阴阳怪气",
        [
            "哇你可真厉害呢，也就这样吧。",
            "行吧你开心就好，反正你永远有理。",
            "呵呵，确实挺会说的，就是不太中听。",
            "哦，原来你也就这点水平啊，真行。",
            "别装了，大家谁还不了解你呀。",
            "真棒呢，每次都这样敷衍人。",
        ],
    ),
    "hostile_annoy": (
        -9.0,
        "语义感受到冒犯或不满",
        [
            "你说话怎么这么让人不舒服，真令人讨厌。",
            "越看你越觉得烦，能不能少说两句。",
            "真搞不懂你在乱说什么，听着就火大。",
            "太让人失望了，完全不想再理你了。",
            "你态度这么差谁会愿意跟你聊天啊。",
        ],
    ),
}


def _fetch_local_embeddings(
    texts: list[str],
    embed_base: str = "",
    embed_model: str = "BAAI/bge-small-zh-v1.5",
    timeout: float = 1.2,
) -> list[list[float]] | None:
    base = (embed_base or (os.environ.get("HZM_EMBED_BASE_URL") or "").strip() or "http://127.0.0.1:8090/v1").rstrip("/")
    model = (os.environ.get("HZM_EMBED_MODEL") or "").strip() or embed_model
    url = base + "/embeddings"
    body = json.dumps({"model": model, "input": texts}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json", "Authorization": "Bearer local-embed"},
        method="POST",
    )
    try:
        with LOCAL_OPENER.open(req, timeout=timeout) as r:
            if r.status != 200:
                return None
            data = json.loads(r.read().decode("utf-8"))
        items = sorted(data.get("data") or [], key=lambda x: x.get("index", 0))
        out: list[list[float]] = []
        for it in items:
            nv = _norm_vec(it.get("embedding") or [])
            if nv is None:
                return None
            out.append(nv)
        return out if len(out) == len(texts) else None
    except Exception:
        return None


def detect_expr_request(text: str) -> str | None:
    """Detect when a user explicitly asks Hazel to perform a facial expression."""
    s = re.sub(r"\s+", "", str(text or "")).casefold()
    if not s:
        return None
    s = s.strip("。！？!?，,~～.").lstrip("/／")
    if re.search(r"(?:不要|不用|不许|别再|别|不想让你|不需要你)(?:给我|再|做个|做一个|来个|对我|强颜|勉强)*"
                 r"(?:[\u4e00-\u9fff]{0,4})?(?:笑|哭|眨|wink|表情|脸红|生气|嘟嘴|歪头)", s):
        return None
    # Match the full menu label before short aliases such as 歪头 or 脸红.
    for key, label in EXPR_LABELS.items():
        label = label.replace(" ", "").casefold()
        if s in (label, key) or (label in s and EXPR_REQUEST_VERBS.search(s)):
            return key
    if re.fullmatch(r"(?:(?:灰泽满|小满|满满|满酱|满桑)[啊呀，,]*)?(?:请|麻烦)?(?:你)?"
                    r"(?:可以|能不能|能|可不可以|给我|对我|帮我|来个|来一个|做个|做一个|我想看你)*"
                    r"(?:笑|笑笑|笑一笑|笑一下|笑一个)(?:给我看|嘛|吗|吧|呀|呗|啦|好不好|好吗)*", s):
        return "smile"
    # Explicit direct short commands like "笑一个", "脸红一下", "wink!", "嘟嘴"
    for kws, tag in EXPR_REQUEST_ALIASES:
        for kw in kws:
            if kw.casefold() in s.casefold():
                # Guard short single/two-char words (e.g., "认真", "得意", "期待") behind request phrasing
                is_direct = kw in (
                    "笑一个", "笑一下", "哭一个", "哭一下", "羞一个", "嘟嘴", "撅嘴",
                    "眨个眼", "眨眼", "wink", "winkr", "眨左眼", "眨右眼", "右眼wink", "左眼wink",
                    "叹口气", "瞪我", "凶一点", "恢复正常", "脸红一下",
                )
                if (is_direct or EXPR_REQUEST_VERBS.search(s) or re.search(r"(表情|做个|来个|一下|给我|我想看你)", s)
                        or s.rstrip("吧嘛呀呗啦") == kw.casefold()):
                    return tag
    return None


def mood_level_info(score: float) -> tuple[str, str]:
    s = _clamp(float(score), 0.0, 100.0)
    if s >= 76.0:
        return "great", "心情超好"
    if s >= 52.0:
        return "good", "心情不错"
    if s >= 28.0:
        return "normal", "一般般"
    if s >= 14.0:
        return "low", "有点小烦"
    return "bad", "心情不好"


def accept_probability(score: float, expr: str = "smile") -> float:
    """Map mood score [0,100] to acceptance probability [0,1]."""
    if expr == "neutral":
        return 1.0
    s = _clamp(float(score), 0.0, 100.0)
    if s >= 76.0:
        p = 1.0
    elif s >= 52.0:
        p = 0.78 + ((s - 52.0) / 24.0) * 0.22
    elif s >= 28.0:
        p = 0.38 + ((s - 28.0) / 24.0) * 0.40
    else:
        return 0.0
    # Slightly shy about embarrassing poses unless mood is really good
    if expr in SHY_OR_PLAYFUL_EXPRS and s < 82.0:
        p = max(0.0, p - 0.10)
    return round(_clamp(p, 0.0, 1.0), 3)


class MoodEngine:
    """Per-user persistent mood state with gentle time drift and probabilistic expression consent."""

    BASELINE = 74.0
    DEFAULT_SCORE = 78.0
    DRIFT_HALF_LIFE_S = 1800.0  # 30 minutes
    INSULT_GAP_S = 5 * 60
    INSULT_TURNS = 3
    MILD_TARGET = 22.0  # Inside the existing 14–28 band, with room for recovery.
    HOSTILE_MIN_SIM = 0.68

    def __init__(self, state_file: Path | str | None = None, embed_base_url: str = "", embed_model: str = "BAAI/bge-small-zh-v1.5"):
        self._lock = threading.Lock()
        self._state_file = Path(state_file) if state_file else None
        self._embed_base = embed_base_url.strip().rstrip("/")
        self._embed_model = embed_model.strip() or "BAAI/bge-small-zh-v1.5"
        self._mood_anchors: list[tuple[str, list[float]]] = []
        self._mood_anchor_ready = False
        self._last_anchor_try = 0.0
        self._users: dict[str, dict[str, Any]] = {}
        self._load()

    def _ensure_mood_anchors(self) -> bool:
        if self._mood_anchor_ready:
            return True
        now = time.monotonic()
        if now - self._last_anchor_try < 15.0:
            return False
        self._last_anchor_try = now
        labels: list[str] = []
        texts: list[str] = []
        for lbl, (_, _, sents) in MOOD_SEMANTIC_ANCHORS.items():
            for s in sents:
                labels.append(lbl)
                texts.append(s)
        vecs = _fetch_local_embeddings(texts, self._embed_base, self._embed_model, timeout=3.0)
        if not vecs:
            return False
        self._mood_anchors = list(zip(labels, vecs))
        self._mood_anchor_ready = True
        return True

    def _score_message_bge(self, text: str) -> tuple[str, float, float, str] | None:
        """Classify user message semantic sentiment via local BGE 8090 anchors."""
        if not text:
            return None
        if not self._ensure_mood_anchors():
            return None
        qvecs = _fetch_local_embeddings([text], self._embed_base, self._embed_model, timeout=1.2)
        if not qvecs:
            return None
        q = qvecs[0]
        scored = sorted(((lbl, _dot(q, vec)) for lbl, vec in self._mood_anchors), key=lambda x: x[1], reverse=True)[:5]
        if not scored:
            return None
        top_sim = scored[0][1]
        if top_sim < 0.50:
            return None
        max_s = top_sim
        weights = [(lbl, math.exp((sim - max_s) * 14.0)) for lbl, sim in scored]
        w_sum = sum(w for _, w in weights) or 1.0
        label_scores: dict[str, float] = {}
        weighted_delta = 0.0
        for lbl, w in weights:
            nw = w / w_sum
            label_scores[lbl] = label_scores.get(lbl, 0.0) + nw
            weighted_delta += MOOD_SEMANTIC_ANCHORS[lbl][0] * nw
        top_label = max(label_scores, key=label_scores.get)
        if top_label == "neutral_chat":
            return top_label, MOOD_SEMANTIC_ANCHORS["neutral_chat"][0], top_sim, MOOD_SEMANTIC_ANCHORS["neutral_chat"][1]
        scale = _clamp((top_sim - 0.45) / 0.35, 0.45, 1.15)
        base_d = MOOD_SEMANTIC_ANCHORS[top_label][0]
        # Blend label anchor with softmax expectation so borderline sarcasm still pulls clearly negative
        eff_delta = (0.55 * base_d + 0.45 * weighted_delta) * scale
        return top_label, round(eff_delta, 2), round(top_sim, 3), MOOD_SEMANTIC_ANCHORS[top_label][1]

    def _load(self) -> None:
        if not self._state_file or not self._state_file.is_file():
            return
        try:
            raw = json.loads(self._state_file.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                self._users = raw
        except Exception:
            self._users = {}

    def _save(self) -> None:
        if not self._state_file:
            return
        try:
            self._state_file.write_text(json.dumps(self._users, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _ensure_user(self, user_id: str) -> dict[str, Any]:
        now = time.time()
        rec = self._users.get(user_id)
        if not isinstance(rec, dict):
            rec = {
                "score": self.DEFAULT_SCORE,
                "ts": now,
                "reason": "初始状态",
                "fierce_mode": False,
                "source": "init",
                "last_delta": 0.0,
            }
            self._users[user_id] = rec
            return rec
        score = float(rec.setdefault("score", self.DEFAULT_SCORE))
        last_ts = float(rec.get("ts", now))
        elapsed = max(0.0, now - last_ts)
        if elapsed > 1.0:
            decay = math.exp(-elapsed * math.log(2.0) / self.DRIFT_HALF_LIFE_S)
            score = self.BASELINE + (score - self.BASELINE) * decay
            rec["score"] = round(_clamp(score, 0.0, 100.0), 2)
            rec["ts"] = now
        rec.setdefault("fierce_mode", False)
        rec.setdefault("source", "init")
        rec.setdefault("last_delta", 0.0)
        return rec

    @staticmethod
    def _format_snap(rec: dict[str, Any]) -> dict[str, Any]:
        s = float(rec.get("score", MoodEngine.DEFAULT_SCORE))
        lvl, label = mood_level_info(s)
        fm = bool(rec.get("fierce_mode", False))
        if fm or s < 14.0:
            fierce_tier = "full"
        elif s < 28.0:
            fierce_tier = "mild"
        else:
            fierce_tier = "none"
        return {
            "score": round(s, 1),
            "level": lvl,
            "label": label,
            "accept_rate": round(accept_probability(s, "smile"), 3),
            "reason": "" if "投喂" in str(rec.get("reason") or "") else str(rec.get("reason") or ""),
            "fierce_mode": fm,
            "fierce_tier": fierce_tier,
            "fierce_active": bool(fierce_tier != "none"),
            "auto_fierce": bool((not fm) and fierce_tier != "none"),
            "source": str(rec.get("source") or "init"),
            "last_delta": round(float(rec.get("last_delta") or 0.0), 1),
        }

    def snapshot(self, user_id: str = "default") -> dict[str, Any]:
        with self._lock:
            rec = self._ensure_user(user_id)
            return self._format_snap(rec)

    def set_fierce_mode(self, user_id: str = "default", enabled: bool = False) -> dict[str, Any]:
        with self._lock:
            rec = self._ensure_user(user_id)
            rec["fierce_mode"] = bool(enabled)
            rec["ts"] = time.time()
            rec["reason"] = "开启炸毛凶凶模式" if enabled else "关闭炸毛凶凶模式"
            rec["source"] = "toggle"
            rec["last_delta"] = 0.0
            self._save()
            return self._format_snap(rec)

    @staticmethod
    def _clear_insults(rec: dict[str, Any]) -> None:
        rec.pop("insult_count", None)
        rec.pop("last_insult_at", None)

    def _commit_mood(self, rec: dict[str, Any], score: float, reason: str, source: str) -> dict[str, Any]:
        """Commit the score and its cause under the same lock as the streak."""
        old = float(rec["score"])
        rec["score"] = round(_clamp(score, 0.0, 100.0), 2)
        rec["ts"] = time.time()
        rec["reason"] = reason
        rec["source"] = source
        rec["last_delta"] = round(rec["score"] - old, 2)
        self._save()
        return self._format_snap(rec)

    def adjust(self, user_id: str = "default", *, delta: float | None = None,
               score: float | None = None, reason: str = "", source: str = "manual") -> dict[str, Any]:
        with self._lock:
            rec = self._ensure_user(user_id)
            self._clear_insults(rec)
            nxt = float(score) if score is not None else float(rec["score"]) + float(delta or 0)
            return self._commit_mood(rec, nxt, reason, source)

    def _apply_insult(self, user_id: str, cost: float) -> dict[str, Any]:
        with self._lock:
            rec = self._ensure_user(user_id)
            # /mood refreshes rec["ts"] during drift. Only a new chat message
            # can move this separate clock. Do not persist any message text.
            now = time.time()
            gap = now - float(rec.get("last_insult_at", 0))
            count = int(rec.get("insult_count", 0)) if 0 <= gap <= self.INSULT_GAP_S else 0
            count = min(count + 1, self.INSULT_TURNS)
            rec.update(insult_count=count, last_insult_at=now)
            current = float(rec["score"])
            if count == 1:
                reason = "被说得有点不开心" if cost >= 7 else "被怼了一下"
            else:
                # Split the remaining distance over turns two and three, so a
                # full mood bar also reacts. Never raise an already low score.
                remaining = max(1, self.INSULT_TURNS + 1 - count)
                cost = max(11.0, cost, (current - self.MILD_TARGET) / remaining)
                reason = "又被说了一次，有点委屈" if count == 2 else "连续被说了好几次"
            return self._commit_mood(rec, current - cost, reason, "direct_insult")

    def update_from_user_message(self, user_msg: str, user_id: str = "default") -> dict[str, Any]:
        txt = str(user_msg or "").strip()
        if not txt:
            return self.snapshot(user_id)
        protected = _protect_context(txt)
        cost = 0.0 if protected else _direct_insult_cost(txt)
        if cost:
            return self._apply_insult(user_id, cost)
        # Greeting her before describing a bad day is not about her.
        addressed = _ADDRESSEE.search(_VOCATIVE.sub("", txt))
        personal = (not protected and not _OTHER_TOPIC.search(txt) and not _QUOTED_SPEECH.search(txt)
                    and bool(addressed or re.search(r"差评|才不要|哼[！!]|切[，,！!]", txt)))
        # Fan identity carries no sentiment. Keep genuine praise, criticism and
        # greetings in the rest of the message, even with a stale client.
        fan_context = bool(re.search(r"绿\s*冻|投\s*喂", txt))
        semantic_text = txt
        if fan_context:
            # Neutral self-introductions and the old shortcut have no weight.
            # Other clauses still reach the same sentiment model as normal chat.
            semantic_text = "，".join(
                part.strip() for part in re.split(r"[，,。！？!?；;\n]+", txt)
                if part.strip() and not re.search(r"绿\s*冻|投\s*喂", part)
                and not re.fullmatch(r"(?:小满|灰泽满|满满|满酱|满桑)[啊呀啦嘛~～]*", part.strip())
            )
            txt = re.sub(r"绿\s*冻|投\s*喂", " ", txt).strip()
        kw_delta = 0.0
        kw_reason = ""
        for pat, d in _MOOD_POSITIVE_RULES:
            if re.search(pat, txt, re.IGNORECASE):
                kw_delta = max(kw_delta, d)
                kw_reason = "收到暖心的话" if d >= 5.5 else "聊天很愉快"
                break
        neg_d = 0.0
        for pat, d in (_MOOD_NEGATIVE_RULES if personal else ()):
            if re.search(pat, txt, re.IGNORECASE):
                neg_d = min(neg_d, d)
                break
        if personal and re.search(r"你.{0,4}(?:难听|难看|太差|真烦|好烦)", txt):
            neg_d = min(neg_d, -7.0)
        if neg_d < 0:
            kw_delta += neg_d
            kw_reason = "被怼了一下"

        # Local 8090 BGE semantic sentiment scoring (non-blocking graceful fallback)
        sem = None
        if semantic_text:
            with self._lock:
                sem = self._score_message_bge(semantic_text)

        if sem is not None and not personal and sem[0] in ("sarcasm_tease", "hostile_annoy"):
            sem = None
        if sem is not None:
            sem_lbl, sem_d, sem_sim, sem_reason = sem
            if sem_lbl == "hostile_annoy" and addressed and sem_sim >= self.HOSTILE_MIN_SIM:
                return self._apply_insult(user_id, max(7.0, -sem_d))
            if sem_lbl in ("sarcasm_tease", "hostile_annoy") and sem_sim >= 0.62:
                # High-confidence negative/sarcastic semantics override naive positive trap keywords
                final_delta = min(sem_d, kw_delta) if kw_delta < 0 else sem_d
                final_reason = sem_reason
                src = "bge_mood" if kw_delta >= 0 else "bge_mood+rule"
            elif abs(kw_delta) >= 5.0:
                if (kw_delta > 0 and sem_d > 0) or (kw_delta < 0 and sem_d < 0):
                    final_delta = 0.65 * kw_delta + 0.35 * sem_d
                    src = "bge_mood+rule"
                else:
                    final_delta = kw_delta
                    src = "rule_mood"
                final_reason = kw_reason
            elif sem_lbl != "neutral_chat":
                final_delta = sem_d
                final_reason = sem_reason
                src = "bge_mood"
            else:
                final_delta = kw_delta if kw_delta != 0.0 else (0.0 if fan_context else 1.0)
                final_reason = kw_reason or sem_reason
                src = "bge_mood+rule" if kw_delta != 0.0 else "bge_mood"
        else:
            final_delta = kw_delta if kw_delta != 0.0 else (1.0 if txt and not fan_context else 0.0)
            final_reason = kw_reason
            src = "rule_mood"

        return self.adjust(user_id, delta=round(final_delta, 2), reason=final_reason, source=src)

    def evaluate_expr_request(self, expr: str, user_id: str = "default") -> dict[str, Any]:
        key = str(expr or "neutral").strip().lower()
        if key not in EXPR_LABELS:
            key = "neutral"
        label = EXPR_LABELS[key]
        with self._lock:
            rec = self._ensure_user(user_id)
            score = float(rec.get("score", self.DEFAULT_SCORE))
            self._clear_insults(rec)
            lvl, mood_lbl = mood_level_info(score)
            prob = accept_probability(score, key)
            accepted = (key == "neutral") or (prob > 0.0 and random.random() < prob)

            if accepted:
                if key != "neutral":
                    d_acc = 1.2 if score >= 58 else 0.4
                    score = _clamp(score + d_acc, 0.0, 100.0)
                    rec["score"] = round(score, 2)
                    rec["ts"] = time.time()
                    rec["reason"] = f"答应做了「{label}」"
                    rec["source"] = "expr_request"
                    rec["last_delta"] = round(d_acc, 2)
                refusal_expr = key
                if lvl == "great":
                    msg = f"好呀～心情超好，给你做「{label}」看！"
                elif lvl == "good":
                    msg = f"行吧，看你这么想看，做个「{label}」给你～"
                else:
                    msg = f"勉强答应你这一次，做个「{label}」好了。"
            else:
                if lvl == "bad":
                    reactions = ("angry", "dark", "half")
                    msg = "我现在心情不好，先不做表情了。"
                elif lvl == "low":
                    reactions = ("pout", "sigh", "half")
                    msg = "唔，有点烦，等我缓一会儿嘛。"
                else:
                    reactions = ("pout", "sigh", "half")
                    msg = "这次先不要啦，陪我聊会儿天吧。"
                refusal_expr = random.choice([reaction for reaction in reactions if reaction != key])
                # Tiny annoyance if repeatedly pushed while moody
                score = _clamp(score - 1.5, 0.0, 100.0)
                rec["score"] = round(score, 2)
                rec["ts"] = time.time()
                rec["reason"] = f"拒绝了「{label}」"
                rec["source"] = "expr_request"
                rec["last_delta"] = -1.5
            self._save()

            return {
                "accepted": accepted,
                "probability": prob,
                "requested_expr": key,
                "requested_label": label,
                "actual_expr": key if accepted else refusal_expr,
                "message": msg,
                "mood": self._format_snap(rec),
            }
