"""Unified runtime-accelerated GPT-SoVITS v5 engine (no upstream source edits).

Optimizations applied via runtime monkey-patching:
1. Lossless FlashAttention-2 unlock: when x_lens == seq_len (no padding), pass
   attn_mask=None into F.scaled_dot_product_attention and skip masked_fill.
2. Reference acoustic conditioning cache + bounded CUDA allocator retention for
   both v5dev and v5turbo.
3. Optimized CFMV5.inference:
   - batch_cfg=True: merge positive/negative CFG branches into a single B=2 DiT call.
   - sway_coef: F5-TTS sway sampling time grid (e.g., -1.0) concentrating steps near t=0.
   - cfg_stop_t: stop applying CFG for t >= cfg_stop_t (saves compute and curbs high-band hiss).
   - noise_temp: override V5_TEMPERATURE (default 0.875).
4. Fine-grained stage timing (ar / cfm / vocoder / first_audible / full).
5. Optional AnifLive streaming window mode (stream_v5_windows + AR CUDA Graph).
"""

from __future__ import annotations

import argparse
import importlib
import importlib.util
import io
import json
import math
import os
import sys
import time
import types
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent
MODEL_ROOT = ROOT.parent
V5_SOURCE = Path(os.environ.get("HZM_GSV_ROOT", MODEL_ROOT / "local" / "GPT-SoVITS")).resolve()
CUDA_UNUSED_CACHE_LIMIT = 512 * 1024 * 1024

TEXTS = (
    "今天的风很舒服。",
    "晚上好，我刚忙完。你呢，今天过得怎么样？",
    "刚才出门时天还很亮，回来的路上已经可以看见星星了。我们慢慢聊吧，反正明天不用早起。",
)
WARMUP = "准备好了，我们开始吧。"


def read_profile():
    model = ROOT / "model"
    profile = json.loads((model / "sovits_info.json").read_text(encoding="utf-8"))
    return model / profile["reference_audio"], profile["reference_text"], profile["sampling"]


def build_time_grid(n_timesteps: int, sway_coef: float | None, device, dtype):
    import torch

    u = torch.linspace(0.0, 1.0, n_timesteps + 1, device=device, dtype=torch.float32)
    if sway_coef is not None and abs(float(sway_coef)) > 1e-6:
        s = float(sway_coef)
        ts = u + s * (torch.cos(math.pi * 0.5 * u) - 1.0 + u)
        ts[0] = 0.0
        ts[-1] = 1.0
        # Enforce strict monotonicity
        if not bool(torch.all(ts[1:] > ts[:-1])):
            ts = torch.clamp(ts, 0.0, 1.0)
            ts = torch.cummax(ts, dim=0).values
    else:
        ts = u
    return ts.to(dtype=dtype)


def install_dit_flash_patch(dit):
    """Patch a DiT instance so unpadded single/batched inference sets mask=None (unlocks FlashAttn-2)."""
    import torch
    import torch.nn.functional as F
    from module.commons import sequence_mask

    if getattr(dit, "_opt_flash_patched", False):
        return

    def prepare_static_cache_opt(self, cond0, x_lens, text0):
        text = text0.transpose(2, 1)
        cond = cond0.transpose(2, 1)
        seq_len = cond.shape[1]
        text_embed = self.text_embed(text, seq_len, drop_text=False)
        projection = self.input_embed.proj
        mel_dim = cond.shape[-1]
        static = F.linear(
            torch.cat((cond, text_embed), dim=-1),
            projection.weight[:, mel_dim:], projection.bias,
        )
        negative_static = F.linear(
            torch.cat((torch.zeros_like(cond), text_embed), dim=-1),
            projection.weight[:, mel_dim:], projection.bias,
        )
        all_valid = int(x_lens.min().item()) == seq_len and int(x_lens.max().item()) == seq_len
        mask = None if all_valid else sequence_mask(x_lens, max_length=seq_len).to(cond.device)
        return {
            "condition": static,
            "negative_condition": negative_static,
            "mask": mask,
            "rope": self.rotary_embed.forward_from_seq_len(seq_len),
        }

    def forward_opt(
        self,
        x0,
        cond0,
        x_lens,
        time,
        dt_base_bootstrap=None,
        text0=None,
        use_grad_ckpt=False,
        drop_audio_cond=False,
        drop_text=False,
        infer=False,
        text_cache=None,
        dt_cache=None,
        static_cache=None,
        static_override=None,
    ):
        x = x0.transpose(2, 1)
        cond = cond0.transpose(2, 1)
        text = text0.transpose(2, 1)
        if static_cache is not None:
            mask = static_cache["mask"]
        else:
            seq_len_chk = x.size(1)
            all_valid = (x_lens is not None) and int(x_lens.min().item()) == seq_len_chk
            mask = None if (infer and all_valid) else sequence_mask(x_lens, max_length=seq_len_chk).to(x.device)

        batch, seq_len = x.shape[0], x.shape[1]
        if time.ndim == 0:
            time = time.repeat(batch)

        t = self.time_embed(time)
        if self.d_embed is None:
            dt = None
        elif infer and dt_cache is not None:
            dt = dt_cache
        else:
            dt = self.d_embed(dt_base_bootstrap)
        if dt is not None:
            t = t + dt

        if static_override is not None:
            x = F.linear(x, self.input_embed.proj.weight[:, : x.shape[-1]]) + static_override
            x = self.input_embed.conv_pos_embed(x, mask=mask) + x
            text_embed = None
        elif static_cache is not None:
            static = static_cache["negative_condition" if drop_audio_cond else "condition"]
            x = F.linear(x, self.input_embed.proj.weight[:, : x.shape[-1]]) + static
            x = self.input_embed.conv_pos_embed(x, mask=mask) + x
            text_embed = None
        elif infer and text_cache is not None:
            text_embed = text_cache
            x = self.input_embed(x, cond, text_embed, drop_audio_cond=drop_audio_cond)
        else:
            text_embed = self.text_embed(text, seq_len, drop_text=drop_text)
            x = self.input_embed(x, cond, text_embed, drop_audio_cond=drop_audio_cond)

        rope = (static_cache["rope"] if static_cache is not None
                else self.rotary_embed.forward_from_seq_len(seq_len))

        if self.long_skip_connection is not None:
            residual = x

        for block in self.transformer_blocks:
            x = block(x, t, mask=mask, rope=rope)

        if self.long_skip_connection is not None:
            x = self.long_skip_connection(torch.cat((x, residual), dim=-1))

        x = self.norm_out(x, t)
        output = self.proj_out(x)

        if infer:
            return output, text_embed, dt
        return output

    dit.prepare_static_cache = types.MethodType(prepare_static_cache_opt, dit)
    dit.forward = types.MethodType(forward_opt, dit)
    dit._opt_flash_patched = True


def install_cfm_opt_patch(cfm, opt_cfg: dict):
    """Patch CFMV5.inference with FlashAttn static cache, batch_cfg, sway sampling, cfg_stop_t."""
    import torch

    orig_inference = getattr(cfm, "_orig_inference", cfm.inference)
    cfm._orig_inference = orig_inference

    @torch.inference_mode()
    def inference_opt(self, mu, x_lens, prompt, n_timesteps, temperature=0.875,
                      inference_cfg_rate=1.30, generator=None):
        n_timesteps = int(n_timesteps)
        inference_cfg_rate = float(inference_cfg_rate)
        if not opt_cfg.get("enabled", True):
            return orig_inference(mu, x_lens, prompt, n_timesteps, temperature,
                                  inference_cfg_rate, generator=generator)

        use_batch_cfg = bool(opt_cfg.get("batch_cfg", True))
        sway_coef = opt_cfg.get("sway_coef", None)
        cfg_stop_t = opt_cfg.get("cfg_stop_t", None)
        noise_temp = opt_cfg.get("noise_temp", None)
        temp = float(noise_temp) if noise_temp is not None else (
            self.noise_temperature if self.noise_temperature is not None else temperature
        )

        B, T = mu.size(0), mu.size(1)
        x = torch.randn([B, self.in_channels, T], device=mu.device, dtype=mu.dtype, generator=generator) * temp
        prompt_len = prompt.size(-1)
        prompt_x = torch.zeros_like(x, dtype=mu.dtype)
        prompt_x[..., :prompt_len] = prompt[..., :prompt_len]
        x[..., :prompt_len] = 0
        mu_t = mu.transpose(2, 1)

        ts = build_time_grid(n_timesteps, sway_coef, mu.device, mu.dtype)
        static_cache = (self.estimator.prepare_static_cache(prompt_x, x_lens, mu_t)
                        if self.use_conditioner_cache and self.use_static_cache else None)

        can_batch_cfg = (
            use_batch_cfg
            and B == 1
            and static_cache is not None
            and not self.cfg_drop_text
        )
        static_pair = None
        if can_batch_cfg and inference_cfg_rate > 1e-5:
            static_pair = torch.cat(
                (static_cache["condition"], static_cache["negative_condition"]), dim=0
            )
            prompt_pair = torch.cat((prompt_x, prompt_x), dim=0)
            x_lens_pair = x_lens.repeat(2)
            mu_pair = mu_t.repeat(2, 1, 1)

        text_cache = None
        text_cfg_cache = None
        ode_solver = str(opt_cfg.get("ode_solver", "euler")).lower()

        def _eval_vel(x_cur, t_scalar):
            nonlocal text_cache, text_cfg_cache
            t_val = float(t_scalar.item())
            use_cfg = inference_cfg_rate > 1e-5 and (
                cfg_stop_t is None or t_val < float(cfg_stop_t)
            )
            if use_cfg and can_batch_cfg:
                x_in = torch.cat((x_cur, x_cur), dim=0)
                t_in = t_scalar.expand(2)
                out_pair, _, _ = self.estimator(
                    x_in,
                    prompt_pair,
                    x_lens_pair,
                    t_in,
                    text0=mu_pair,
                    use_grad_ckpt=False,
                    drop_audio_cond=False,
                    drop_text=False,
                    infer=True,
                    static_cache=static_cache,
                    static_override=static_pair,
                )
                v_p, neg = out_pair.transpose(2, 1).chunk(2, dim=0)
                return v_p + (v_p - neg) * inference_cfg_rate
            t_tensor = t_scalar.expand(B)
            v_p, text_emb, _ = self.estimator(
                x_cur,
                prompt_x,
                x_lens,
                t_tensor,
                text0=mu_t,
                use_grad_ckpt=False,
                drop_audio_cond=False,
                drop_text=False,
                infer=True,
                text_cache=text_cache,
                static_cache=static_cache,
            )
            v_p = v_p.transpose(2, 1)
            if self.use_conditioner_cache and static_cache is None:
                text_cache = text_emb
            if use_cfg:
                neg, text_cfg_emb, _ = self.estimator(
                    x_cur,
                    prompt_x,
                    x_lens,
                    t_tensor,
                    text0=mu_t,
                    use_grad_ckpt=False,
                    drop_audio_cond=True,
                    drop_text=self.cfg_drop_text,
                    infer=True,
                    text_cache=text_cfg_cache if self.cfg_drop_text else text_cache,
                    static_cache=static_cache,
                )
                neg = neg.transpose(2, 1)
                if self.use_conditioner_cache and static_cache is None:
                    text_cfg_cache = text_cfg_emb
                v_p = v_p + (v_p - neg) * inference_cfg_rate
            return v_p

        for j in range(n_timesteps):
            dt = ts[j + 1] - ts[j]
            if ode_solver == "midpoint":
                v1 = _eval_vel(x, ts[j])
                x_mid = x + (0.5 * dt) * v1
                x_mid[:, :, :prompt_len] = 0
                v2 = _eval_vel(x_mid, ts[j] + 0.5 * dt)
                x = x + dt * v2
            else:
                x = x + dt * _eval_vel(x, ts[j])
            x[:, :, :prompt_len] = 0
        return x

    cfm.inference = types.MethodType(inference_opt, cfm)


def register_cut_sent_method():
    """Register runtime 'cut_sent' segmentation keeping commas inside sentences for natural GPT pauses."""
    import re
    from TTS_infer_pack import text_segmentation_method as tsm

    if "cut_sent" in tsm.METHODS:
        return tsm.METHODS["cut_sent"]

    @tsm.register_method("cut_sent")
    def cut_sent(inp: str) -> str:
        inp = inp.strip("\n")
        if not inp:
            return ""
        # Split strictly on sentence-ending punctuation (keep punctuation attached)
        raw_parts = re.split(r"([。？！?!\n])", inp)
        sents = []
        buf = ""
        for p in raw_parts:
            if not p:
                continue
            if p in ("。", "？", "！", "?", "!", "\n"):
                buf += "" if p == "\n" else p
                if buf.strip():
                    sents.append(buf.strip())
                buf = ""
            else:
                buf += p
        if buf.strip():
            sents.append(buf.strip())

        out = []
        for s in sents:
            if len(s) <= 42:
                out.append(s)
            else:
                # Split near midpoint at a comma to avoid DiT drift on ultra-long sentences
                commas = [i for i, ch in enumerate(s) if ch in ("，", ",")]
                if commas:
                    mid = len(s) // 2
                    cut_idx = min(commas, key=lambda i: abs(i - mid))
                    left = s[: cut_idx + 1].strip()
                    right = s[cut_idx + 1 :].strip()
                    if left:
                        out.append(left)
                    if right:
                        out.append(right)
                else:
                    out.append(s)
        return "\n".join(out)

    return cut_sent


def load_opt_v5(
    *,
    variant: str = "v5dev",
    gpt_weights: Path | str | None = None,
    vits_weights: Path | str | None = None,
    force_version: str | None = None,
    enable_graph: bool = False,
    enable_opt: bool = True,
    batch_cfg: bool = True,
    sway_coef: float | None = None,
    cfg_stop_t: float | None = None,
    noise_temp: float | None = None,
    sample_steps: int | None = None,
    cfg_rate: float | None = None,
    ode_solver: str = "euler",
    sampling_override: dict | None = None,
    text_split_method: str = "cut5",
    natural_voice: bool = False,
):
    ref, transcript, sampling = read_profile()
    sampling = dict(sampling)
    sampling.update(sampling_override or {})

    from audio_compat import _patch_torchaudio_io, _prepare_nltk, prepare_inference
    prepare_inference()

    _prepare_nltk()
    _patch_torchaudio_io()
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.chdir(V5_SOURCE)
    sys.path[:0] = [str(V5_SOURCE), str(V5_SOURCE / "GPT_SoVITS")]

    import torch
    from TTS_infer_pack.TTS import TTS, TTS_Config, denorm_spec, synthesize_v5_mel
    from TTS_infer_pack.streaming import v5_reference
    register_cut_sent_method()

    if enable_graph:
        importlib.import_module("GPT_SoVITS.Accel.PyTorch")

    torch.backends.cudnn.benchmark = False
    if enable_opt:
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.allow_tf32 = True

    opt_cfg = {
        "enabled": enable_opt,
        "batch_cfg": batch_cfg,
        "sway_coef": sway_coef,
        "cfg_stop_t": cfg_stop_t,
        "noise_temp": noise_temp,
        "ode_solver": ode_solver,
    }
    stage_times = {"cfm": 0.0, "vocoder": 0.0}

    class HazelOptTTS(TTS):
        reuse_reference = True
        retain_allocator = True
        acoustic_reference = None
        tone_reference = None
        ref_slots: dict[tuple[str, str], dict] = {}

        def init_t2s_weights(self, weights_path):
            super().init_t2s_weights(weights_path)
            if natural_voice:
                from natural_weights import apply_delta
                self.natural_digest = apply_delta(self.t2s_model)

        @torch.inference_mode()
        def prepare_tone(self, reference):
            """Cache a second prompt for the decoder only. Never alter the GPT prompt."""
            if reference is None:
                self.tone_reference = None
                return
            path, text = reference
            key = (str(path), text)
            if key not in self.ref_slots:
                previous = self.prompt_cache
                try:
                    self.prompt_cache = self._empty_prompt_cache()
                    self.set_ref_audio(str(path))
                    phones, bert, normalized = self.text_preprocessor.segment_and_extract_feature_for_text(
                        text, "all_zh", self.configs.version
                    )
                    self.prompt_cache.update(prompt_text=text, prompt_lang="all_zh", phones=phones,
                                             bert_features=bert, norm_text=normalized)
                    self.ref_slots[key] = {
                        "prompt_cache": self.prompt_cache,
                        "acoustic_reference": v5_reference(self),
                    }
                finally:
                    self.prompt_cache = previous
            self.tone_reference = self.ref_slots[key]["acoustic_reference"]

        @staticmethod
        def _empty_prompt_cache() -> dict:
            return {
                "ref_audio_path": None,
                "prompt_semantic": None,
                "refer_spec": [],
                "prompt_text": None,
                "prompt_lang": None,
                "phones": None,
                "bert_features": None,
                "norm_text": None,
                "aux_ref_audio_paths": [],
            }

        @torch.inference_mode()
        def using_vocoder_synthesis(self, semantic_tokens, phones, speed=1.0,
                                    sample_steps=None, cfg_rate=None):
            if not self.reuse_reference:
                return super().using_vocoder_synthesis(
                    semantic_tokens, phones, speed, sample_steps, cfg_rate
                )
            steps = (4 if self.configs.version == "v5turbo" else 32) if sample_steps is None else int(sample_steps)
            cfg = (1.30 if self.configs.version == "v5dev" else 0.0) if cfg_rate is None else float(cfg_rate)
            if self.acoustic_reference is None:
                self.acoustic_reference = v5_reference(self)
            r = self.acoustic_reference if self.tone_reference is None else self.tone_reference
            t0 = time.perf_counter()
            target, _ = self.vits_model.decode_encp(semantic_tokens, phones, r[3], r[5], speed)
            mel = synthesize_v5_mel(
                self.vits_model, r[4], target, r[6].to(self.precision), steps, cfg
            )
            torch.cuda.synchronize()
            t1 = time.perf_counter()
            audio = self.vocoder(denorm_spec(mel).to(self.precision))[0, 0]
            torch.cuda.synchronize()
            t2 = time.perf_counter()
            stage_times["cfm"] += (t1 - t0)
            stage_times["vocoder"] += (t2 - t1)
            return audio

        def empty_cache(self):
            error = sys.exc_info()[0]
            unused = torch.cuda.memory_reserved() - torch.cuda.memory_allocated()
            if (not self.retain_allocator) or (error not in (None, GeneratorExit)) or unused > CUDA_UNUSED_CACHE_LIMIT:
                super().empty_cache()

    weights = V5_SOURCE / "GPT_SoVITS/pretrained_models"
    settings = {"custom": {
        "version": variant,
        "device": "cuda",
        "is_half": True,
        "t2s_weights_path": str(gpt_weights or weights / "s1v3.ckpt"),
        "vits_weights_path": str(vits_weights or weights / f"gsv-v5-pretrained/s2G{variant}.pth"),
        "bert_base_path": str(weights / "chinese-roberta-wwm-ext-large"),
        "cnhuhbert_base_path": str(weights / "chinese-hubert-base"),
    }}
    config = TTS_Config(settings)
    if force_version:
        tts_module = sys.modules["TTS_infer_pack.TTS"]
        tts_module.get_sovits_version_from_path_fast = (
            lambda path, version=force_version: ("v2", version, False)
        )
    config.configs_path = str(ROOT / "tts-settings-v5.yaml")
    tts = HazelOptTTS(config)
    tts.set_ref_audio(str(ref))
    torch.backends.cudnn.benchmark = False

    if enable_opt:
        install_dit_flash_patch(tts.vits_model.cfm.estimator)
    install_cfm_opt_patch(tts.vits_model.cfm, opt_cfg)

    ref_key = (str(ref), transcript)

    def synthesize(text: str, *, reference=None, tone_reference=None, streaming: bool = False,
                   override_steps: int | None = None, override_cfg: float | None = None,
                   override_sway: float | None = ..., override_cfg_stop: float | None = ...,
                   override_noise_temp: float | None = ...,
                   override_batch_cfg: bool | None = None,
                   override_split: str | None = None,
                   override_fragment_interval: float | None = None,
                   override_sampling: dict | None = None,
                   override_ode_solver: str | None = None,
                   override_speed: float = 1.0,
                   override_seed: int = 42):
        nonlocal ref_key
        if override_ode_solver is not None:
            opt_cfg["ode_solver"] = override_ode_solver
        if override_sway is not ...:
            opt_cfg["sway_coef"] = override_sway
        if override_cfg_stop is not ...:
            opt_cfg["cfg_stop_t"] = override_cfg_stop
        if override_noise_temp is not ...:
            opt_cfg["noise_temp"] = override_noise_temp
        if override_batch_cfg is not None:
            opt_cfg["batch_cfg"] = override_batch_cfg

        ref_audio, ref_text = reference or (ref, transcript)
        if tone_reference is not None and torch.cuda.is_available():
            # TTS.run disables TF32 when seeding. The second reference is cached
            # before run, so use the same precision even on the very first call.
            torch.backends.cuda.matmul.allow_tf32 = False
            torch.backends.cudnn.allow_tf32 = False
        tts.prepare_tone(tone_reference)
        cur_key = (str(ref_audio), ref_text)
        cached_slot = tts.ref_slots.get(cur_key) if tts.reuse_reference else None
        if cached_slot is not None:
            tts.prompt_cache = cached_slot["prompt_cache"]
            tts.acoustic_reference = cached_slot["acoustic_reference"]
            ref_key = cur_key
        elif ref_key != cur_key:
            tts.prompt_cache = tts._empty_prompt_cache()
            tts.acoustic_reference = None
            ref_key = cur_key

        stage_times["cfm"] = 0.0
        stage_times["vocoder"] = 0.0
        use_steps = (override_steps if override_steps is not None
                     else (sample_steps if sample_steps is not None else (32 if variant == "v5dev" else 4)))
        use_cfg = (override_cfg if override_cfg is not None
                   else (cfg_rate if cfg_rate is not None else (1.30 if variant == "v5dev" else 0.0)))

        start = time.perf_counter()
        first = None
        audible = None
        parts = []
        rate = 48000
        use_sampling = dict(sampling)
        if override_sampling:
            use_sampling.update(override_sampling)
        frag_interval = 0.3 if override_fragment_interval is None else float(override_fragment_interval)
        stream = tts.run({
            "text": text,
            "text_lang": "all_zh",
            "ref_audio_path": str(ref_audio),
            "prompt_text": ref_text,
            "prompt_lang": "all_zh",
            "text_split_method": override_split or text_split_method,
            "fragment_interval": frag_interval,
            "speed_factor": float(override_speed),
            "batch_size": 1,
            "split_bucket": False,
            "parallel_infer": not streaming,
            "sample_steps": use_steps,
            "cfg_rate": use_cfg,
            "use_cuda_graph": enable_graph,
            "use_flash_attention": False,
            "streaming_mode": streaming,
            "gpt_streaming": streaming,
            "streaming_chunk_seconds": 0.6,
            "streaming_lookahead_seconds": 0.12,
            "streaming_overlap_seconds": 0.04,
            "gpt_streaming_lookahead_seconds": 0.5,
            "seed": override_seed,
            **use_sampling,
        })
        for rate, pcm in stream:
            if not pcm.size:
                continue
            elapsed = time.perf_counter() - start
            if first is None:
                first = elapsed
            frame_sz = rate // 100
            frames = pcm[: (pcm.size // frame_sz) * frame_sz]
            if audible is None and frames.size:
                power = np.mean((frames.astype(np.float32).reshape(-1, frame_sz) / 32768.0) ** 2, axis=1)
                if np.any(power > 10.0 ** (-45.0 / 10.0)):
                    audible = elapsed
            parts.append(pcm)
        full_elapsed = time.perf_counter() - start
        if (
            tts.reuse_reference
            and tts.prompt_cache.get("prompt_semantic") is not None
            and tts.acoustic_reference is not None
            and cur_key not in tts.ref_slots
        ):
            tts.ref_slots[cur_key] = {
                "prompt_cache": tts.prompt_cache,
                "acoustic_reference": tts.acoustic_reference,
            }
        if first is None or audible is None or rate != 48000:
            raise RuntimeError(f"Expected audible 48 kHz PCM, got first={first}, audible={audible}, rate={rate}")
        audio_arr = np.concatenate(parts)
        audio_sec = audio_arr.size / float(rate)
        out = io.BytesIO()
        sf.write(out, audio_arr, rate, format="WAV", subtype="PCM_16")
        meta = {
            "full_seconds": round(full_elapsed, 4),
            "first_pcm_seconds": round(first, 4),
            "first_audible_seconds": round(audible, 4),
            "cfm_seconds": round(stage_times["cfm"], 4),
            "vocoder_seconds": round(stage_times["vocoder"], 4),
            "ar_and_prep_seconds": round(max(0.0, full_elapsed - stage_times["cfm"] - stage_times["vocoder"]), 4),
            "audio_seconds": round(audio_sec, 4),
            "rtf": round(full_elapsed / max(audio_sec, 1e-6), 4),
            "sample_rate": int(rate),
            "ar_accel_active": bool(getattr(tts, "t2s_accel", None) is not None or getattr(tts, "streaming_accel", None) is not None),
        }
        return out.getvalue(), meta

    synthesize.tts = tts
    synthesize.opt_cfg = opt_cfg
    synthesize.default_ref = (ref, transcript)
    return synthesize


def selftest():
    """Verify numerical equivalence of FlashAttn mask=None and batch_cfg B=2."""
    import torch
    import torch.nn.functional as F

    os.environ["HF_HUB_OFFLINE"] = "1"
    os.chdir(V5_SOURCE)
    sys.path[:0] = [str(V5_SOURCE), str(V5_SOURCE / "GPT_SoVITS")]
    from f5_tts.model.backbones.dit import DiT
    from module.commons import sequence_mask

    torch.manual_seed(0)
    torch.cuda.manual_seed_all(0)
    device = "cuda"
    dtype = torch.float16
    dit = DiT(dim=1024, depth=22, heads=16, ff_mult=2, text_dim=512,
              conv_layers=4, use_step_embedding=False).to(device=device, dtype=dtype).eval()

    seq_len = 520
    x0 = torch.randn(1, 100, seq_len, device=device, dtype=dtype)
    cond0 = torch.randn(1, 100, seq_len, device=device, dtype=dtype)
    text0 = torch.randn(1, 512, seq_len, device=device, dtype=dtype)
    x_lens = torch.tensor([seq_len], dtype=torch.long, device=device)
    t = torch.tensor([0.25], dtype=dtype, device=device)

    with torch.inference_mode():
        # Reference: upstream prepare_static_cache (all-True mask) and serial CFG
        sc_ref = dit.prepare_static_cache(cond0, x_lens, text0)
        assert sc_ref["mask"] is not None
        out_pos_ref, _, _ = dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                                drop_audio_cond=False, static_cache=sc_ref)
        out_neg_ref, _, _ = dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                                drop_audio_cond=True, static_cache=sc_ref)

        # Patch with FlashAttn mask=None + batch_cfg support
        install_dit_flash_patch(dit)
        sc_opt = dit.prepare_static_cache(cond0, x_lens, text0)
        assert sc_opt["mask"] is None, "Expected mask=None for unpadded sequence"
        out_pos_opt, _, _ = dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                                drop_audio_cond=False, static_cache=sc_opt)
        out_neg_opt, _, _ = dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                                drop_audio_cond=True, static_cache=sc_opt)

        # Batched CFG (B=2)
        static_pair = torch.cat((sc_opt["condition"], sc_opt["negative_condition"]), dim=0)
        out_pair, _, _ = dit(
            torch.cat((x0, x0), dim=0),
            torch.cat((cond0, cond0), dim=0),
            x_lens.repeat(2),
            t.repeat(2),
            text0=text0.repeat(2, 1, 1),
            infer=True,
            static_cache=sc_opt,
            static_override=static_pair,
        )
        out_pos_b2, out_neg_b2 = out_pair.chunk(2, dim=0)

        diff_pos_flash = float((out_pos_ref - out_pos_opt).abs().max().item())
        diff_neg_flash = float((out_neg_ref - out_neg_opt).abs().max().item())
        diff_pos_b2 = float((out_pos_ref - out_pos_b2).abs().max().item())
        diff_neg_b2 = float((out_neg_ref - out_neg_b2).abs().max().item())

        # Quick timing: 10 steps serial-mask vs flash-batch
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        for _ in range(10):
            dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                drop_audio_cond=False, static_cache=sc_ref)
            dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                drop_audio_cond=True, static_cache=sc_ref)
        torch.cuda.synchronize()
        t_ref = time.perf_counter() - t0

        t0 = time.perf_counter()
        for _ in range(10):
            dit(
                torch.cat((x0, x0), dim=0),
                torch.cat((cond0, cond0), dim=0),
                x_lens.repeat(2),
                t.repeat(2),
                text0=text0.repeat(2, 1, 1),
                infer=True,
                static_cache=sc_opt,
                static_override=static_pair,
            )
        torch.cuda.synchronize()
        t_opt = time.perf_counter() - t0

        t0 = time.perf_counter()
        for _ in range(10):
            dit(x0, cond0, x_lens, t, text0=text0, infer=True,
                drop_audio_cond=False, static_cache=sc_opt)
        torch.cuda.synchronize()
        t_single_flash = time.perf_counter() - t0

    res = {
        "seq_len": seq_len,
        "dtype": str(dtype),
        "max_abs_diff_pos_flash": round(diff_pos_flash, 6),
        "max_abs_diff_neg_flash": round(diff_neg_flash, 6),
        "max_abs_diff_pos_batch_cfg": round(diff_pos_b2, 6),
        "max_abs_diff_neg_batch_cfg": round(diff_neg_b2, 6),
        "dit_10steps_serial_mask_s": round(t_ref, 4),
        "dit_10steps_batch_flash_s": round(t_opt, 4),
        "dit_10steps_single_flash_s": round(t_single_flash, 4),
        "speedup_batch_flash": round(t_ref / max(t_opt, 1e-6), 3),
        "speedup_single_flash_vs_serial_cfg": round(t_ref / max(t_single_flash, 1e-6), 3),
    }
    print(json.dumps(res, ensure_ascii=False, indent=2), flush=True)
    tol = 5e-3
    assert max(diff_pos_flash, diff_neg_flash, diff_pos_b2, diff_neg_b2) < tol, (
        f"Numerical mismatch exceeded {tol}: {res}"
    )
    print("SELFTEST PASSED", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()
    if args.selftest:
        selftest()


if __name__ == "__main__":
    main()
