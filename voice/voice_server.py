# -*- coding: utf-8 -*-
"""Local voice bridge for the Hazel Live2D page.

GPT-SoVITS v5Dev, Midpoint RK2 with 8 steps. See model/sovits_info.json.
Run with the GPT-SoVITS venv:
  python voice/voice_server.py
The server binds to 127.0.0.1:8766:
  GET  /health
  POST /tts  {text|input, rate?} -> audio/wav
"""
import argparse, asyncio, hashlib, io, json, os, re, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if __package__:
    from .natural_voice import MODEL_ID, MODEL_LABEL, choose_route, load_references
else:
    from natural_voice import MODEL_ID, MODEL_LABEL, choose_route, load_references

HERE = Path(__file__).resolve().parent
CACHE_DIR = HERE / "cache"

AMADEUS_TOOLS = HERE
SOVITS_REPO = Path(os.environ.get("HZM_GSV_ROOT", HERE.parent / "local" / "GPT-SoVITS")).resolve()
V5_TRIAL_DIR = HERE
REF_AUDIO = HERE / "model" / "hazel_ref.wav"
REF_TEXT = "上班唯一工作内容就是AI聊天，然后把老板的话转发给他吧。"
LABEL = "AI-generated synthetic voice; not a real recording of the speaker"
DEFAULT_MODEL_LABEL = "灰泽满 GPT-SoVITS v5Dev · 纯干声原生表达版 (Midpoint8)"
V2_POSTPROCESS_ID = "hazel_v2_clarity_1"
V2_POSTPROCESS = {
    "type": "equalizer",
    "high_shelf": {"gain_db": -8.0, "freq_hz": 8000.0, "q": 0.707},
    "presence": {"gain_db": 1.8, "freq_hz": 3000.0, "q": 0.95},
}
V5DEV_POSTPROCESS_ID = "hazel_v5dev_mid8_studio_pure_v2_native_8"
V5DEV_POSTPROCESS = {
    "type": "studio_pure_v2",
    "profile": "studio_pure_v2",
    "sample_rate": 48000,
    "desc": "Native expressive dry-trained GPT-SoVITS v5Dev (zero artificial pitch warping) + BS-RoFormer dry emotion refs + DeepFilterNet3 (post_filter=False, atten_lim_db=14) + 100% zero-phase sosfiltfilt EQ + compress FIRST + dynamic HF de-breather + deep 28 ms expander + active-speech norm (-19.5 dBFS)",
}
V5TURBO_POSTPROCESS_ID = "hazel_v5turbo_studio_df3_20_1"
V5TURBO_POSTPROCESS = {
    "type": "studio_df3_20",
    "profile": "studio_df3_20",
    "sample_rate": 48000,
    "desc": "DeepFilterNet3 48 kHz (atten_lim_db=20.0) + 80Hz HPF + -2.0dB@6.5k + 14.5k LPF + soft downward expander (-38dB/-24dB/3:1) + gentle 2:1 compressor",
}
CUDA_UNUSED_CACHE_LIMIT = 512 * 1024 * 1024

STATE = {
    "engine": None, "device": "cuda", "version": "v5dev", "lock": threading.Lock(),
    "ref_audio": str(REF_AUDIO), "sample_rate": 48000, "info": {}, "label": DEFAULT_MODEL_LABEL,
    "load_seconds": 0.0, "postprocess_id": V5DEV_POSTPROCESS_ID, "postprocess": V5DEV_POSTPROCESS,
    "voice_model_header": "hazel-gpt-sovits-v5dev-mid8-studio-pure-v2",
    "text_split_method": "cut0", "fragment_interval": 0.12, "seed": 42,
    "sample_steps": 8, "cfg_rate": 1.30, "cfg_stop_t": 0.85, "noise_temp": 0.80, "ode_solver": "midpoint",
    "batch_cfg": True, "backend": None, "model_name": None,
    "emotion_default": "neutral", "emotion_expr_map": {}, "emotion_presets": {},
}


def load_emotion_config(model_dir):
    p = model_dir / "emotion_refs.json"
    if not p.is_file():
        return "neutral", {}, {}
    try:
        raw = json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return "neutral", {}, {}
    default_key = str(raw.get("default") or "neutral").strip().lower()
    expr_map = {str(k).strip().lower(): str(v).strip().lower() for k, v in (raw.get("expr_map") or {}).items()}
    presets = {}
    for k, v in (raw.get("presets") or {}).items():
        key = str(k).strip().lower()
        ref_path = _resolve_weight(v.get("file"), model_dir)
        ref_text = str(v.get("text") or "").strip()
        if ref_path is not None and ref_path.is_file() and ref_text:
            presets[key] = {
                "path": ref_path,
                "text": ref_text,
                "label": str(v.get("label") or key),
                "speed_mult": float(v.get("speed_mult", 1.0)),
                "temperature": float(v.get("temperature", 0.90)),
                "top_k": int(v.get("top_k", 18)),
                "top_p": float(v.get("top_p", 0.92)),
                "fragment_interval": float(v.get("fragment_interval", 0.15)),
                "cfg_rate": float(v.get("cfg_rate", STATE["cfg_rate"])),
            }
    if default_key not in presets and presets:
        default_key = next(iter(presets))
    return default_key, expr_map, presets


def resolve_emotion(text, requested=None):
    presets = STATE.get("emotion_presets") or {}
    if not presets:
        return "neutral"
    default_key = STATE.get("emotion_default", "neutral")
    expr_map = STATE.get("emotion_expr_map") or {}
    req = str(requested or "").strip().lower()
    mapped = req if req in presets else expr_map.get(req, "")
    if mapped in presets and mapped != "neutral":
        return mapped
    # Text fallback when requested emotion is empty or neutral
    t = str(text or "")
    if re.search(r"(活了|(?<![a-zA-Z])sm(?![a-zA-Z])|wqndyd|iceb|艾斯比|有病|神经|气死|赶紧滚|闭嘴|闹麻|真服了|怎么这么区)", t, re.IGNORECASE):
        if "fierce" in presets:
            return "fierce"
    if re.search(r"[！!]|(哈哈|嘻嘻|嘿嘿|好耶|太好了|开心|超喜欢|真棒|哇)", t):
        if "happy" in presets:
            return "happy"
    if re.search(r"(哼|讨厌|笨蛋|才不是|气死|过分|哎呀|切|嘴硬|不要啦)", t):
        if "playful" in presets:
            return "playful"
    if re.search(r"[？?]|(什么|怎么|为什么|真的吗|真的假的|难道|不会吧|诶|吗$|么$|呢$)", t):
        if "curious" in presets:
            return "curious"
    if re.search(r"(呜呜|委屈|难过|好困|好累|累了|叹气|算了|唉|睡了|晚安好累)", t):
        if "soft_low" in presets:
            return "soft_low"
    if re.search(r"(谢谢|晚安|辛苦|慢慢|没关系|没事|温柔|乖|抱抱|放松)", t):
        if "gentle" in presets:
            return "gentle"
    return mapped if mapped in presets else default_key


def enhance_tts_prosody(text, emotion_key):
    """Apply TTS-only punctuation nudges so endings carry natural pitch contour."""
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    if not t:
        return t
    # Normalize internet slang abbreviations for TTS speech ONLY (UI chat text stays unchanged).
    t = re.sub(r"(?i)\bwqndyd\b", "我去你大爷的", t)
    t = re.sub(r"(?i)\biceb\b", "艾斯比", t)
    t = re.sub(r"(?i)(?<![a-zA-Z])sm(?![a-zA-Z])", "艾斯艾姆", t)
    # Convert tildes conservatively so GPT doesn't flatten or slur them.
    if re.search(r"(吗|么|呢|啥|谁|哪)[~～]+$", t):
        t = re.sub(r"[~～]+$", "？", t)
    elif emotion_key in ("happy", "playful", "fierce"):
        t = re.sub(r"[~～]+", "！", t)
    else:
        t = re.sub(r"[~～]+", "，", t).rstrip("，")
    if emotion_key == "fierce":
        t = re.sub(r"(有病吧|活了吧|怎么这么区)[，,]", r"\1？", t)
        t = re.sub(r"(闹麻了|真服了|气死了|气死灰泽满了|神经啊)[，,]", r"\1！", t)
        if re.search(r"(吗|么|呢|吧|啊|啥|谁|哪)。$", t):
            t = t[:-1] + "？"
        elif t.endswith("。"):
            t = t[:-1] + "！"
        elif t and t[-1] not in "。！？!?…":
            t += "？" if re.search(r"(吗|么|呢|吧|啊|啥|谁|哪|对不对|好不好|是不是)$", t) else "！"
    else:
        if re.search(r"(吗|么|呢|啥|谁|哪|对不对|好不好|是不是|真的吗|真的假的)。$", t):
            t = t[:-1] + "？"
        elif emotion_key == "curious" and t.endswith("。"):
            t = t[:-1] + "？"
        elif t and t[-1] not in "。！？!?…":
            if emotion_key == "curious" or re.search(r"(吗|么|呢|啥|谁|哪|对不对|好不好|是不是)$", t):
                t += "？"
            elif emotion_key in ("happy", "playful"):
                t += "！"
            else:
                t += "。"
    return t


_TTS_AUDIBLE_RE = re.compile(r"[\u4e00-\u9fffA-Za-z0-9]")


def _tts_aud_len(s: str) -> int:
    return len(_TTS_AUDIBLE_RE.findall(s))


def segment_balanced_tts(text: str, max_chars: int = 24) -> str:
    """Group short fragments and split only overly long sentences so speaking rate stays balanced."""
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    if not t:
        return t
    # Replace stalling ellipses with crisp comma/period pauses to cut breathy drags.
    t = re.sub(r"(……+|\.{3,}|…+)(?=\s*$|[\s」”』’）\)]*$)", "。", t)
    t = re.sub(r"(……+|\.{3,}|…+)", "，", t)
    t = re.sub(r"[，,]{2,}", "，", t)
    t = re.sub(r"，([。！？!?；;])", r"\1", t)
    # 1. Split on strong sentence breaks keeping punctuation attached.
    raw_sents = [s.strip() for s in re.split(r"(?<=[。！？!?；;\n])", t) if s and s.strip()]
    pieces = []
    for sent in raw_sents:
        if _tts_aud_len(sent) > max_chars:
            # Split once at the comma closest to the midpoint if both halves >= 7 audible chars.
            commas = [m.end() for m in re.finditer(r"[，,、：:]", sent)]
            mid = len(sent) / 2.0
            best = None
            best_dist = 1e9
            for pos in commas:
                left, right = sent[:pos].strip(), sent[pos:].strip()
                if _tts_aud_len(left) >= 7 and _tts_aud_len(right) >= 7:
                    d = abs(pos - mid)
                    if d < best_dist:
                        best_dist = d
                        best = (left, right)
            if best:
                pieces.extend([best[0], best[1]])
            else:
                pieces.append(sent)
        else:
            pieces.append(sent)
    # 2. Merge tiny clauses (< 7 audible chars) with neighbor when combined <= 28 audible chars.
    merged = []
    for p in pieces:
        if not merged:
            merged.append(p)
            continue
        prev_len = _tts_aud_len(merged[-1])
        cur_len = _tts_aud_len(p)
        if (cur_len < 7 or prev_len < 7) and (prev_len + cur_len <= 28):
            merged[-1] = merged[-1] + p
        else:
            merged.append(p)
    # Handle trailing tiny piece if still < 6 chars and mergeable up to 32 chars
    if len(merged) >= 2 and _tts_aud_len(merged[-1]) < 6 and (_tts_aud_len(merged[-2]) + _tts_aud_len(merged[-1]) <= 32):
        tail = merged.pop()
        merged[-1] += tail
    return "\n".join(x for x in merged if _tts_aud_len(x) > 0) or t


def read_info():
    p = HERE / "model" / "sovits_info.json"
    if p.is_file():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def _resolve_weight(path_str, model_dir):
    if not path_str:
        return None
    p = Path(path_str)
    return p if p.is_absolute() else (model_dir / p)


def reuse_cuda_buffers(engine):
    """Keep a bounded pool of CUDA scratch buffers between serial requests."""
    import torch

    pipeline = engine._tts
    release_buffers = pipeline.empty_cache

    def release_excess_buffers():
        error = sys.exc_info()[0]
        unused = torch.cuda.memory_reserved() - torch.cuda.memory_allocated()
        if error not in (None, GeneratorExit) or unused > CUDA_UNUSED_CACHE_LIMIT:
            release_buffers()

    pipeline.empty_cache = release_excess_buffers


def load_engine(args):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not REF_AUDIO.is_file():
        raise FileNotFoundError(f"Reference audio missing: {REF_AUDIO}")
    info = read_info()
    model_dir = HERE / "model"
    t0 = time.time()

    if args.version in ("v5dev", "v5turbo"):
        natural = args.version == "v5dev" and getattr(args, "profile", "classic") == "natural"
        if not V5_TRIAL_DIR.is_dir():
            raise FileNotFoundError(f"v5_trial dir missing: {V5_TRIAL_DIR}")
        if args.version == "v5dev":
            gpt_weights = _resolve_weight(info.get("gpt_weights"), model_dir)
            vits_weights = _resolve_weight(info.get("vits_weights"), model_dir)
            batch_cfg = bool(info.get("batch_cfg", True))
            sample_steps = int(info.get("sample_steps", 8))
            cfg_rate = float(info.get("cfg_rate", 1.30))
            cfg_stop_t = float(info["cfg_stop_t"]) if info.get("cfg_stop_t") is not None else 0.85
            noise_temp = float(info.get("noise_temp", 0.80))
            ode_solver = info.get("ode_solver") or "midpoint"
            post_profile = info.get("postprocess_profile") or "studio_pure_v2"
            post_id = V5DEV_POSTPROCESS_ID
            post_meta = V5DEV_POSTPROCESS
            label = info.get("model_label") or DEFAULT_MODEL_LABEL
            model_key = info.get("model_id") or "hazel-v5dev-e4-gptdeep-e8-mid8-studio-pure-v2"
            backend_str = info.get("backend") or "gpt-sovits-v5dev"
            model_name_str = info.get("model_name") or "GPT-SoVITS v5Dev Midpoint8"
            header_str = "hazel-gpt-sovits-v5dev-mid8-studio-pure-v2"
            if natural:
                post_profile = "dialogue_plus"
                post_id = "hazel-dialogue-plus-1"
                post_meta = {"type": post_profile, "profile": post_profile, "sample_rate": 48000}
                model_key = MODEL_ID
                label = MODEL_LABEL
                header_str = "hazel-gpt-sovits-v5dev-natural-s164"
                backend_str = "GPT-SoVITS v5Dev clean2 + expressive e6 + s164, Midpoint8, dialogue_plus"
                model_name_str = "GPT-SoVITS v5Dev Natural s164"
                # Classic listening scores and single-reference metadata do not describe this profile.
                info = {**info, "reference_source": "灰泽满自然对话短句微调",
                        "phase2_metrics": None, "speaker_similarity": None}
        else:
            gpt_weights = _resolve_weight(info.get("v5turbo_gpt_weights") or info.get("gpt_weights"), model_dir)
            vits_weights = _resolve_weight(info.get("v5turbo_vits_weights"), model_dir)
            batch_cfg = False
            sample_steps = 4
            cfg_rate = 0.0
            cfg_stop_t = None
            noise_temp = 0.875
            ode_solver = "euler"
            post_profile = info.get("v5turbo_postprocess_profile") or "studio_df3_20"
            post_id = V5TURBO_POSTPROCESS_ID
            post_meta = V5TURBO_POSTPROCESS
            label = "灰泽满 GPT-SoVITS v5Turbo · 录音室 DF3 降噪版（回退）"
            model_key = "hazel-v5turbo-cleanout-gptdeep-e8-studio-df3-20"
            backend_str = "GPT-SoVITS v5Turbo 4-step (rollback)"
            model_name_str = "GPT-SoVITS v5Turbo Cleanout + Deep GPT e8"
            header_str = "hazel-gpt-sovits-v5turbo-studio-df3-20"

        for w_label, p in (("GPT", gpt_weights), ("SoVITS", vits_weights)):
            if p is not None and not p.is_file():
                raise FileNotFoundError(f"{w_label} 权重不存在: {p}")
        split_method = info.get("text_split_method") or "cut5"
        frag_interval = float(info.get("fragment_interval", 0.16))

        os.environ["HF_HUB_OFFLINE"] = "1"
        if str(V5_TRIAL_DIR) not in sys.path:
            sys.path.insert(0, str(V5_TRIAL_DIR))
        from opt_v5_engine import load_opt_v5
        from studio_clean import purify_wav, shape_expressive_prosody
        import soundfile as sf

        emo_default, emo_expr_map, emo_presets = load_emotion_config(model_dir) if args.version == "v5dev" else ("neutral", {}, {})
        references = load_references(model_dir, emo_presets, (REF_AUDIO, REF_TEXT)) if natural else {}
        engine = load_opt_v5(
            variant=args.version,
            natural_voice=natural,
            gpt_weights=gpt_weights,
            vits_weights=vits_weights,
            force_version=args.version,
            enable_opt=True,
            batch_cfg=batch_cfg,
            sample_steps=sample_steps,
            cfg_rate=cfg_rate,
            cfg_stop_t=cfg_stop_t,
            ode_solver=ode_solver,
            sampling_override={
                "top_k": args.top_k,
                "top_p": args.top_p,
                "temperature": args.temperature,
                "repetition_penalty": 1.35,
                "seed": args.seed,
            },
            text_split_method=split_method,
        )
        # Warm up unique emotion reference slots so live switching has zero reload latency.
        if emo_presets:
            wy = wsr = None
            warmed_refs = set()
            for e_key, preset in emo_presets.items():
                route = choose_route("准备好了。", e_key, args.seed) if natural else None
                ref = references[route.prompt] if route else (preset["path"], preset["text"])
                tone = references["tone"] if route and route.use_tone else None
                r_key = (str(ref[0]), ref[1], tone)
                if r_key in warmed_refs:
                    continue
                warmed_refs.add(r_key)
                w_bytes, _ = engine(
                    "准备好了。",
                    reference=ref,
                    tone_reference=tone,
                    override_steps=sample_steps,
                    override_cfg=preset.get("cfg_rate", cfg_rate),
                    override_ode_solver=ode_solver,
                    override_cfg_stop=cfg_stop_t,
                    override_noise_temp=noise_temp,
                    override_batch_cfg=batch_cfg,
                    override_split=split_method,
                    override_fragment_interval=preset["fragment_interval"],
                    override_sampling={
                        "top_k": preset["top_k"],
                        "top_p": preset["top_p"],
                        "temperature": preset["temperature"],
                        "repetition_penalty": 1.32,
                        "seed": args.seed,
                    },
                    override_speed=preset["speed_mult"],
                    override_seed=args.seed,
                )
                wy, wsr = sf.read(io.BytesIO(w_bytes), dtype="float64")
            if wy is not None:
                _ = purify_wav(wy, wsr, post_profile)
        else:
            w_bytes, _ = engine(
                "准备好了。",
                override_steps=sample_steps,
                override_cfg=cfg_rate,
                override_ode_solver=ode_solver,
                override_cfg_stop=cfg_stop_t,
                override_batch_cfg=batch_cfg,
                override_split=split_method,
                override_fragment_interval=frag_interval,
                override_speed=1.0,
                override_seed=args.seed,
            )
            wy, wsr = sf.read(io.BytesIO(w_bytes), dtype="float64")
            _ = purify_wav(wy, wsr, post_profile)

        STATE.update({
            "engine": engine,
            "natural_refs": references,
            "voice_profile": "natural" if natural else "classic",
            "device": args.device,
            "version": args.version,
            "load_seconds": round(time.time() - t0, 2),
            "info": info,
            "label": label,
            "model_key": model_key,
            "backend": backend_str,
            "model_name": model_name_str,
            "gpt_weights": str(gpt_weights) if gpt_weights else None,
            "vits_weights": str(vits_weights) if vits_weights else None,
            "sample_rate": 48000,
            "sample_steps": sample_steps,
            "cfg_rate": cfg_rate,
            "cfg_stop_t": cfg_stop_t,
            "noise_temp": noise_temp,
            "ode_solver": ode_solver,
            "batch_cfg": batch_cfg,
            "postprocess_id": post_id,
            "postprocess": post_meta,
            "postprocess_profile": post_profile,
            "purify_fn": purify_wav,
            "prosody_fn": shape_expressive_prosody,
            "voice_model_header": header_str,
            "text_split_method": split_method,
            "fragment_interval": frag_interval,
            "seed": args.seed,
            "emotion_default": emo_default,
            "emotion_expr_map": emo_expr_map,
            "emotion_presets": emo_presets,
        })
        print(
            f"[voice] GPT-SoVITS {args.version} ready: solver={ode_solver} steps={sample_steps} "
            f"cfg={cfg_rate} stop={cfg_stop_t} batch_cfg={batch_cfg} split={split_method} "
            f"frag={frag_interval} post={post_profile} emotions={list(emo_presets.keys())} "
            f"sr=48000 load={STATE['load_seconds']}s",
            flush=True,
        )
        return

    # Rollback path: v2 / v2Pro / v2ProPlus
    if not (SOVITS_REPO / "GPT_SoVITS" / "TTS_infer_pack" / "TTS.py").is_file():
        raise FileNotFoundError(f"GPT-SoVITS repo missing: {SOVITS_REPO}")
    sys.path.insert(0, str(AMADEUS_TOOLS))
    from sovits_say import SovitsEngine
    gpt_name = info.get("v2_gpt_weights") or info.get("gpt_weights")
    vits_name = info.get("v2_vits_weights") or info.get("vits_weights")
    gpt_weights = _resolve_weight(gpt_name, model_dir)
    vits_weights = _resolve_weight(vits_name, model_dir)
    for label, p in (("GPT", gpt_weights), ("SoVITS", vits_weights)):
        if p is not None and not p.is_file():
            raise FileNotFoundError(f"{label} 权重不存在: {p}")
    engine = SovitsEngine(
        ref=str(REF_AUDIO), ref_text=REF_TEXT, ref_lang="zh", target_lang="zh",
        version=args.version, repo=str(SOVITS_REPO), device=args.device, is_half=(args.device == "cuda"),
        top_k=args.top_k, top_p=args.top_p, temperature=args.temperature,
        repetition_penalty=1.35, speed_factor=1.0, seed=args.seed, verbose=False,
        vits_weights=str(vits_weights) if vits_weights else None,
        gpt_weights=str(gpt_weights) if gpt_weights else None,
    )
    if engine.version == "v2" and engine.device == "cuda":
        reuse_cuda_buffers(engine)
    STATE.update({
        "engine": engine,
        "device": engine.device,
        "version": engine.version,
        "load_seconds": round(time.time() - t0, 2),
        "info": info,
        "label": "灰泽满 GPT-SoVITS v2 · 本地语音（回退）",
        "model_key": "hazel-ft-gpt-v3e4-sovits-e8-t085-clean",
        "backend": "gpt-sovits-" + engine.version,
        "model_name": "GPT-SoVITS " + engine.version,
        "gpt_weights": str(gpt_weights) if gpt_weights else None,
        "vits_weights": str(vits_weights) if vits_weights else None,
        "sample_rate": 32000,
        "postprocess_id": V2_POSTPROCESS_ID,
        "postprocess": V2_POSTPROCESS,
        "voice_model_header": "hazel-gpt-sovits-v2",
        "seed": args.seed,
    })
    print(f"[voice] GPT-SoVITS ready: version={engine.version} device={engine.device} load={STATE['load_seconds']}s", flush=True)


def speed_from_rate(rate):
    if rate is None:
        return 1.0
    s = str(rate).strip()
    m = re.fullmatch(r"([+-]?\d{1,3})%", s)
    if not m:
        return 1.0
    return max(0.7, min(1.4, 1.0 + int(m.group(1)) / 100.0))


def _eq_coefficients(band, sample_rate, *, shelf=False):
    import math

    amplitude = 10.0 ** (band["gain_db"] / 40.0)
    angle = 2.0 * math.pi * band["freq_hz"] / sample_rate
    cosine = math.cos(angle)
    alpha = math.sin(angle) / (2.0 * band["q"])
    if shelf:
        cross = 2.0 * math.sqrt(amplitude) * alpha
        plus = amplitude + 1.0
        minus = amplitude - 1.0
        numerator = (
            amplitude * (plus + minus * cosine + cross),
            -2.0 * amplitude * (minus + plus * cosine),
            amplitude * (plus + minus * cosine - cross),
        )
        denominator = (plus - minus * cosine + cross,
                       2.0 * (minus - plus * cosine), plus - minus * cosine - cross)
    else:
        numerator = (1.0 + alpha * amplitude, -2.0 * cosine, 1.0 - alpha * amplitude)
        denominator = (1.0 + alpha / amplitude, -2.0 * cosine, 1.0 - alpha / amplitude)
    scale = denominator[0]
    return [value / scale for value in numerator], [value / scale for value in denominator]


def clarity_filter(data):
    """Bring consonants forward and reduce upper-band hiss on the v2 voice."""
    import numpy as np
    import soundfile as sf
    from scipy.signal import lfilter

    audio, sample_rate = sf.read(io.BytesIO(data), dtype="float64")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    for key, shelf in (("high_shelf", True), ("presence", False)):
        band = V2_POSTPROCESS[key]
        if band["freq_hz"] < sample_rate / 2:
            b, a = _eq_coefficients(band, sample_rate, shelf=shelf)
            audio = lfilter(b, a, audio)
    peak = np.max(np.abs(audio), initial=0.0)
    if peak > 0.999:
        audio *= 0.999 / peak
    output = io.BytesIO()
    sf.write(output, audio, sample_rate, format="WAV", subtype="PCM_16")
    return output.getvalue()


def synth_wav(text, rate=None, emotion=None, vad=None):
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    if not text:
        raise ValueError("empty text")
    if len(text) > 400:
        raise ValueError("text too long (max 400 chars)")
    speed = speed_from_rate(rate)
    emo_presets = STATE.get("emotion_presets") or {}
    emo_key = resolve_emotion(text, emotion) if (STATE["version"] == "v5dev" and emo_presets) else "neutral"
    preset = emo_presets.get(emo_key) if emo_presets else None

    active_ref = preset["path"] if preset else REF_AUDIO
    active_ref_text = preset["text"] if preset else REF_TEXT
    base_speed = speed * (preset["speed_mult"] if preset else 1.0)
    base_temp = preset["temperature"] if preset else 0.82
    base_frag = preset["fragment_interval"] if preset else STATE["fragment_interval"]
    base_cfg = preset.get("cfg_rate", STATE["cfg_rate"]) if preset else STATE["cfg_rate"]
    vad_bucket = "none"
    if isinstance(vad, dict) and preset:
        try:
            arousal = max(0.0, min(1.0, float(vad.get("arousal", 0.5))))
            intensity = max(0.0, min(1.0, float(vad.get("intensity", 0.5))))
            delta = (arousal - 0.5) * intensity
            eff_speed = max(0.88, min(1.10, base_speed * (1.0 + 0.03 * delta)))
            eff_temp = max(0.74, min(0.85, base_temp + 0.025 * delta))
            eff_frag = max(0.08, min(0.15, base_frag - 0.015 * delta))
            eff_cfg = max(1.18, min(1.48, base_cfg + 0.06 * delta))
            vad_bucket = f"{round(arousal, 1):.1f}_{round(intensity, 1):.1f}"
        except (TypeError, ValueError):
            eff_speed = max(0.88, min(1.10, base_speed))
            eff_temp = base_temp
            eff_frag = base_frag
            eff_cfg = base_cfg
    else:
        eff_speed = max(0.88, min(1.10, base_speed))
        eff_temp = base_temp
        eff_frag = base_frag
        eff_cfg = base_cfg
    synth_text = enhance_tts_prosody(text, emo_key) if (STATE["version"] == "v5dev" and preset) else text
    if STATE["version"] == "v5dev":
        synth_text = segment_balanced_tts(synth_text)
    references = STATE.get("natural_refs")
    route = choose_route(text, emo_key, STATE["seed"]) if references else None
    tone = None
    if route:
        active_ref, active_ref_text = references[route.prompt]
        tone = references["tone"] if route.use_tone else None
        synth_text = route.prepare(synth_text)
    ref_hash = hashlib.sha1(active_ref.read_bytes()).hexdigest()[:12]
    if route:
        # Identical visible text can have different prompt, pacing or timbre settings.
        tone_hash = hashlib.sha256(tone[0].read_bytes()).hexdigest() if tone else None
        signature = [active_ref_text, tone_hash, route.seed, route.connected, eff_temp, eff_frag,
                     eff_speed, eff_cfg, preset["top_k"], preset["top_p"]]
        ref_hash += hashlib.sha256(json.dumps(signature).encode()).hexdigest()
    key = hashlib.sha1("|".join([
        synth_text, f"{eff_speed:.3f}", f"{eff_cfg:.2f}", STATE["version"], emo_key, vad_bucket, ref_hash,
        str(STATE.get("model_key", "base")), STATE.get("postprocess_id", V5DEV_POSTPROCESS_ID)
    ]).encode("utf-8")).hexdigest()
    cache = CACHE_DIR / f"reply_{key}.wav"
    if cache.is_file() and cache.stat().st_size > 2000:
        return cache.read_bytes(), {
            "cached": True, "key": key, "emotion": emo_key, "ref_name": active_ref.name,
        }

    if STATE["version"] in ("v5dev", "v5turbo"):
        import soundfile as sf
        utt_seed = STATE["seed"]
        override_sampling = (
            {
                "top_k": preset["top_k"],
                "top_p": preset["top_p"],
                "temperature": eff_temp,
                "repetition_penalty": 1.32,
                "seed": utt_seed,
            }
            if preset else None
        )
        if route:
            override_sampling = route.sampling(override_sampling)
            utt_seed = route.seed
        raw_wav, meta = STATE["engine"](
            synth_text,
            reference=(active_ref, active_ref_text) if preset else None,
            tone_reference=tone,
            override_steps=STATE["sample_steps"],
            override_cfg=eff_cfg,
            override_ode_solver=STATE["ode_solver"],
            override_cfg_stop=STATE["cfg_stop_t"],
            override_noise_temp=STATE.get("noise_temp", 0.80),
            override_batch_cfg=STATE["batch_cfg"],
            override_split=STATE["text_split_method"],
            override_fragment_interval=eff_frag,
            override_sampling=override_sampling,
            override_speed=eff_speed,
            override_seed=utt_seed,
        )
        audio, sr = sf.read(io.BytesIO(raw_wav), dtype="float64")
        clean = STATE["purify_fn"](audio, sr, STATE["postprocess_profile"])
        out = io.BytesIO()
        sf.write(out, clean, sr, format="WAV", subtype="PCM_16")
        data = out.getvalue()
        cache.write_bytes(data)
        return data, {
            "cached": False, "key": key, "emotion": emo_key, "ref_name": active_ref.name,
            "seconds": meta.get("audio_seconds"),
            "elapsed": meta.get("full_seconds"),
            "sample_rate": int(sr),
        }

    tmp = CACHE_DIR / f"tmp_{key}.wav"
    try:
        info = STATE["engine"].synthesize(text, out=str(tmp), speed_factor=speed)
        data = clarity_filter(tmp.read_bytes())
        cache.write_bytes(data)
        return data, {"cached": False, "key": key, "emotion": "neutral", "seconds": info.get("seconds"),
                      "elapsed": info.get("elapsed"), "sample_rate": info.get("sample_rate")}
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


class Handler(BaseHTTPRequestHandler):
    server_version = "HazelVoiceBridge/2.1"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code); self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.send_header("Content-Length", "0"); self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/health", "/healthz"):
            info = STATE.get("info", {})
            self._json(200, {
                "ok": STATE["engine"] is not None, "service": "hazel-voice-bridge",
                "backend": STATE.get("backend") or info.get("backend") or ("gpt-sovits-" + STATE["version"]),
                "label": LABEL,
                "model_name": STATE.get("model_name") or info.get("model_name") or ("GPT-SoVITS " + STATE["version"]),
                "model_label": STATE["label"], "model_id": STATE.get("model_key"),
                "profile": STATE.get("voice_profile", "classic"),
                "gpt_update": "gpt-e6-s164.xz" if STATE.get("natural_refs") else None,
                "ode_solver": STATE.get("ode_solver"),
                "sample_steps": STATE.get("sample_steps"),
                "cfg_rate": STATE.get("cfg_rate"),
                "cfg_stop_t": STATE.get("cfg_stop_t"),
                "emotion_driven": bool(STATE.get("emotion_presets")),
                "emotions": list((STATE.get("emotion_presets") or {}).keys()),
                "fine_tuned": bool(STATE.get("gpt_weights") or STATE.get("vits_weights")),
                "gpt_weights": Path(STATE["gpt_weights"]).name if STATE.get("gpt_weights") else None,
                "vits_weights": Path(STATE["vits_weights"]).name if STATE.get("vits_weights") else None,
                "epochs": None, "sample_rate": STATE["sample_rate"], "device": STATE["device"],
                "index_used": False, "index_rate": 0.0, "protect": 0.0,
                "text_voice": None, "pitch_shift": 0, "cors": True,
                "realism_method": "few-shot reference conditioning (timbre + articulation/prosody)",
                "postprocess": STATE["postprocess"],
                "reference": "per-utterance" if STATE.get("natural_refs") else REF_AUDIO.name,
                "reference_seconds": None if STATE.get("natural_refs") else info.get("reference_seconds", 3.98),
                "reference_text": None if STATE.get("natural_refs") else REF_TEXT, "load_seconds": STATE["load_seconds"],
                "speaker_similarity": info.get("speaker_similarity"),
                "phase2_metrics": info.get("phase2_metrics"),
                "trained_on": info.get("reference_source", "2026-12-14 电台 参考片段"),
            })
        else:
            self._json(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/tts":
            self._json(404, {"ok": False, "error": "not found"}); return
        try:
            n = int(self.headers.get("Content-Length", "0") or 0)
            if n <= 0 or n > 200000:
                raise ValueError("invalid body length")
            p = json.loads(self.rfile.read(n).decode("utf-8"))
            text = p.get("text") or p.get("input") or ""
            rate = p.get("rate")
            emotion = p.get("emotion") or p.get("expr") or p.get("mood")
            vad_in = {}
            src_vad = p.get("vad") if isinstance(p.get("vad"), dict) else p
            for k in ("valence", "arousal", "dominance", "intensity"):
                if src_vad.get(k) is not None:
                    try:
                        vad_in[k] = float(src_vad[k])
                    except (TypeError, ValueError):
                        pass
            with STATE["lock"]:
                t0 = time.time()
                data, meta = self.server.inference.submit(
                    synth_wav, text, rate, emotion=emotion, vad=vad_in or None
                ).result()
                dt = time.time() - t0
            self.send_response(200); self._cors()
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Voice-Model", STATE.get("voice_model_header", "hazel-gpt-sovits-v5dev-mid6-studio-natural"))
            self.send_header("X-Voice-Emotion", str(meta.get("emotion") or "neutral"))
            self.send_header("X-Voice-Label", "AI-generated-synthetic-voice")
            self.send_header("X-Voice-Reference", str(meta.get("ref_name") or "hazel_ref.wav"))
            self.end_headers(); self.wfile.write(data)
            print(f"[tts] {len(text)} chars emo={meta.get('emotion')} -> {len(data)} bytes in {dt:.2f}s cached={meta.get('cached')} seconds={meta.get('seconds')}", flush=True)
        except Exception as e:
            print(f"[tts] ERROR {type(e).__name__}: {e}", flush=True)
            self._json(500, {"ok": False, "error": f"{type(e).__name__}: {e}", "label": LABEL})


@contextmanager
def voice_service(args):
    # CUDA libraries keep per-thread workspaces. Warm up and render on one
    # worker while the HTTP threads still answer status checks independently.
    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="hazel-voice") as worker:
        worker.submit(load_engine, args).result()
        with ThreadingHTTPServer((args.host, args.port), Handler) as srv:
            srv.inference = worker
            yield srv


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8766)
    ap.add_argument("--device", default="cuda", choices=("cuda", "cpu"))
    ap.add_argument("--version", default="v5dev", choices=("v5dev",))
    ap.add_argument("--profile", default="natural", choices=("natural", "classic"),
                    help="自然对话 s164 或旧版纯干声 e6")
    ap.add_argument("--top-k", type=int, default=13)
    ap.add_argument("--top-p", type=float, default=0.87)
    ap.add_argument("--temperature", type=float, default=0.78)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    with voice_service(args) as srv:
        print(f"[voice] listening on http://{args.host}:{srv.server_port} | GPT-SoVITS {args.version}", flush=True)
        print("[voice] open the Live2D page and press '检测' or '试听' in the LLM/TTS panel", flush=True)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
