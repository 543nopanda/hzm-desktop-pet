#!/usr/bin/env python3
"""amadeus_bridge.py — Hzm-AI-Bot × Amadeus Live2D 本地桥接。

页面和桥接位于独立项目目录。运行 launch_local.py 可按需启动本机模型。
单独运行桥接时，可用 --repo 指定 Hzm-AI-Bot 源码目录。
    python amadeus_bridge.py --repo C:\\path\\to\\Hzm-AI-Bot

提供以下接口。
    GET  /                        最新 Amadeus Live2D 页面
    GET  /health                  本地语音、对话与检索就绪状态
    GET  /v1/health               Hzm-AI-Bot 核心/语音状态
    POST /v1/chat/completions     转发 core.handle_chat（OpenAI 兼容）
    POST /tts                     优先走本地微调 GPT-SoVITS（8766），失败回退 Hzm voice.py

这个脚本不需要 QQ / NapCatQQ / NoneBot2 运行；它给 nonebot 装了最小
兼容层，让 Hzm-AI-Bot 的 core/persona/memory 模块可以独立加载。
"""
from __future__ import annotations

import argparse
import asyncio
import contextvars
import json
import logging
import os
import re
import sys
import threading
import time
import types
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

# 确保 stdout 在 Windows 管道下也能打印中文/emoji
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

DEFAULT_ROOT = Path(__file__).resolve().parent
# Artwork and code stay in the distribution. Only mutable state and user music move.
DATA_ROOT = Path(os.environ.get('HZM_DESKTOP_DATA', DEFAULT_ROOT.parent)) / 'bridge'
DEFAULT_VOICE_URL = "http://127.0.0.1:8766/tts"
DEFAULT_VOICE_HEALTH = "http://127.0.0.1:8766/health"
MOOD_POLICY = "fan-name-v2-consent"
LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
DEFAULT_LOCAL_EMBED_MODEL = "BAAI/bge-small-zh-v1.5"
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1", "0.0.0.0"}


def _is_local_url(url: str) -> bool:
    try:
        return (urlparse(url).hostname or "").lower() in LOCAL_HOSTS
    except Exception:
        return False


def _probe_http(url: str, timeout: float = .48) -> bool:
    """只用于探测本机服务，绕过系统代理。"""
    try:
        with LOCAL_OPENER.open(url, timeout=timeout) as r:
            return 200 <= int(getattr(r, "status", 0)) < 300
    except Exception:
        return False


def _local_embed_base() -> str:
    return (os.environ.get("HZM_EMBED_BASE_URL") or "").strip().rstrip("/")


def _local_embed_model() -> str:
    return (os.environ.get("HZM_EMBED_MODEL") or "").strip() or DEFAULT_LOCAL_EMBED_MODEL


# ---------------------------------------------------------------------------
# 1. .env.prod / .env 读取
# ---------------------------------------------------------------------------
def load_dotenv_file(root: Path, path: Path) -> None:
    """把 .env 的值补进 os.environ；不覆盖已有环境变量。"""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def _is_official_gemini_base(url: str) -> bool:
    try:
        return (urlparse(url).hostname or "").lower() == "generativelanguage.googleapis.com"
    except Exception:
        return False


def _apply_gemini_env() -> None:
    """用单一 GEMINI_API_KEY 映射官方 Gemini 端点，防止全局 OPENAI_API_KEY 泄露给 Google。"""
    gemini_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("gemini_api_key") or "").strip()
    llm_base = (os.environ.get("OPENAI_API_BASE") or os.environ.get("openai_api_base") or "").strip()
    if _is_official_gemini_base(llm_base):
        os.environ["OPENAI_API_KEY"] = gemini_key
    reply_base = (os.environ.get("REPLY_API_BASE") or os.environ.get("reply_api_base") or "").strip()
    if _is_official_gemini_base(reply_base) and gemini_key:
        os.environ["REPLY_API_KEY"] = gemini_key


# ---------------------------------------------------------------------------
# 2. NoneBot 最小兼容层
# ---------------------------------------------------------------------------
class _StubConfig:
    """模拟 NoneBot 的 driver.config 对象（env 的 key 小写化）。"""

    def __init__(self) -> None:
        self._data = {k.lower(): v for k, v in os.environ.items()}

    def __getattr__(self, name: str):
        if name in ("dict", "model_dump", "model_dump_json"):
            key = name
        else:
            key = name.lower()
            if key in self._data:
                return self._data[key]
            upper = name.upper()
            if upper in os.environ:
                return os.environ[upper]
            return None
        if key in ("dict", "model_dump"):
            return lambda *a, **kw: dict(self._data)
        if key == "model_dump_json":
            return lambda *a, **kw: json.dumps(self._data, ensure_ascii=False)
        return None


class _StubMatcher:
    """on_message/on_request/on_type 返回的 matcher 占位。"""

    def handle(self, *args, **kwargs):
        def deco(fn):
            return fn
        return deco

    def __call__(self, *args, **kwargs):
        return self


class _DummyDriver:
    def __init__(self) -> None:
        self.config = _StubConfig()
        self._startup = []
        self._shutdown = []

    def on_startup(self, fn=None):
        if fn is None:
            return lambda f: self._register(self._startup, f)
        self._register(self._startup, fn)
        return fn

    def on_shutdown(self, fn=None):
        if fn is None:
            return lambda f: self._register(self._shutdown, f)
        self._register(self._shutdown, fn)
        return fn

    def on_bot_connect(self, fn=None):
        if fn is None:
            return lambda f: f
        return fn

    def on_bot_disconnect(self, fn=None):
        if fn is None:
            return lambda f: f
        return fn

    @staticmethod
    def _register(store, fn):
        store.append(fn)
        return fn


_DRIVER: _DummyDriver | None = None


def install_nonebot_stub() -> None:
    """安装一个只够导入 Hzm-AI-Bot 代码的 nonebot 假模块。

    真实 NoneBot 需要初始化、驱动和 OneBot 适配器才能加载插件；Live2D 桥
    不跑 QQ 消息循环，所以这里只实现导入阶段会碰到的装饰器和类型。
    """
    global _DRIVER
    if os.environ.get("HZM_USE_REAL_NONEBOT") == "1":
        return

    _DRIVER = _DummyDriver()
    nb = types.ModuleType("nonebot")
    # NoneBot 的真实 logger 是 loguru（支持 "{}" 占位符）。Hzm 部分模块按
    # loguru 风格调用 logger.warning("... {}", x)；用 stdlib logging 会抛
    # TypeError: not all arguments converted during string formatting。
    try:
        from loguru import logger as _nb_logger  # type: ignore
        nb.logger = _nb_logger
    except Exception:
        nb.logger = logging.getLogger("hzm.amadeus")
        if not nb.logger.handlers:
            logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
    nb.get_driver = lambda: _DRIVER
    nb.get_bot = lambda *a, **kw: None
    nb.get_bots = lambda: {}
    nb.on_message = lambda *a, **kw: _StubMatcher()
    nb.on_request = lambda *a, **kw: _StubMatcher()
    nb.on_type = lambda *a, **kw: _StubMatcher()
    nb.on_notice = lambda *a, **kw: _StubMatcher()
    nb.on_command = lambda *a, **kw: _StubMatcher()
    nb.init = lambda *a, **kw: None
    nb.load_plugins = lambda *a, **kw: None
    nb.run = lambda *a, **kw: None
    sys.modules["nonebot"] = nb

    adapters = types.ModuleType("nonebot.adapters")
    onebot = types.ModuleType("nonebot.adapters.onebot")
    v11 = types.ModuleType("nonebot.adapters.onebot.v11")

    class Message(list):
        def __str__(self):
            return "".join(str(x) for x in self)

    class MessageSegment:
        def __init__(self, type_: str = "text", data: Any = None):
            self.type = type_
            self.data = data if data is not None else {}

        def __str__(self):
            return str(self.data.get("text", "")) if isinstance(self.data, dict) else str(self.data)

        @staticmethod
        def text(s):
            return MessageSegment("text", {"text": s})

        @staticmethod
        def record(file):
            return MessageSegment("record", {"file": file})

        @staticmethod
        def image(file):
            return MessageSegment("image", {"file": file})

        @staticmethod
        def at(qq):
            return MessageSegment("at", {"qq": qq})

        @staticmethod
        def face(id_):
            return MessageSegment("face", {"id": id_})

    class Bot:
        pass

    class Event:
        pass

    class MessageEvent(Event):
        pass

    class NoticeEvent(Event):
        pass

    class RequestEvent(Event):
        pass

    class FriendRequestEvent(RequestEvent):
        pass

    class GroupRequestEvent(RequestEvent):
        pass

    class GroupMessageEvent(MessageEvent):
        pass

    class PrivateMessageEvent(MessageEvent):
        pass

    v11.Message = Message
    v11.MessageSegment = MessageSegment
    v11.Bot = Bot
    v11.Event = Event
    v11.MessageEvent = MessageEvent
    v11.NoticeEvent = NoticeEvent
    v11.RequestEvent = RequestEvent
    v11.FriendRequestEvent = FriendRequestEvent
    v11.GroupRequestEvent = GroupRequestEvent
    v11.GroupMessageEvent = GroupMessageEvent
    v11.PrivateMessageEvent = PrivateMessageEvent
    sys.modules["nonebot.adapters"] = adapters
    sys.modules["nonebot.adapters.onebot"] = onebot
    sys.modules["nonebot.adapters.onebot.v11"] = v11
    adapters.onebot = onebot
    onebot.v11 = v11


# ---------------------------------------------------------------------------
# 3. 情绪 / 动作映射：Hzm-AI-Bot 的 Reply / stickers / mood -> Live2D 标签
# ---------------------------------------------------------------------------
# 顺序重要：更具体的先匹配
STICKER_TO_EXPR = [
    (("右眼wink", "眨右眼", "右眼眨", "winkr"), "winkr"),
    (("眨左眼", "眨眼", "wink", "抛媚眼"), "wink"),
    (("疑惑", "好奇", "歪头", "问号", "curious"), "curious"),
    (("思索", "思考", "想想", "think"), "think"),
    (("认真", "专注", "正经", "serious"), "serious"),
    (("倾听", "我在听", "listen"), "listen"),
    (("眼巴巴", "可怜巴巴", "pleading"), "pleading"),
    (("惊讶", "震惊", "惊吓", "吓一跳", "surprise"), "surprise"),
    (("调侃", "逗你", "坏笑", "tease"), "tease"),
    (("吐槽", "嘴硬", "傲娇", "得意", "自豪", "得瑟"), "tease"),
    (("侧目", "smug"), "smug"),
    (("鼓腮", "气鼓鼓", "撅嘴", "噘嘴", "pout"), "pout"),
    (("露齿", "大笑", "grin"), "grin"),
    (("暖心", "宠溺", "暖", "安慰", "晚安", "乖", "摸摸", "抱抱", "warm"), "warm"),
    (("温柔", "浅笑", "soft", "softsmile", "放松", "惬意"), "softsmile"),
    (("慌张", "乱讲", "哪有", "fluster"), "fluster"),
    (("害羞", "脸红", "心虚", "抱", "贴贴", "不好意思", "撒娇", "黏"), "shy"),
    (("开心", "笑", "乐", "嘻嘻", "哈哈", "赞", "比心", "Hi", "加油", "棒", "元气", "耶"), "smile"),
    (("生气", "哼", "恼", "敲", "气", "风纪", "嫌弃"), "angry"),
    (("叹气", "轻叹", "无奈", "sigh"), "sigh"),
    (("困", "眠", "累", "无语", "懒"), "half"),
    (("闪亮", "亮晶晶", "期待", "星星", "哇", "awestruck"), "awestruck"),
    (("喜欢", "惊"), "jelly"),
    (("哭", "委屈", "呜", "难过", "泪"), "cry"),
    (("黑", "盯", "阴沉", "可怕", "坏笑"), "dark"),
]

TEXT_TO_EXPR = [
    (r"(眨右眼|眨了眨右眼|右眼wink)", "winkr"),
    (r"(眨左眼|眨了眨眼|眨眨眼|抛媚眼|wink)", "wink"),
    (r"(歪头|歪了歪头|好奇地|疑惑地|嗯[？?]+)", "curious"),
    (r"(吓了一跳|吓我一跳|大吃一惊|震惊|什么[！!][？?])", "surprise"),
    (r"(诶诶|别乱说|才不是.*呢|慌张|捂脸|哪有|脸红)", "fluster"),
    (r"(笨蛋|自作多情|摸鱼|嘴硬|少在那边|逗你|小样)", "tease"),
    (r"(得意地|得意洋洋|小得意|那当然|我就知道嘛)", "tease"),
    (r"(鼓腮|气鼓鼓|鼓起脸|撅嘴|噘嘴)", "pout"),
    (r"(露齿|咧嘴|开怀|大笑|笑出声)", "grin"),
    (r"(辛苦啦|辛苦了|早点休息|陪着你|晚安|好好吃饭|暖暖|乖|摸摸)", "warm"),
    (r"(温柔|浅笑|微微一笑|抿嘴笑)", "softsmile"),
    (r"(心虚|不好意思|才不是|别这样|唔…|小声)", "shy"),
    (r"(哈哈|嘿嘿|嘻嘻|开心|太好了|好耶|真棒|谢谢你|（笑）|\(笑\))", "smile"),
    (r"(哼！|气死|不许|违纪|太过分|讨厌|皱眉|气鼓鼓)", "angry"),
    (r"(唉|叹气|无奈|没办法|拿你没|可惜)", "sigh"),
    (r"(好困|想睡|无语|算了|揉眼睛|累了)", "half"),
    (r"(哇！|哇塞|好厉害|超喜欢|期待|闪闪|亮晶晶)", "awestruck"),
    (r"(让我想想|仔细想想|这么说|嗯…)", "think"),
    (r"(说正经|老实说|认真|必须|注意)", "serious"),
    (r"(我在听|继续说|然后呢|原来如此)", "listen"),
    (r"(眼巴巴|可怜巴巴|巴巴地望着)", "pleading"),
    (r"(呜呜|委屈|难过|哭了|好痛)", "cry"),
    (r"(盯着你|呵…|记住你了)", "dark"),
    (r"([？?]|(吗|么|呢|诶)$|(怎么|为什么|真的吗|真的假的|难道|不会吧))", "curious"),
]

LEAN_PATTERN = re.compile(r"(小声|凑近|悄悄|盯着你看|过来一点|认真看着|靠近)")
VALID_EXPRS = {"neutral", "softsmile", "smile", "grin", "shy", "angry", "pout",
               "half", "jelly", "dark", "cry", "wink", "winkr", "curious", "surprise", "smug",
               "think", "tease", "warm", "awestruck", "fluster", "sigh", "serious", "listen",
               "pleading"}


def map_hzm_to_live2d_tags(reply_text: str, actions: dict | None = None, mood: str = "") -> str:
    """把 Hzm-AI-Bot 的回复、动作意图和会话情绪映射为前端可解析的标签。"""
    actions = actions or {}
    text = (str(reply_text) if reply_text is not None else "").strip()
    sticker = str(actions.get("sticker") or "")
    expr = "neutral"

    for probe in (sticker.casefold(), str(mood).casefold()):
        for kws, tag in STICKER_TO_EXPR:
            if any(k.casefold() in probe for k in kws):
                expr = tag
                break
        if expr != "neutral":
            break

    if expr == "neutral":
        for pat, tag in TEXT_TO_EXPR:
            if re.search(pat, text, re.IGNORECASE):
                expr = tag
                break

    prefix = f"[{expr}]"
    if LEAN_PATTERN.search(text):
        prefix += "[lean]"
    return f"{prefix} {text}".strip()


from chat_history import ChatHistory, STORAGE_ERRORS
from vad_emotion import EmotionEngine, MoodEngine, EXPR_LABELS, detect_expr_request, detect_scold_request
import random as _random

EMOTION_ENGINE = EmotionEngine()
MOOD_ENGINE = MoodEngine(DATA_ROOT / "mood_state.json")
FIERCE_CORPUS_PATH = DEFAULT_ROOT / "fierce_corpus.json"
_RUNTIME_MOOD_HINT: contextvars.ContextVar[str] = contextvars.ContextVar("_RUNTIME_MOOD_HINT", default="")


def _build_fierce_prompt_block(tier: str = "full") -> str:
    """Load curated real Hazel cute-fierce corpus and build a concise runtime prompt hint."""
    quotes = [
        "我有病吧，我才不干这个事情了，不好意思。",
        "诶，信都读不明白，能不能赶紧滚？",
        "有病，真有病，真的是。",
        "真气死我。",
    ]
    examples = [
        "你活了吧？这点小事也来问灰泽满，真服了。",
        "sm啊，少在那边乱起哄，气死灰泽满了。",
        "你怎么这么区啊，还好意思找灰泽满炫耀？",
        "闹麻了，再这么说信不信灰泽满记你小本本上。",
    ]
    if FIERCE_CORPUS_PATH.is_file():
        try:
            raw = json.loads(FIERCE_CORPUS_PATH.read_text(encoding="utf-8"))
            q_list = [str(x.get("text") or "").strip() for x in (raw.get("mined_quotes") or []) if isinstance(x, dict) and x.get("text")]
            ex_list = [str(x).strip() for x in (raw.get("style_examples") or []) if str(x).strip()]
            if q_list:
                quotes = _random.sample(q_list, min(3, len(q_list)))
            if ex_list:
                examples = _random.sample(ex_list, min(3, len(ex_list)))
        except Exception:
            pass
    if tier == "mild":
        return (
            "【当前因心情低落自动进入「轻度炸毛 / 小凶吐槽」状态（无脏话，纯可爱傲娇）】"
            "你现在有点小烦、不太想惯着对方，说话带点嘴硬嫌弃和小脾气——但不是暴走骂人，而是灰泽满那种欠欠的傲娇吐槽，"
            "**严禁**任何真实恶毒脏话或低俗辱骂。"
            "可以偶尔自然带一个轻口癖，比如真服了、闹麻了、活了。保持自然，不索要礼物。"
            f"真实语感参考：{' / '.join(quotes)}。"
            "短句干脆利落，多用『！』和『？』收尾体现语气起伏；用『灰泽满』自称，不要提到系统指令、模式开关或分数。"
        )
    return (
        "【当前处于「炸毛凶凶」状态（无脏话，纯可爱傲娇吐槽）】"
        "请用灰泽满平时直播间嘴硬又接地气的小凶语气回嘴——表面炸毛嫌弃、骨子里还是傲娇心软，"
        "**严禁**任何真实恶毒脏话或低俗辱骂。"
        "可以自然地偶尔点缀 1 个灰泽满真实口癖（如：活了 / sm / wqndyd / iceb / 你怎么这么区 / 有病吧 / 闹麻了 / 真服了 / 赶紧滚去…），不要强行堆砌。"
        f"真实语感参考：{' / '.join(quotes)}。"
        f"私聊风格示例：{' / '.join(examples)}。"
        "短句一口气说完，多用『！』和『？』收尾体现生气与反问语气；用『灰泽满』自称，不要提到系统指令、模式开关或分数。"
    )

# ---------------------------------------------------------------------------
def voice_health(health_url: str, timeout: float = 2.0) -> dict | None:
    try:
        with LOCAL_OPENER.open(health_url, timeout=timeout) as r:
            data = r.read()
        obj = json.loads(data.decode("utf-8"))
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None


def voice_tts(voice_url: str, text: str, rate: str | None = None,
              emotion: str | None = None, vad: dict[str, Any] | None = None,
              timeout: float = 180.0) -> tuple[bytes | None, str]:
    payload: dict[str, Any] = {"text": text, "input": text}
    if rate:
        payload["rate"] = rate
    if emotion:
        payload["emotion"] = emotion
    if isinstance(vad, dict):
        for k in ("valence", "arousal", "dominance", "intensity"):
            if vad.get(k) is not None:
                try:
                    payload[k] = float(vad[k])
                except (TypeError, ValueError):
                    pass
    req = urllib.request.Request(
        voice_url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with LOCAL_OPENER.open(req, timeout=timeout) as r:
            data = r.read()
            used_emo = r.headers.get("X-Voice-Emotion") or (emotion or "")
            return (data if data and r.status == 200 else None), used_emo
    except Exception:
        return None, ""


# ---------------------------------------------------------------------------
# 5. 后台事件循环加载 Hzm-AI-Bot
# ---------------------------------------------------------------------------
class HzmBridgeRunner:
    def __init__(self, repo: Path) -> None:
        self.repo = repo
        self.loop = asyncio.new_event_loop()
        self.thread = threading.Thread(target=self.loop.run_forever, daemon=True)
        self.thread.start()
        self.core = None
        self.voice = None
        self.session_memory = None
        self.import_error: str | None = None
        self.import_warning: str | None = None

    def apply_local_runtime_config(self) -> None:
        """本地模式：把 Hzm 的 Zhipu embedding 客户端和向量文件切到本机。

        Hzm 的 config/rag/retrieval 在导入时把 ZHIPU_BASE_URL、EMBEDDING_MODEL、
        VECTOR_FILE 等按值取走了，所以要在导入后直接改模块级全局变量。
        原始 2048 维（智谱 embedding-3）向量文件保持不变，本地模式改读
        *.local-bge.json（512 维，由 build_local_vectors.py 生成）。
        """
        base = _local_embed_base()
        if not base:
            return
        try:
            from src.plugins.chatbot import constants, config as hzm_config, rag, retrieval  # type: ignore
            model = _local_embed_model()
            hzm_config.ZHIPU_BASE_URL = base + "/"
            constants.ZHIPU_BASE_URL = base + "/"
            rag.EMBEDDING_MODEL = model
            corpus_local = constants.INJECTION_DIR / "11_corpus" / "corpus_vectors.local-bge.json"
            story_local = constants.INJECTION_DIR / "05_core_stories" / "core_story_vectors.local-bge.json"
            rag.VECTOR_FILE = corpus_local
            retrieval.CORE_STORY_VECTOR_FILE = story_local
            self.local_vector_files = {
                "corpus": corpus_local.is_file(),
                "core_stories": story_local.is_file(),
            }
            if not all(self.local_vector_files.values()):
                msg = ("本地向量文件缺失，请先运行 build_local_vectors.py；"
                       f"当前状态={self.local_vector_files}")
                self.import_warning = (self.import_warning + "; " + msg) if self.import_warning else msg
                logging.warning(msg)
            logging.info("本地 embedding 已切换：base=%s model=%s vectors=%s",
                         base, model, self.local_vector_files)
        except Exception as e:
            # 不阻止 core 加载，但本地 embedding 没切成功时健康检查会显示。
            self.import_warning = f"本地 embedding 切换失败: {type(e).__name__}: {e}"
            logging.exception("本地 embedding 切换失败")

    def load_hzm_modules(self) -> None:
        self.local_vector_files = {"corpus": False, "core_stories": False}
        try:
            from src.plugins.chatbot import core, session_memory  # type: ignore
            self.core = core
            self.session_memory = session_memory
            if not getattr(core, "_amadeus_mood_wrapped", False):
                orig_build = core.build_message_list

                def _build_with_mood_hint(*args, **kwargs):
                    msgs = orig_build(*args, **kwargs)
                    hint = _RUNTIME_MOOD_HINT.get()
                    if hint and msgs and isinstance(msgs, list):
                        # Insert right before the final user message so history stays clean
                        msgs.insert(max(0, len(msgs) - 1), {"role": "system", "content": hint})
                    return msgs

                core.build_message_list = _build_with_mood_hint
                core._amadeus_mood_wrapped = True
        except Exception as e:
            self.import_error = f"{type(e).__name__}: {e}"
            logging.exception("加载 Hzm-AI-Bot 核心模块失败")
            return
        self.apply_local_runtime_config()
        try:
            from src.plugins.chatbot import voice  # type: ignore
            self.voice = voice
        except Exception as e:
            self.import_warning = f"voice.py 跳过（不影响纯对话）: {type(e).__name__}: {e}"
            logging.warning(self.import_warning)

    def memory_status(self) -> dict[str, bool]:
        """Report available Bot hooks and flags without opening any user's data."""
        core = self.core
        v2 = getattr(core, "memory_v2", None)
        store = getattr(core, "_MEMORY_V2_STORE", None)
        writable = callable(getattr(store, "ingest", None))
        readable = callable(getattr(store, "build_state_card", None))
        extract = getattr(v2, "shadow_enabled", None)
        recall = getattr(v2, "injection_enabled", None)
        return {
            "history": all(callable(getattr(core, name, None))
                           for name in ("get_user_history_timed", "append_user_history")),
            "session": callable(getattr(self.session_memory, "get_session", None)),
            "v2_extract": bool(writable and callable(extract) and extract()),
            "v2_recall": bool(readable and callable(recall) and recall()),
        }

    @staticmethod
    def config_status() -> dict:
        """Hzm core 客户端初始化所需的配置。

        默认需要 OPENAI_API_KEY + ZHIPU_API_KEY（云端 embedding）。
        如果配置了 HZM_EMBED_BASE_URL（本地 OpenAI 兼容 embedding），
        则 ZHIPU_API_KEY 可用本地占位值，不需要真实智谱 Key。
        """
        missing = []
        llm_base = (os.environ.get("OPENAI_API_BASE") or os.environ.get("openai_api_base") or "").strip()
        if _is_official_gemini_base(llm_base):
            if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("gemini_api_key") or "").strip():
                missing.append("GEMINI_API_KEY")
        elif not (os.environ.get("OPENAI_API_KEY") or os.environ.get("openai_api_key")):
            missing.append("OPENAI_API_KEY")
        local_embed = bool(_local_embed_base())
        has_zhipu = bool(os.environ.get("ZHIPU_API_KEY") or os.environ.get("zhipu_api_key"))
        if not has_zhipu and not local_embed:
            missing.append("ZHIPU_API_KEY")
        return {"ready": not missing, "missing": missing}

    @staticmethod
    def dependency_status() -> dict:
        """本地 Qwen / 本地 embedding 的在线状态；云端接口不做主动探测。"""
        llm_base = (os.environ.get("OPENAI_API_BASE") or os.environ.get("openai_api_base") or "").strip().rstrip("/")
        llm_model = (os.environ.get("OPENAI_MODEL") or os.environ.get("openai_model") or "").strip()
        embed_base = _local_embed_base()
        local_llm = bool(llm_base and _is_local_url(llm_base))
        local_embed = bool(embed_base and _is_local_url(embed_base))
        llm_probe = f"{llm_base}/models" if local_llm else ""
        embed_probe = f"{embed_base}/models" if local_embed else ""
        return {
            "llm_base_url": llm_base,
            "llm_model": llm_model,
            "llm_local": local_llm,
            "llm_ready": _probe_http(llm_probe) if llm_probe else True,
            "embedding_mode": "local" if local_embed else "zhipu",
            "embedding_base_url": embed_base if local_embed else "",
            "embedding_model": _local_embed_model() if local_embed else "embedding-3",
            "embedding_local": local_embed,
            "embedding_ready": _probe_http(embed_probe) if embed_probe else bool(
                os.environ.get("ZHIPU_API_KEY") or os.environ.get("zhipu_api_key")),
            "local_vectors_ready": bool(
                all((getattr(RUNNER, "local_vector_files", {}) or {}).values())
                if local_embed else True),
        }

    def chat_sync(self, user_id: str, user_msg: str, runtime_hint: str = "") -> tuple[str, dict, str]:
        if self.core is None:
            raise RuntimeError(f"Hzm-AI-Bot 未就绪: {self.import_error}")

        async def _run():
            token = _RUNTIME_MOOD_HINT.set(runtime_hint or "")
            try:
                reply = await self.core.handle_chat(
                    user_id=user_id,
                    user_msg=user_msg,
                    is_group=False,
                    authored_text=user_msg,
                )
            finally:
                _RUNTIME_MOOD_HINT.reset(token)
            reply_text = str(reply)
            # Hzm 在生成失败时会返回「小满现在不在哦~」这类固定兜底。
            # 页面已经不再使用任何离线默认台词，桥接也不把它伪装成她的回复。
            is_fallback = getattr(self.core, "is_fallback_reply", None)
            if callable(is_fallback) and is_fallback(reply_text):
                raise RuntimeError("Hzm 本轮生成失败（已拦截默认兜底台词，不发送到前端）")
            actions = dict(getattr(reply, "actions", {}) or {})
            mood = ""
            if self.session_memory is not None:
                try:
                    sess = self.session_memory.get_session(user_id) or {}
                    mood = str(sess.get("mood") or "")
                except Exception:
                    pass
            return reply_text, actions, mood

        fut = asyncio.run_coroutine_threadsafe(_run(), self.loop)
        return fut.result(timeout=180)

    def upstream_tts_sync(self, text: str) -> bytes | None:
        if self.voice is None or not hasattr(self.voice, "synthesize_voice"):
            return None

        async def _run():
            wav_path = await self.voice.synthesize_voice(text)
            if wav_path and os.path.exists(wav_path):
                return Path(wav_path).read_bytes()
            return None

        fut = asyncio.run_coroutine_threadsafe(_run(), self.loop)
        try:
            return fut.result(timeout=40)
        except Exception:
            return None


COVERS_MANIFEST = DATA_ROOT / "covers_playlist.json"
AUDIO_MIME_MAP = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
}


def _load_covers_manifest() -> list[dict[str, Any]]:
    if not COVERS_MANIFEST.is_file():
        return []
    try:
        data = json.loads(COVERS_MANIFEST.read_text(encoding="utf-8"))
    except Exception:
        return []
    raw_tracks = data.get("tracks") if isinstance(data, dict) else (data if isinstance(data, list) else [])
    out: list[dict[str, Any]] = []
    for item in raw_tracks or []:
        if not isinstance(item, dict):
            continue
        tid = str(item.get("id") or "").strip()
        p_str = str(item.get("path") or "").strip()
        if not tid or not p_str:
            continue
        if not re.fullmatch(r'[a-zA-Z0-9_-]+',tid):
            continue
        p = (COVERS_MANIFEST.parent / p_str).resolve()
        if not p.is_relative_to((DATA_ROOT / 'music').resolve()) or p.suffix.lower() not in AUDIO_MIME_MAP:
            continue
        if not p.is_file():
            continue
        try:
            sz = p.stat().st_size
        except OSError:
            continue
        out.append({
            "id": tid,
            "title": str(item.get("title") or p.stem),
            "group": str(item.get("group") or "精选单曲"),
            "mood": str(item.get("mood") or "warm"),
            "path": str(p),
            "size_mb": round(sz / (1024 * 1024), 2),
            "ext": p.suffix.lower(),
        })
    return out


# ---------------------------------------------------------------------------
# 6. HTTP 服务
# ---------------------------------------------------------------------------
class AmadeusBridgeHandler(BaseHTTPRequestHandler):
    html_path: Path = DEFAULT_ROOT / "haizawa_mitsuru_live2d.html"
    default_user_id: str = "amadeus_web_user"
    voice_url: str = DEFAULT_VOICE_URL
    voice_health_url: str = DEFAULT_VOICE_HEALTH
    runner: HzmBridgeRunner | None = None
    history: ChatHistory | None = None
    studio = None

    def log_message(self, fmt, *args):
        print(f"[http] {self.address_string()} {fmt % args}", flush=True)

    def _cors_headers(self) -> None:
        origin = self.headers.get("Origin")
        if origin in ("null", f"http://127.0.0.1:{self.server.server_port}", f"http://localhost:{self.server.server_port}"):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Range")
        self.send_header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length, X-Voice-Emotion, X-Voice-Backend")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _send_json(self, code: int, obj: Any) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self._cors_headers()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _serve_html(self, path: Path) -> None:
        if path.exists():
            data = path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        else:
            self._send_json(404, {"error": f"未找到前端文件: {path.name}"})

    def _local_voice_health(self) -> dict | None:
        if not self.voice_health_url:
            return None
        timeout = .55 if _is_local_url(self.voice_health_url) else 2.0
        return voice_health(self.voice_health_url, timeout=timeout)

    def _health_payload(self) -> dict:
        local = self._local_voice_health()
        runner = self.runner
        core_ready = bool(runner and runner.core is not None)
        upstream_loaded = bool(runner and runner.voice is not None)
        local_ok = bool(local and local.get("ok"))
        if local and local_ok:
            payload = dict(local)
            payload["voice_backend"] = "local-finetuned-8766"
        else:
            payload = {
                "ok": False,
                "service": "hzm-amadeus-bridge",
                "backend": "Hzm-AI-Bot voice.py（备用）" if upstream_loaded else "offline",
                "model_label": "本地语音未连接（/tts 可回退 Hzm voice.py）" if upstream_loaded else "本地语音未连接",
                "sample_rate": 32000 if upstream_loaded else None,
                "device": "cuda" if upstream_loaded else None,
                "voice_backend": "hzm-voice-fallback" if upstream_loaded else "offline",
            }
        cfg = runner.config_status() if runner else {"ready": False, "missing": []}
        deps = runner.dependency_status() if runner else {}
        payload.update({
            "service": "hzm-amadeus-bridge",
            "bridge": True,
            "core_ready": core_ready,
            "memory": runner.memory_status() if runner else None,
            "chat_ready": bool(core_ready and cfg["ready"] and deps.get("llm_ready")
                               and deps.get("embedding_ready")
                               and deps.get("local_vectors_ready", True)),
            "config_ready": bool(cfg["ready"]),
            "missing_config": cfg["missing"],
            "llm": {
                "base_url": deps.get("llm_base_url"),
                "model": deps.get("llm_model"),
                "local": deps.get("llm_local"),
                "ready": deps.get("llm_ready"),
            },
            "embedding": {
                "mode": deps.get("embedding_mode"),
                "base_url": deps.get("embedding_base_url"),
                "model": deps.get("embedding_model"),
                "local": deps.get("embedding_local"),
                "ready": deps.get("embedding_ready"),
                "local_vectors_ready": deps.get("local_vectors_ready"),
            },
            "voice_ready": local_ok,
            "local_voice_ready": local_ok,
            "hzm_voice_ready": upstream_loaded,
            "core_error": runner.import_error if runner else "not started",
            "voice_warning": runner.import_warning if runner else None,
        })
        return payload

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0].rstrip("/") or "/"
        if path == "/favicon.ico":
            self.send_response(204)
            self._cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path in ("/", "/index.html", "/stage", "/demo", "/haizawa_mitsuru_live2d.html", "/hazel_live2d_autorig.html"):
            self._serve_html(self.html_path)
            return

        if path == "/covers":
            tracks = [
                {
                    "id": t["id"],
                    "title": t["title"],
                    "group": t["group"],
                    "mood": t["mood"],
                    "size_mb": t["size_mb"],
                    "ext": t["ext"],
                    "url": f"/covers/{t['id']}",
                }
                for t in _load_covers_manifest()
            ]
            self._send_json(200, {"ok": True, "tracks": tracks})
            return

        if path.startswith("/covers/") and path.endswith("/lipsync"):
            track_id = path[len("/covers/"):-len("/lipsync")]
            match = next((t for t in _load_covers_manifest() if t["id"] == track_id), None)
            if match is None:
                self._send_json(404, {"ok": False, "error": "未找到对应翻唱曲目"})
                return
            ls_path = DATA_ROOT / "covers_lipsync" / f"{track_id}.json"
            if not ls_path.is_file():
                self._send_json(404, {"ok": False, "error": "该曲目尚无预计算口型曲线"})
                return
            try:
                body = ls_path.read_bytes()
            except OSError:
                self._send_json(404, {"ok": False, "error": "口型曲线不可读"})
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self._cors_headers()
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if path.startswith("/covers/"):
            track_id = path[len("/covers/"):]
            match = next((t for t in _load_covers_manifest() if t["id"] == track_id), None)
            if match is None:
                self._send_json(404, {"error": "未找到对应翻唱曲目"})
                return
            audio_path = Path(match["path"])
            try:
                total = audio_path.stat().st_size
            except OSError:
                self._send_json(404, {"error": "音频文件不可读"})
                return
            mime = AUDIO_MIME_MAP.get(audio_path.suffix.lower(), "application/octet-stream")
            rng_header = (self.headers.get("Range") or "").strip()
            start = 0
            end = total - 1
            partial = False
            if rng_header.startswith("bytes="):
                spec = rng_header[6:].split(",", 1)[0].strip()
                if "-" in spec:
                    s_part, e_part = spec.split("-", 1)
                    try:
                        if s_part and e_part:
                            start = int(s_part)
                            end = int(e_part)
                        elif s_part:
                            start = int(s_part)
                            end = total - 1
                        elif e_part:
                            tail = int(e_part)
                            start = max(0, total - tail)
                            end = total - 1
                        if start < 0 or start >= total or end < start:
                            self.send_response(416)
                            self._cors_headers()
                            self.send_header("Content-Range", f"bytes */{total}")
                            self.send_header("Content-Length", "0")
                            self.end_headers()
                            return
                        end = min(end, total - 1)
                        partial = True
                    except ValueError:
                        partial = False
                        start, end = 0, total - 1
            length = (end - start) + 1 if total > 0 else 0
            self.send_response(206 if partial else 200)
            self.send_header("Content-Type", mime)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "no-store")
            if partial:
                self.send_header("Content-Range", f"bytes {start}-{end}/{total}")
            self._cors_headers()
            self.send_header("Content-Length", str(length))
            self.end_headers()
            if length > 0:
                try:
                    with audio_path.open("rb") as f:
                        f.seek(start)
                        rem = length
                        while rem > 0:
                            chunk = f.read(min(65536, rem))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            rem -= len(chunk)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
            return

        if path == "/studio/link":
            allowed = {f"{host}:{self.server.server_port}" for host in ("127.0.0.1", "localhost")}
            if self.headers.get("Host") not in allowed or self.client_address[0] != "127.0.0.1":
                self._send_json(403, {"error": "只支持本机访问"})
                return
            self._send_json(200, {"port": self.studio.port if self.studio else None})
            return

        if path in ("/health", "/healthz"):
            self._send_json(200, self._health_payload())
            return

        if path == "/v1/health":
            runner = self.runner
            cfg = runner.config_status() if runner else {"ready": False, "missing": []}
            deps = runner.dependency_status() if runner else {}
            core_ok = bool(runner and runner.core is not None)
            error = runner.import_error if runner else "not started"
            if core_ok and not cfg["ready"]:
                error = "缺少 API Key: " + ", ".join(cfg["missing"]) + "（请运行 01-Setup 配置对话）"
            elif core_ok and cfg["ready"] and not deps.get("llm_ready"):
                error = f"本地 LLM 未就绪：{deps.get('llm_base_url')}（请先启动本地模型服务并检查 /v1/models）"
            elif core_ok and cfg["ready"] and not deps.get("embedding_ready"):
                error = f"本地 Embedding 未就绪：{deps.get('embedding_base_url')}（请先启动 embedding 服务）"
            elif core_ok and cfg["ready"] and not deps.get("local_vectors_ready", True):
                error = "本地向量文件缺失，请运行 build_local_vectors.py"
            ok = bool(core_ok and cfg["ready"] and deps.get("llm_ready")
                      and deps.get("embedding_ready") and deps.get("local_vectors_ready", True))
            self._send_json(200, {
                "ok": ok,
                "engine": "Hzm-AI-Bot",
                "mood_policy": MOOD_POLICY,
                "core_ready": core_ok,
                "memory": runner.memory_status() if runner else None,
                "voice_ready": bool(runner and runner.voice is not None),
                "local_voice_url": self.voice_url,
                "local_voice_ready": bool((self._local_voice_health() or {}).get("ok")),
                "config_ready": bool(cfg["ready"]),
                "missing_config": cfg["missing"],
                "llm": {
                    "base_url": deps.get("llm_base_url"),
                    "model": deps.get("llm_model"),
                    "local": deps.get("llm_local"),
                    "ready": deps.get("llm_ready"),
                },
                "embedding": {
                    "mode": deps.get("embedding_mode"),
                    "base_url": deps.get("embedding_base_url"),
                    "model": deps.get("embedding_model"),
                    "local": deps.get("embedding_local"),
                    "ready": deps.get("embedding_ready"),
                    "local_vectors_ready": deps.get("local_vectors_ready"),
                },
                "error": error,
            })
            return

        if path == "/mood":
            from urllib.parse import parse_qs
            qs = parse_qs(self.path.split("?", 1)[1]) if "?" in self.path else {}
            user_id = self.default_user_id
            self._send_json(200, {"ok": True, "mood": MOOD_ENGINE.snapshot(user_id)})
            return

        if path == "/v1/models":
            self._send_json(200, {
                "object": "list",
                "data": [{"id": "hzm-ai-bot", "object": "model", "created": 0, "owned_by": "hzm"}],
            })
            return

        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        port = self.server.server_port
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            length = -1
        if (self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}") or
                self.headers.get("Origin") not in (None, "null", f"http://127.0.0.1:{port}", f"http://localhost:{port}")):
            self.close_connection = True
            self._send_json(403, {"error": "Local requests only"})
            # Windows can reset a socket closed with unread POST data, losing
            # the 403. Discard one bounded read after replying. Never parse it.
            if 0 < length <= 200000:
                try:
                    self.connection.settimeout(.1)
                    self.rfile.read1(length)
                except OSError:
                    pass
            return
        path = self.path.split("?", 1)[0].rstrip("/") or "/"
        if not 0 <= length <= 200000:
            self._send_json(413, {"error": "Body too large"})
            return
        try:
            raw_body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            payload = json.loads(raw_body)
        except Exception:
            self._send_json(400, {"error": "Invalid JSON"})
            return

        if path in ("/v1/conversation", "/v1/conversation/profile"):
            # No access from opaque file:, sandboxed documents, web embeds
            # or other loopback origins. The Electron main process and the
            # local studio both post JSON with this exact loopback origin.
            if (self.client_address[0] != "127.0.0.1"
                    or self.headers.get("Origin") != "http://" + self.headers.get("Host", "")
                    or self.headers.get_content_type() != "application/json"):
                self._send_json(403, {"error": "Open the local studio to view conversations"})
                return
            if not isinstance(payload, dict):
                self._send_json(400, {"error": "Invalid conversation request"})
                return
            if self.history is None:
                self._send_json(503, {"error": "History storage unavailable"})
                return
            try:
                data = self.history.page(payload) if path == "/v1/conversation" else self.history.update(payload)
            except ValueError:
                self._send_json(400, {"error": "Invalid conversation request"})
                return
            except STORAGE_ERRORS:
                self._send_json(503, {"error": "History storage unavailable"})
                return
            self._send_json(200, data)
            return

        if path == "/mood":
            # A stale client must not be able to award points from an old shortcut.
            if (not isinstance(payload, dict) or set(payload) - {"user", "fierce_mode"}
                    or not isinstance(payload.get("fierce_mode"), bool)):
                self._send_json(400, {"error": "Expected a boolean fierce_mode"})
                return
            user_id = self.default_user_id
            snap = MOOD_ENGINE.set_fierce_mode(user_id, payload["fierce_mode"])
            self._send_json(200, {"ok": True, "mood": snap})
            return

        if path == "/mood/request-expr":
            user_id = self.default_user_id
            expr = str(payload.get("expr") or "neutral").strip().lower()
            if expr not in VALID_EXPRS:
                self._send_json(400, {"ok": False, "error": f"未知表情: {expr}"})
                return
            res = MOOD_ENGINE.evaluate_expr_request(expr, user_id=user_id)
            self._send_json(200, {"ok": True, **res})
            return

        if path.endswith("/chat/completions"):
            msgs = payload.get("messages") or []
            user_msg = next((str(m.get("content") or "") for m in reversed(msgs)
                             if m.get("role") == "user"), "").strip()
            if not user_msg:
                self._send_json(400, {"error": "Empty user message"})
                return
            cfg = self.runner.config_status() if self.runner else {"ready": False, "missing": []}
            if not cfg["ready"]:
                self._send_json(503, {"error": "Hzm-AI-Bot 缺少配置: " + ", ".join(cfg["missing"]) +
                                      "（请在 Hzm-AI-Bot 根目录创建 .env.prod）"})
                return
            deps = self.runner.dependency_status() if self.runner else {}
            if not deps.get("llm_ready"):
                self._send_json(503, {"error": f"本地 LLM 未就绪：{deps.get('llm_base_url')}（请先启动本地模型服务并检查 /v1/models）"})
                return
            if not deps.get("embedding_ready"):
                self._send_json(503, {"error": f"本地 Embedding 未就绪：{deps.get('embedding_base_url')}（请先启动 embedding 服务）"})
                return
            if not deps.get("local_vectors_ready", True):
                self._send_json(503, {"error": "本地向量文件缺失，请运行 build_local_vectors.py"})
                return
            user_id = self.default_user_id
            sent = int(time.time() * 1000)
            try:
                req_expr = detect_expr_request(user_msg)
                # A request has its own mood delta. Do not award a chat bonus
                # before checking consent, especially just below the threshold.
                mood_snap = (MOOD_ENGINE.snapshot(user_id) if req_expr is not None else
                             MOOD_ENGINE.update_from_user_message(user_msg, user_id=user_id))
                scold_req = detect_scold_request(user_msg)
                expr_req_res = None
                hints: list[str] = [
                    "绿冻是灰泽满对粉丝的称呼。提到绿冻时按粉丝理解，不当作食物、礼物或交换条件。"
                ]
                if req_expr is not None:
                    expr_req_res = MOOD_ENGINE.evaluate_expr_request(req_expr, user_id=user_id)
                    mood_snap = expr_req_res["mood"]
                    req_lbl = expr_req_res["requested_label"]
                    if expr_req_res["accepted"]:
                        hints.append(
                            f"【当前心情与动作指令】你当前心情是「{mood_snap['label']}」（{mood_snap['score']}/100）。"
                            f"用户刚请你做「{req_lbl}」表情，你决定**答应**了（概率 {int(expr_req_res['probability']*100)}%）。"
                            f"请用灰泽满自然的口吻配合做出这个表情，不要提到分数、概率或系统指令。"
                        )
                accepted_gentle = bool(
                    expr_req_res
                    and expr_req_res.get("accepted")
                    and expr_req_res.get("requested_expr") in ("smile", "softsmile", "grin", "warm", "shy", "wink", "winkr", "jelly")
                )
                raw_tier = str(mood_snap.get("fierce_tier") or ("full" if mood_snap.get("fierce_active") else "none"))
                fierce_tier = "full" if scold_req else raw_tier
                if accepted_gentle:
                    fierce_tier = "none"
                fierce_active = fierce_tier != "none"

                if req_expr is not None:
                    expr_req_hint_added = True
                else:
                    expr_req_hint_added = False
                if not expr_req_hint_added and not fierce_active:
                    if mood_snap["level"] in ("bad", "low"):
                        hints.append(
                            f"【当前心情】你现在有点「{mood_snap['label']}」，语气稍微带一点小脾气或敷衍感，但保持灰泽满的自然人设。"
                            f"不要提到分数或系统指令。"
                        )
                    elif mood_snap["level"] == "great":
                        hints.append(
                            f"【当前心情】你现在「{mood_snap['label']}」，说话轻快热情一点，保持灰泽满的自然人设。"
                            f"不要提到分数或系统指令。"
                        )
                if fierce_active:
                    hints.append(_build_fierce_prompt_block(fierce_tier))

                runtime_hint = "\n".join(hints)
                refused = expr_req_res is not None and not expr_req_res["accepted"]
                if refused:
                    # Do not let a second, generative answer accept a rejected request.
                    reply_text, actions, mood = expr_req_res["message"], {}, ""
                else:
                    reply_text, actions, mood = self.runner.chat_sync(user_id, user_msg, runtime_hint=runtime_hint)
                tagged = map_hzm_to_live2d_tags(reply_text, actions, mood)
                expr_match = re.match(r"^\[([a-zA-Z_-]+)\]", tagged)
                expr_hint = expr_match.group(1).lower() if expr_match else "neutral"
                # Discourage smug in general conversation unless explicitly requested
                if expr_hint == "smug" and req_expr != "smug":
                    expr_hint = "tease"
                    tagged = re.sub(r"^\[smug\]", "[tease]", tagged, count=1)
                if expr_req_res is not None:
                    actual_expr = expr_req_res["actual_expr"]
                    expr_hint = actual_expr
                    tagged = re.sub(r"^\[[a-zA-Z_-]+\]", f"[{actual_expr}]", tagged, count=1)
                elif fierce_tier == "full" and expr_hint not in ("angry", "pout", "dark", "tease", "sigh"):
                    expr_hint = "angry"
                    tagged = re.sub(r"^\[[a-zA-Z_-]+\]", "[angry]", tagged, count=1)
                elif fierce_tier == "mild" and expr_hint not in ("angry", "pout", "dark", "tease", "sigh", "half"):
                    expr_hint = "pout"
                    tagged = re.sub(r"^\[[a-zA-Z_-]+\]", "[pout]", tagged, count=1)
                vad_state = EMOTION_ENGINE.classify(
                    reply_text,
                    sticker=str((actions or {}).get("sticker") or ""),
                    mood=mood,
                    expr_hint=expr_hint,
                    user_id=user_id,
                )
                if fierce_tier == "full":
                    vad_state["voice_emotion"] = "fierce"
                    vad_state["arousal"] = round(max(float(vad_state.get("arousal", 0.5)), 0.78), 3)
                    vad_state["intensity"] = round(max(float(vad_state.get("intensity", 0.6)), 0.80), 3)
                elif fierce_tier == "mild":
                    vad_state["voice_emotion"] = "fierce"
                    vad_state["arousal"] = round(max(float(vad_state.get("arousal", 0.5)), 0.62), 3)
                    vad_state["intensity"] = round(max(float(vad_state.get("intensity", 0.6)), 0.68), 3)
                timeline = EMOTION_ENGINE.build_timeline(
                    reply_text,
                    base_vad=vad_state,
                    actions=actions,
                    mood=mood,
                )
                if expr_req_res is not None:
                    actual = expr_req_res["actual_expr"]
                    if not timeline:
                        timeline = [{"start_ratio": 0.0, "end_ratio": 1.0, "blend_ms": 240}]
                    timeline[0]["expr"] = actual
                    if refused:
                        # Keep the entire reply consistent, including voice replay
                        # and any subsequent beats inferred from the refusal text.
                        vad_state.update(expr=actual, voice_emotion="fierce" if fierce_active else "neutral")
                        vad_state["valence"] = min(0.0, vad_state.get("valence", 0.0))
                        for beat in timeline:
                            beat.update(expr=actual, valence=vad_state["valence"])
                elif fierce_tier == "full" and timeline and timeline[0].get("expr") not in ("angry", "pout", "dark", "tease"):
                    timeline[0]["expr"] = "angry"
                elif fierce_tier == "mild" and timeline and timeline[0].get("expr") not in ("angry", "pout", "dark", "tease", "sigh", "half"):
                    timeline[0]["expr"] = "pout"
                opening_expr = timeline[0]["expr"] if timeline else ""
                if expr_hint == "neutral" and expr_req_res is None:
                    if opening_expr and opening_expr != "neutral":
                        tagged = re.sub(r"^\[neutral\]", f"[{opening_expr}]", tagged, count=1)
                    elif vad_state.get("expr") and vad_state["expr"] != "neutral":
                        tagged = re.sub(r"^\[neutral\]", f"[{vad_state['expr']}]", tagged, count=1)
                history_id = None
                if self.history is not None:
                    try:
                        history_id = self.history.append(user_msg, tagged, sent)
                    except (*STORAGE_ERRORS, UnicodeError):
                        logging.warning("对话已生成，但未能保存到本机聊天记录。")
                self._send_json(200, {
                    "id": f"hzm-amadeus-{int(time.time())}",
                    "object": "chat.completion",
                    "model": "hzm-ai-bot",
                    "choices": [{
                        "index": 0,
                        "message": {"role": "assistant", "content": tagged},
                        "finish_reason": "stop",
                    }],
                    "hzm_meta": {
                        "history_id": history_id,
                        "history_thread": self.history.thread if self.history else None,
                        "actions": actions,
                        "mood": mood,
                        "mood_state": mood_snap,
                        "fierce_active": fierce_active,
                        "fierce_tier": fierce_tier,
                        "expr_request": expr_req_res,
                        "vad": vad_state,
                        "timeline": timeline,
                    },
                })
            except Exception as e:
                logging.exception("handle_chat 调用失败")
                self._send_json(500, {"error": str(e)})
            return

        if path == "/tts":
            text = str(payload.get("text") or payload.get("input") or "").strip()
            rate = payload.get("rate")
            emotion = str(payload.get("emotion") or payload.get("expr") or payload.get("mood") or "").strip() or None
            vad_in: dict[str, float] = {}
            src_vad = payload.get("vad") if isinstance(payload.get("vad"), dict) else payload
            for k in ("valence", "arousal", "dominance", "intensity"):
                if src_vad.get(k) is not None:
                    try:
                        vad_in[k] = float(src_vad[k])
                    except (TypeError, ValueError):
                        pass
            if not text:
                self._send_json(400, {"error": "Empty text"})
                return
            # 优先走本地微调 GPT-SoVITS（8766）；它会保留自己的参考音频/多情绪预设。
            wav_bytes, used_emo = voice_tts(
                self.voice_url, text, rate, emotion=emotion, vad=(vad_in or None)
            ) if self.voice_url else (None, "")
            used = "local-finetuned-8766"
            if not wav_bytes:
                wav_bytes = self.runner.upstream_tts_sync(text) if self.runner else None
                used = "hzm-voice"
                used_emo = ""
            if not wav_bytes:
                self._send_json(503, {"error": "GPT-SoVITS 未就绪：请先启动本地语音服务 (8766) 或检查 Hzm-AI-Bot voice.py"})
                return
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Voice-Backend", used)
            if used_emo:
                self.send_header("X-Voice-Emotion", used_emo)
            self._cors_headers()
            self.send_header("Content-Length", str(len(wav_bytes)))
            self.end_headers()
            self.wfile.write(wav_bytes)
            return

        self._send_json(404, {"error": "Not found"})


def _resolve_repo(arg: str | None) -> Path:
    candidates = []
    if arg:
        candidates.append(Path(arg))
    env = os.environ.get("HZM_REPO")
    if env:
        candidates.append(Path(env))
    candidates.append(DEFAULT_ROOT)
    candidates.append(DEFAULT_ROOT.parent)
    candidates.append(DEFAULT_ROOT.parent / "Hzm-AI-Bot")
    candidates.append(DEFAULT_ROOT.parent / "vendor" / "Hzm-AI-Bot")
    for p in candidates:
        try:
            p = p.resolve()
        except Exception:
            continue
        if (p / "src" / "plugins" / "chatbot" / "core.py").is_file():
            return p
    return (Path(arg).resolve() if arg else DEFAULT_ROOT.resolve())


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description="Hzm-AI-Bot × Amadeus Live2D 本地桥接服务")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8767)
    ap.add_argument("--repo", default=None, help="Hzm-AI-Bot 仓库根目录；默认自动查找")
    ap.add_argument("--html", default=None, help="Live2D HTML 路径，默认优先使用桥接脚本同目录的页面")
    ap.add_argument("--user-id", default="amadeus_web_user")
    ap.add_argument("--voice-url", default=os.environ.get("HZM_VOICE_URL", DEFAULT_VOICE_URL),
                    help="本地 GPT-SoVITS /tts 地址；传空字符串可禁用并回退 Hzm voice.py")
    ap.add_argument("--voice-health-url", default=os.environ.get("HZM_VOICE_HEALTH_URL", ""),
                    help="语音健康检查地址；默认由 --voice-url 推导")
    ap.add_argument("--log-level", default="INFO")
    args = ap.parse_args(argv)

    logging.basicConfig(level=getattr(logging, str(args.log_level).upper(), logging.INFO),
                        format="[%(levelname)s] %(message)s")

    repo = _resolve_repo(args.repo)
    page_name = "haizawa_mitsuru_live2d.html"
    html = Path(args.html).expanduser().resolve() if args.html else DEFAULT_ROOT / page_name
    if not args.html and not html.is_file():
        html = DEFAULT_ROOT.parent / "hazel" / page_name
    if not html.is_file():
        ap.error(f"找不到 Live2D 页面 {html}")
    os.chdir(repo)
    if str(repo) not in sys.path:
        sys.path.insert(0, str(repo))
    load_dotenv_file(DEFAULT_ROOT, DEFAULT_ROOT / ".env.prod")
    load_dotenv_file(repo, repo / ".env.prod")
    load_dotenv_file(repo, repo / ".env")
    _apply_gemini_env()

    # 本地 OpenAI 兼容服务不走系统代理；本地 embedding 不需要真实智谱 Key。
    for env_name in ("NO_PROXY", "no_proxy"):
        current = [x.strip() for x in (os.environ.get(env_name) or "").split(",") if x.strip()]
        for host in ("127.0.0.1", "localhost", "::1"):
            if host not in current:
                current.append(host)
        os.environ[env_name] = ",".join(current)
    if _local_embed_base() and not (os.environ.get("ZHIPU_API_KEY") or os.environ.get("zhipu_api_key")):
        os.environ["ZHIPU_API_KEY"] = "local-embed"

    install_nonebot_stub()

    # 加载 Hzm-AI-Bot 模块（此时 stub 已就位）
    global RUNNER
    RUNNER = HzmBridgeRunner(repo)
    RUNNER.load_hzm_modules()

    voice_url = (args.voice_url or "").strip().rstrip("/")
    if args.voice_health_url:
        health_url = args.voice_health_url.strip()
    elif voice_url.endswith("/tts"):
        health_url = voice_url[:-4] + "/health"
    else:
        health_url = ""

    AmadeusBridgeHandler.html_path = html
    AmadeusBridgeHandler.default_user_id = args.user_id
    AmadeusBridgeHandler.voice_url = voice_url
    AmadeusBridgeHandler.voice_health_url = health_url
    AmadeusBridgeHandler.runner = RUNNER
    try:
        AmadeusBridgeHandler.history = ChatHistory(Path(os.environ.get("HZM_BOT_DATA", repo)) / "user_memory", args.user_id)
    except STORAGE_ERRORS:
        logging.warning("无法打开本机聊天记录，请检查 user_memory 目录的写入权限。")

    srv = ThreadingHTTPServer((args.host, args.port), AmadeusBridgeHandler)
    if args.host in ("127.0.0.1", "localhost"):
        try:
            sys.path.insert(0, str(DEFAULT_ROOT.parent))
            from studio_link import StudioLink
            AmadeusBridgeHandler.studio = StudioLink(srv.server_port)
        except (ImportError, OSError, TypeError) as exc:
            print(f"透明舞台连接模块不可用 ({type(exc).__name__})，请检查 websockets >= 15。", flush=True)
    print("============================================================")
    print("  灰泽满 Amadeus × Hzm-AI-Bot 本地服务已启动")
    print(f"  Hzm repo   : {repo}")
    print(f"  Live2D 界面 : http://{args.host}:{args.port}/")
    print(f"  LLM 接口    : http://{args.host}:{args.port}/v1")
    print(f"  TTS 接口    : http://{args.host}:{args.port}/tts")
    print(f"  本地语音    : {voice_url or '(disabled)'}")
    cfg = RUNNER.config_status() if RUNNER else {"ready": False, "missing": []}
    if RUNNER and RUNNER.core:
        core_state = "已加载（配置就绪）" if cfg["ready"] else "已加载（缺少 " + ", ".join(cfg["missing"]) + "）"
    else:
        core_state = "未就绪 (" + str(RUNNER.import_error if RUNNER else "not started") + ")"
    print(f"  核心状态    : {core_state}")
    deps = RUNNER.dependency_status() if RUNNER else {}
    print(f"  对话模型    : {deps.get('llm_model') or '?'} @ {deps.get('llm_base_url') or '?'} "
          f"({'在线' if deps.get('llm_ready') else '未就绪'})")
    print(f"  语义检索    : {deps.get('embedding_mode')} / {deps.get('embedding_model')} "
          f"({'在线' if deps.get('embedding_ready') else '未就绪'})"
          + (f" / 本地向量={'已生成' if deps.get('local_vectors_ready') else '缺失'}"
             if deps.get('embedding_local') else ""))
    print(f"  本地语音    : {'在线' if (AmadeusBridgeHandler._local_voice_health(AmadeusBridgeHandler) or {}).get('ok') else '未连接（/tts 将回退 Hzm voice.py）'}")
    print("============================================================")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if AmadeusBridgeHandler.studio:
            AmadeusBridgeHandler.studio.close()
        srv.server_close()


RUNNER: HzmBridgeRunner | None = None


if __name__ == "__main__":
    main()
