"""48 kHz studio-grade speech purification pipeline:
- studio_dsp : ultra-fast zero-phase EQ + soft downward expander + gentle 2:1 compressor (~10 ms)
- studio_df3 : DeepFilterNet3 (48 kHz neural speech enhancement) + gentle studio finishing (~50 ms)
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import types
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d
from scipy.signal import butter, lfilter, sosfiltfilt

ROOT = Path(__file__).resolve().parent
REF_ORIG = ROOT / "model/hazel_ref.wav"

_DF_CACHE = {"model": None, "state": None, "failed": None}
_DF_CACHE_NOPF = {"model": None, "state": None, "failed": None}


def _patch_torchaudio_backend_stub():
    """Compatibility shim for deepfilternet 0.5.6 on torchaudio >= 2.9."""
    import torchaudio

    if "torchaudio.backend.common" not in sys.modules:
        pkg = sys.modules.get("torchaudio.backend") or types.ModuleType("torchaudio.backend")
        pkg.__path__ = []
        common = types.ModuleType("torchaudio.backend.common")

        class AudioMetaData:
            pass

        common.AudioMetaData = AudioMetaData
        pkg.common = common
        torchaudio.backend = pkg
        sys.modules["torchaudio.backend"] = pkg
        sys.modules["torchaudio.backend.common"] = common


def _init_df3(post_filter: bool = True):
    cache = _DF_CACHE if post_filter else _DF_CACHE_NOPF
    if cache["model"] is not None:
        return cache["model"], cache["state"]
    if cache["failed"] is not None:
        raise RuntimeError(cache["failed"])
    try:
        _patch_torchaudio_backend_stub()
        import torch
        from df.enhance import init_df

        model, df_state, _ = init_df(post_filter=post_filter, log_level="WARNING")
        model = model.eval()
        cache["model"] = model
        cache["state"] = df_state
        return model, df_state
    except Exception as e:
        cache["failed"] = f"{type(e).__name__}: {e}"
        raise


def _sos_biquad(gain_db: float, freq_hz: float, q: float, sample_rate: int, shelf: bool = False) -> np.ndarray:
    """Return a 1x6 SOS matrix for zero-phase sosfiltfilt (pass half the target dB gain)."""
    b, a = biquad_coeffs(gain_db, freq_hz, q, sample_rate, shelf=shelf)
    return np.array([[b[0], b[1], b[2], a[0], a[1], a[2]]], dtype=np.float64)


def biquad_coeffs(gain_db: float, freq_hz: float, q: float, sample_rate: int, shelf: bool = False):
    amp = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq_hz / sample_rate
    cos_w = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * q)
    if shelf:
        cross = 2.0 * math.sqrt(amp) * alpha
        plus = amp + 1.0
        minus = amp - 1.0
        b = (
            amp * (plus + minus * cos_w + cross),
            -2.0 * amp * (minus + plus * cos_w),
            amp * (plus + minus * cos_w - cross),
        )
        a = (
            plus - minus * cos_w + cross,
            2.0 * (minus - plus * cos_w),
            plus - minus * cos_w - cross,
        )
    else:
        b = (1.0 + alpha * amp, -2.0 * cos_w, 1.0 - alpha * amp)
        a = (1.0 + alpha / amp, -2.0 * cos_w, 1.0 - alpha / amp)
    return [v / a[0] for v in b], [v / a[0] for v in a]


def soft_downward_expander(
    x: np.ndarray,
    sr: int,
    threshold_db: float = -40.0,
    max_atten_db: float = -22.0,
    ratio: float = 3.0,
    attack_ms: float = 10.0,
    release_ms: float = 90.0,
    lookahead_ms: float = 5.0,
    rms_win_ms: float = 5.0,
) -> np.ndarray:
    """Smoothly push inter-word/pause hiss floor down without clipping consonant onsets."""
    # Short RMS envelope (use >=25-30 ms for natural anti-modulation smoothing)
    win = max(1, int(sr * (rms_win_ms / 1000.0)))
    sq = x * x
    kernel = np.ones(win, dtype=np.float64) / win
    rms = np.sqrt(np.convolve(sq, kernel, mode="same") + 1e-18)
    # Lookahead peak so onsets open cleanly before consonants arrive
    la = max(1, int(sr * lookahead_ms / 1000.0))
    env = maximum_filter1d(rms, size=la)
    env_db = 20.0 * np.log10(env + 1e-12)

    # Compute target gain in dB (0 dB above threshold, smooth slope below)
    below = np.maximum(0.0, threshold_db - env_db)
    target_gain_db = -np.minimum(abs(max_atten_db), below * (ratio - 1.0))

    # One-pole attack/release smoothing on frame grid (1 ms) for speed and stability
    hop = max(1, int(sr * 0.001))
    n_blocks = (len(x) + hop - 1) // hop
    block_gain = np.array(
        [target_gain_db[i * hop : min((i + 1) * hop, len(x))].max() for i in range(n_blocks)],
        dtype=np.float64,
    )
    a_att = math.exp(-1.0 / max(1.0, attack_ms))
    a_rel = math.exp(-1.0 / max(1.0, release_ms))
    smoothed = np.empty_like(block_gain)
    g = block_gain[0]
    for i in range(n_blocks):
        tg = block_gain[i]
        coeff = a_att if tg > g else a_rel
        g = coeff * g + (1.0 - coeff) * tg
        smoothed[i] = g
    sample_idx = np.linspace(0, n_blocks - 1, len(x))
    gain_db = np.interp(sample_idx, np.arange(n_blocks), smoothed)
    return x * (10.0 ** (gain_db / 20.0))


def gentle_compressor(
    x: np.ndarray,
    sr: int,
    threshold_db: float = -18.0,
    ratio: float = 2.0,
    attack_ms: float = 12.0,
    release_ms: float = 120.0,
) -> np.ndarray:
    rms_orig = float(np.sqrt(np.mean(x ** 2) + 1e-12))
    hop = max(1, int(sr * 0.002))
    n_blocks = (len(x) + hop - 1) // hop
    block_db = np.array(
        [20.0 * math.log10(math.sqrt(float(np.mean(x[i * hop : min((i + 1) * hop, len(x))] ** 2)) + 1e-12))
         for i in range(n_blocks)],
        dtype=np.float64,
    )
    over = np.maximum(0.0, block_db - threshold_db)
    target_gr = -over * (1.0 - 1.0 / ratio)
    a_att = math.exp(-2.0 / max(2.0, attack_ms))
    a_rel = math.exp(-2.0 / max(2.0, release_ms))
    gr = np.empty_like(target_gr)
    g = 0.0
    for i in range(n_blocks):
        tg = target_gr[i]
        coeff = a_att if tg < g else a_rel
        g = coeff * g + (1.0 - coeff) * tg
        gr[i] = g
    gain_db = np.interp(np.linspace(0, n_blocks - 1, len(x)), np.arange(n_blocks), gr)
    out = x * (10.0 ** (gain_db / 20.0))
    # Gentle makeup to preserve RMS
    rms_new = float(np.sqrt(np.mean(out ** 2) + 1e-12))
    if rms_new > 1e-6:
        out = out * (rms_orig / rms_new)
    return out


def apply_studio_dsp(audio: np.ndarray, sr: int) -> np.ndarray:
    out = audio.astype(np.float64, copy=True)
    if out.ndim > 1:
        out = out.mean(axis=1)
    # 1. 80 Hz high-pass (remove rumble / plosives)
    sos_hp = butter(2, 80.0, btype="highpass", fs=sr, output="sos")
    out = sosfiltfilt(sos_hp, out)
    # 2. Targeted de-hiss EQ (no 3.2 kHz harsh boost!)
    if 5800.0 < sr / 2:
        b, a = biquad_coeffs(-3.5, 5800.0, 0.85, sr, shelf=False)
        out = lfilter(b, a, out)
    if 8500.0 < sr / 2:
        b, a = biquad_coeffs(-6.5, 8500.0, 0.707, sr, shelf=True)
        out = lfilter(b, a, out)
    if sr > 30000:
        sos_lp = butter(3, 14500.0, btype="lowpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_lp, out)
    b, a = biquad_coeffs(1.2, 220.0, 0.8, sr, shelf=False)
    out = lfilter(b, a, out)
    # 3. Soft downward expander to pull inter-word / pause noise down to studio black
    out = soft_downward_expander(out, sr, threshold_db=-34.0, max_atten_db=-26.0, ratio=3.0)
    # 4. Gentle 2:1 studio compressor
    out = gentle_compressor(out, sr, threshold_db=-18.0, ratio=2.0)
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.99:
        out *= 0.99 / peak
    return out


def apply_studio_df3(audio: np.ndarray, sr: int, atten_lim_db: float | None = None,
                     with_expander: bool = True, gentle_eq: bool = True) -> np.ndarray:
    _patch_torchaudio_backend_stub()
    import torch
    from torchaudio.functional import resample as ta_resample
    from df.enhance import enhance

    model, df_state = _init_df3()
    df_sr = df_state.sr()  # 48000

    x = audio.astype(np.float32, copy=True)
    if x.ndim > 1:
        x = x.mean(axis=1)
    t = torch.from_numpy(x).unsqueeze(0)
    if sr != df_sr:
        t = ta_resample(t, sr, df_sr)
    # Keep original RMS reference
    rms_in = float(torch.sqrt(torch.mean(t ** 2) + 1e-12).item())
    with torch.inference_mode():
        y = enhance(model, df_state, t, pad=True, atten_lim_db=atten_lim_db)
    if sr != df_sr:
        y = ta_resample(y, df_sr, sr)
    out = y.squeeze(0).cpu().numpy().astype(np.float64)

    # Trim / pad to exact input length
    if len(out) > len(x):
        out = out[: len(x)]
    elif len(out) < len(x):
        out = np.pad(out, (0, len(x) - len(out)))

    if gentle_eq:
        sos_hp = butter(2, 80.0, btype="highpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_hp, out)
        if 6500.0 < sr / 2:
            b, a = biquad_coeffs(-2.0, 6500.0, 1.0, sr, shelf=False)
            out = lfilter(b, a, out)
        if sr > 30000:
            sos_lp = butter(3, 14500.0, btype="lowpass", fs=sr, output="sos")
            out = sosfiltfilt(sos_lp, out)
    if with_expander:
        out = soft_downward_expander(out, sr, threshold_db=-38.0, max_atten_db=-24.0, ratio=3.0)
    out = gentle_compressor(out, sr, threshold_db=-18.0, ratio=2.0)

    rms_out = float(np.sqrt(np.mean(out ** 2) + 1e-12))
    if rms_out > 1e-6 and rms_in > 1e-6:
        out *= (rms_in / rms_out)
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.99:
        out *= 0.99 / peak
    return out


def apply_studio_natural(audio: np.ndarray, sr: int) -> np.ndarray:
    """Zero-neural, 100% zero-phase EQ + smooth 30 ms RMS expander (no metallic/phasic artifacts)."""
    out = audio.astype(np.float64, copy=True)
    if out.ndim > 1:
        out = out.mean(axis=1)
    # Zero-phase HPF (80 Hz)
    sos_hp = butter(2, 80.0, btype="highpass", fs=sr, output="sos")
    out = sosfiltfilt(sos_hp, out)
    # Half dB per pass because sosfiltfilt applies forward + backward (= 2x gain in dB)
    out = sosfiltfilt(_sos_biquad(0.5, 220.0, 0.85, sr, shelf=False), out)     # +1.0 dB warmth
    if 6200.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-1.5, 6200.0, 0.85, sr, shelf=False), out)  # -3.0 dB
    if 9000.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-2.75, 9000.0, 0.707, sr, shelf=True), out)  # -5.5 dB
    if sr > 30000:
        sos_lp = butter(3, 13800.0, btype="lowpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_lp, out)
    # Smooth 30 ms RMS window eliminates pitch-rate modulation buzz
    out = soft_downward_expander(
        out, sr,
        threshold_db=-36.0, max_atten_db=-16.0, ratio=2.0,
        attack_ms=18.0, release_ms=140.0, lookahead_ms=8.0, rms_win_ms=30.0,
    )
    out = gentle_compressor(out, sr, threshold_db=-18.0, ratio=2.0)
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.99:
        out *= 0.99 / peak
    return out


def apply_studio_df3_nopf(audio: np.ndarray, sr: int) -> np.ndarray:
    """Gentle DeepFilterNet3 (post_filter=False, atten_lim_db=10.0) + zero-phase EQ + smooth 30 ms expander."""
    _patch_torchaudio_backend_stub()
    import torch
    from torchaudio.functional import resample as ta_resample
    from df.enhance import enhance

    model, df_state = _init_df3(post_filter=False)
    df_sr = df_state.sr()

    x = audio.astype(np.float32, copy=True)
    if x.ndim > 1:
        x = x.mean(axis=1)
    t = torch.from_numpy(x).unsqueeze(0)
    if sr != df_sr:
        t = ta_resample(t, sr, df_sr)
    rms_in = float(torch.sqrt(torch.mean(t ** 2) + 1e-12).item())
    with torch.inference_mode():
        y = enhance(model, df_state, t, pad=True, atten_lim_db=10.0)
    if sr != df_sr:
        y = ta_resample(y, df_sr, sr)
    out = y.squeeze(0).cpu().numpy().astype(np.float64)
    if len(out) > len(x):
        out = out[: len(x)]
    elif len(out) < len(x):
        out = np.pad(out, (0, len(x) - len(out)))

    sos_hp = butter(2, 80.0, btype="highpass", fs=sr, output="sos")
    out = sosfiltfilt(sos_hp, out)
    if 6500.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-1.25, 6500.0, 0.85, sr, shelf=False), out)  # -2.5 dB
    if 9500.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-2.0, 9500.0, 0.707, sr, shelf=True), out)   # -4.0 dB
    if sr > 30000:
        sos_lp = butter(3, 14000.0, btype="lowpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_lp, out)
    out = soft_downward_expander(
        out, sr,
        threshold_db=-38.0, max_atten_db=-16.0, ratio=2.0,
        attack_ms=18.0, release_ms=140.0, lookahead_ms=8.0, rms_win_ms=30.0,
    )
    out = gentle_compressor(out, sr, threshold_db=-18.0, ratio=2.0)

    rms_out = float(np.sqrt(np.mean(out ** 2) + 1e-12))
    if rms_out > 1e-6 and rms_in > 1e-6:
        out *= (rms_in / rms_out)
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.99:
        out *= 0.99 / peak
    return out


def _smoothstep(x: np.ndarray) -> np.ndarray:
    c = np.clip(x, 0.0, 1.0)
    return c * c * (3.0 - 2.0 * c)


def suppress_breath_air(
    x: np.ndarray,
    sr: int,
    split_hz: float = 3200.0,
    max_atten_db: float = 10.0,
    attack_ms: float = 14.0,
    release_ms: float = 95.0,
    rms_win_ms: float = 25.0,
) -> np.ndarray:
    """Zero-phase high-band dynamic de-breather: softens breathy air tails while keeping crisp consonants."""
    sos_hf = butter(2, split_hz, btype="highpass", fs=sr, output="sos")
    hf = sosfiltfilt(sos_hf, x)
    lf = x - hf

    win = max(1, int(sr * (rms_win_ms / 1000.0)))
    kernel = np.ones(win, dtype=np.float64) / win
    lf_rms = np.sqrt(np.convolve(lf * lf, kernel, mode="same") + 1e-18)
    hf_rms = np.sqrt(np.convolve(hf * hf, kernel, mode="same") + 1e-18)
    lf_db = 20.0 * np.log10(lf_rms + 1e-12)
    hf_db = 20.0 * np.log10(hf_rms + 1e-12)

    quiet_lf = _smoothstep((-26.0 - lf_db) / 10.0)
    breath_ratio = _smoothstep(((hf_db - lf_db) - (-14.0)) / 8.0)
    not_loud_sib = 1.0 - _smoothstep((hf_db - (-22.0)) / 5.0)
    target_gain_db = -abs(max_atten_db) * quiet_lf * breath_ratio * not_loud_sib

    hop = max(1, int(sr * 0.001))
    n_blocks = (len(x) + hop - 1) // hop
    block_gain = np.array(
        [target_gain_db[i * hop : min((i + 1) * hop, len(x))].max() for i in range(n_blocks)],
        dtype=np.float64,
    )
    a_att = math.exp(-1.0 / max(1.0, attack_ms))
    a_rel = math.exp(-1.0 / max(1.0, release_ms))
    smoothed = np.empty_like(block_gain)
    g = block_gain[0]
    for i in range(n_blocks):
        tg = block_gain[i]
        coeff = a_att if tg > g else a_rel
        g = coeff * g + (1.0 - coeff) * tg
        smoothed[i] = g
    gain_db = np.interp(np.linspace(0, n_blocks - 1, len(x)), np.arange(n_blocks), smoothed)
    return lf + hf * (10.0 ** (gain_db / 20.0))


def apply_studio_pure(audio: np.ndarray, sr: int) -> np.ndarray:
    """100% zero-phase EQ + compress FIRST + dynamic HF de-breather + deep expander + active loudness norm."""
    out = audio.astype(np.float64, copy=True)
    if out.ndim > 1:
        out = out.mean(axis=1)
    # 1. Zero-phase HPF (85 Hz)
    sos_hp = butter(2, 85.0, btype="highpass", fs=sr, output="sos")
    out = sosfiltfilt(sos_hp, out)
    # 2. Zero-phase vocal clarity & de-breath EQ (half dB per pass for sosfiltfilt)
    out = sosfiltfilt(_sos_biquad(0.4, 210.0, 0.85, sr, shelf=False), out)       # +0.8 dB warm body
    out = sosfiltfilt(_sos_biquad(0.35, 2200.0, 1.0, sr, shelf=False), out)       # +0.7 dB clarity
    if 4800.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-1.3, 4800.0, 1.0, sr, shelf=False), out)   # -2.6 dB breath band
    if 6800.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-1.9, 6800.0, 0.9, sr, shelf=False), out)   # -3.8 dB sibilance/hiss
    if 9000.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-3.5, 9000.0, 0.707, sr, shelf=True), out)  # -7.0 dB shelf
    if sr > 30000:
        sos_lp = butter(4, 13200.0, btype="lowpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_lp, out)
    # 3. Gentle compressor FIRST so RMS makeup never lifts quiet noise/breath tails
    out = gentle_compressor(out, sr, threshold_db=-17.0, ratio=2.0)
    # 4. Zero-phase high-band dynamic de-breather
    out = suppress_breath_air(out, sr, split_hz=3200.0, max_atten_db=10.0)
    # 5. Deep smooth downward expander LAST for studio-black pause floor
    out = soft_downward_expander(
        out, sr,
        threshold_db=-31.5, max_atten_db=-26.0, ratio=2.8,
        attack_ms=14.0, release_ms=110.0, lookahead_ms=7.0, rms_win_ms=28.0,
    )
    # 6. Active-speech loudness normalization toward -19.5 dBFS (clamped [0.65, 1.55])
    hop = max(1, int(sr * 0.02))
    n = len(out) // hop
    if n >= 2:
        frames = out[: n * hop].reshape(n, hop)
        frms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
        fdb = 20.0 * np.log10(frms + 1e-12)
        active = fdb > -32.0
        if np.any(active):
            act_rms = float(np.sqrt(np.mean(frames[active] ** 2) + 1e-12))
            target_rms = 10.0 ** (-19.5 / 20.0)
            gain = max(0.65, min(1.55, target_rms / max(act_rms, 1e-6)))
            out *= gain
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.98:
        out *= 0.98 / peak
    return out


def apply_studio_pure_v2(audio: np.ndarray, sr: int, atten_lim_db: float = 14.0) -> np.ndarray:
    """DF3 (post_filter=False, zero metallic artifacts) + studio_pure zero-phase EQ/de-breath + deep pause gate."""
    out = audio.astype(np.float64, copy=True)
    if out.ndim > 1:
        out = out.mean(axis=1)
    # 1. Gentle neural speech enhancement FIRST (no post_filter => no metallic/watery artifacts)
    try:
        _patch_torchaudio_backend_stub()
        import torch
        from torchaudio.functional import resample as ta_resample
        from df.enhance import enhance

        model, df_state = _init_df3(post_filter=False)
        df_sr = df_state.sr()  # 48000
        t = torch.from_numpy(out.astype(np.float32)).unsqueeze(0)
        if sr != df_sr:
            t = ta_resample(t, sr, df_sr)
        rms_in = float(torch.sqrt(torch.mean(t ** 2) + 1e-12).item())
        with torch.inference_mode():
            y = enhance(model, df_state, t, pad=True, atten_lim_db=atten_lim_db)
        if sr != df_sr:
            y = ta_resample(y, df_sr, sr)
        enh = y.squeeze(0).cpu().numpy().astype(np.float64)
        if len(enh) > len(out):
            enh = enh[: len(out)]
        elif len(enh) < len(out):
            enh = np.pad(enh, (0, len(out) - len(enh)))
        rms_out = float(np.sqrt(np.mean(enh ** 2) + 1e-12))
        if rms_out > 1e-6 and rms_in > 1e-6:
            enh *= rms_in / rms_out
        out = enh
    except Exception as e:
        print(f"[studio_pure_v2] DF3 fallback to DSP: {type(e).__name__}: {e}", flush=True)
    # 2. Zero-phase HPF (90 Hz) to remove sub-bass rumble / BGM thump
    sos_hp = butter(2, 90.0, btype="highpass", fs=sr, output="sos")
    out = sosfiltfilt(sos_hp, out)
    # 3. Zero-phase vocal clarity & de-hiss EQ (half dB per pass for sosfiltfilt)
    out = sosfiltfilt(_sos_biquad(0.35, 210.0, 0.85, sr, shelf=False), out)       # +0.7 dB warm body
    out = sosfiltfilt(_sos_biquad(0.35, 2200.0, 1.0, sr, shelf=False), out)       # +0.7 dB clarity
    if 4800.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-1.4, 4800.0, 1.0, sr, shelf=False), out)   # -2.8 dB breath band
    if 6800.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-2.1, 6800.0, 0.9, sr, shelf=False), out)   # -4.2 dB sibilance/hiss
    if 9000.0 < sr / 2:
        out = sosfiltfilt(_sos_biquad(-3.75, 9000.0, 0.707, sr, shelf=True), out) # -7.5 dB shelf
    if sr > 30000:
        sos_lp = butter(4, 13000.0, btype="lowpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_lp, out)
    # 4. Gentle compressor FIRST so RMS makeup never lifts quiet noise/breath tails
    out = gentle_compressor(out, sr, threshold_db=-17.0, ratio=2.0)
    # 5. Zero-phase high-band dynamic de-breather
    out = suppress_breath_air(out, sr, split_hz=3100.0, max_atten_db=11.5)
    # 6. Deep smooth downward expander LAST for studio-black pause floor
    out = soft_downward_expander(
        out, sr,
        threshold_db=-29.5, max_atten_db=-32.0, ratio=3.2,
        attack_ms=14.0, release_ms=105.0, lookahead_ms=7.0, rms_win_ms=28.0,
    )
    # 7. Active-speech loudness normalization toward -19.5 dBFS (clamped [0.65, 1.55])
    hop = max(1, int(sr * 0.02))
    n = len(out) // hop
    if n >= 2:
        frames = out[: n * hop].reshape(n, hop)
        frms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
        fdb = 20.0 * np.log10(frms + 1e-12)
        active = fdb > -32.0
        if np.any(active):
            act_rms = float(np.sqrt(np.mean(frames[active] ** 2) + 1e-12))
            target_rms = 10.0 ** (-19.5 / 20.0)
            gain = max(0.65, min(1.55, target_rms / max(act_rms, 1e-6)))
            out *= gain
    peak = float(np.max(np.abs(out), initial=0.0))
    if peak > 0.98:
        out *= 0.98 / peak
    return out


def shape_expressive_prosody(
    audio: np.ndarray,
    sr: int,
    *,
    emotion: str = "neutral",
    text: str = "",
    vad: dict | None = None,
) -> np.ndarray:
    """Fast CPU Praat TD-PSOLA prosody & tail-contour shaping (preserves 48 kHz studio clarity)."""
    import re as _re

    emo = str(emotion or "neutral").strip().lower()
    t = str(text or "").strip()
    if len(audio) < int(sr * 0.35):
        return audio

    is_question_end = bool(
        _re.search(r"[？?]\s*[」”』’）\)]*$", t)
        or _re.search(r"(吗|么|呢|真的假的|真的吗|对不对|好不好|是不是|不会吧|怎么回事)[。！!？?~～]*$", t)
    )
    is_rhetorical_fierce = bool(
        emo == "fierce"
        and (
            is_question_end
            or _re.search(r"(有病吧|活了吧|怎么这么区|闹麻了|干嘛呀|干嘛呢)[。！!？?]*$", t)
        )
    )
    is_exclaim_end = bool(_re.search(r"[！!]\s*[」”』’）\)]*$", t))
    has_mid_question = bool(len(t) > 2 and ("？" in t[:-2] or "?" in t[:-2]))

    if emo == "neutral" and not is_question_end and not is_exclaim_end and not has_mid_question:
        return audio

    try:
        import parselmouth
        from parselmouth.praat import call as p_call

        out = audio.astype(np.float64, copy=True)
        if out.ndim > 1:
            out = out.mean(axis=1)
        orig_len = len(out)

        snd = parselmouth.Sound(out, sampling_frequency=float(sr))
        manip = p_call(snd, "To Manipulation", 0.01, 100.0, 620.0)
        pt = p_call(manip, "Extract pitch tier")
        n_pts = int(p_call(pt, "Get number of points"))
        if n_pts < 6:
            return audio

        ts = np.array([float(p_call(pt, "Get time from index", i + 1)) for i in range(n_pts)], dtype=np.float64)
        f0s = np.array([float(p_call(pt, "Get value at index", i + 1)) for i in range(n_pts)], dtype=np.float64)
        span = float(ts[-1] - ts[0])
        if span < 0.20 or np.any(f0s <= 0.0):
            return audio

        f0_med = float(np.median(f0s))
        t_start = float(ts[0])
        t_end = float(ts[-1])

        vad_boost = 0.0
        if isinstance(vad, dict):
            try:
                arousal = max(0.0, min(1.0, float(vad.get("arousal", 0.5))))
                intensity = max(0.0, min(1.0, float(vad.get("intensity", 0.5))))
                vad_boost = (arousal - 0.5) * intensity
            except (TypeError, ValueError):
                vad_boost = 0.0

        onset_lift_st = 0.0
        win_onset = min(0.32, 0.28 * span)
        gain_db = 0.0
        presence_db = 0.0
        fierce_imperative = False

        if emo == "fierce":
            pitch_scale = float(np.clip(1.16 + 0.06 * vad_boost, 1.12, 1.20))
            pitch_shift_st = 0.15 + 0.10 * max(0.0, vad_boost)
            onset_lift_st = 0.55
            win_tail = min(0.36, 0.34 * span)
            if is_question_end or is_rhetorical_fierce:
                tail_st = 2.4
            else:
                tail_st = -1.15
                fierce_imperative = True
            presence_db = 0.5
            gain_db = 0.8
        elif emo == "curious" or is_question_end:
            pitch_scale = 1.10
            pitch_shift_st = 0.0
            win_tail = min(0.38, 0.36 * span)
            tail_st = 3.0
        elif emo in ("happy", "playful"):
            pitch_scale = float(np.clip(1.10 + 0.05 * vad_boost, 1.08, 1.15))
            pitch_shift_st = 0.05
            onset_lift_st = 0.20
            win_tail = min(0.34, 0.32 * span)
            tail_st = 2.5 if is_question_end else (1.4 if (emo == "playful" or is_exclaim_end) else 1.0)
        elif emo in ("gentle", "soft_low"):
            pitch_scale = 0.95
            pitch_shift_st = -0.08
            win_tail = min(0.38, 0.34 * span)
            tail_st = 1.8 if is_question_end else -0.9
            gain_db = -0.8
        else:
            pitch_scale = 1.03
            pitch_shift_st = 0.0
            win_tail = min(0.36, 0.34 * span)
            tail_st = 2.5 if is_question_end else 0.8

        # Optional mid-sentence question rise right before first internal pause gap
        mid_rise_end = None
        if has_mid_question:
            for i in range(n_pts - 1):
                if (ts[i + 1] - ts[i]) >= 0.18 and ts[i] < (t_end - 0.45):
                    mid_rise_end = float(ts[i])
                    break

        new_pt = p_call("Create PitchTier", "expressive", 0.0, float(orig_len) / float(sr))
        for ti, fi in zip(ts, f0s):
            st = 12.0 * np.log2(fi / f0_med)
            st_new = st * pitch_scale + pitch_shift_st
            if onset_lift_st != 0.0 and win_onset > 1e-4:
                dt_start = ti - t_start
                if 0.0 <= dt_start < win_onset:
                    u0 = dt_start / win_onset
                    st_new += onset_lift_st * ((1.0 - u0) ** 1.5)
            if mid_rise_end is not None and (mid_rise_end - 0.25) <= ti <= mid_rise_end:
                um = (ti - (mid_rise_end - 0.25)) / 0.25
                st_new += 2.0 * (um * um)
            if win_tail > 1e-4 and ti >= (t_end - win_tail):
                ut = max(0.0, min(1.0, (ti - (t_end - win_tail)) / win_tail))
                if fierce_imperative:
                    st_new += 0.9 * np.sin(np.pi * ut) - 1.15 * (ut * ut)
                else:
                    st_new += tail_st * (ut * ut)
            f0_new = float(np.clip(f0_med * (2.0 ** (st_new / 12.0)), 115.0, 560.0))
            p_call(new_pt, "Add point", float(ti), f0_new)

        p_call([manip, new_pt], "Replace pitch tier")
        resyn = p_call(manip, "Get resynthesis (overlap-add)")
        y = np.asarray(resyn.values[0], dtype=np.float64)
        if len(y) > orig_len:
            y = y[:orig_len]
        elif len(y) < orig_len:
            y = np.pad(y, (0, orig_len - len(y)))

        if presence_db != 0.0 and 2500.0 < sr / 2:
            y = sosfiltfilt(_sos_biquad(presence_db * 0.5, 2500.0, 1.1, sr, shelf=False), y)
        if gain_db != 0.0:
            y *= 10.0 ** (gain_db / 20.0)

        peak = float(np.max(np.abs(y), initial=0.0))
        if peak > 0.97:
            y *= 0.97 / peak
        return y
    except Exception as e:
        print(f"[prosody] shape_expressive_prosody fallback: {type(e).__name__}: {e}", flush=True)
        return audio


def apply_dialogue_plus(audio: np.ndarray, sr: int) -> np.ndarray:
    """Light 48 kHz processing for the natural voice. Preserve consonants and pauses."""
    if sr != 48000 or audio.ndim != 1 or audio.size < 48 or not np.isfinite(audio).all():
        raise ValueError("自然对话需要有效的 48 kHz 单声道音频")
    out = sosfiltfilt(butter(2, 85, fs=sr, btype="highpass", output="sos"), audio.astype("float64"))
    # The zero-phase forward/backward pair doubles the individual filter gain.
    for gain, hz, q, shelf in (
        (0.35, 230, 0.85, False), (-0.55, 590, 0.85, False), (0.65, 2850, 0.86, False),
        (1.75, 5100, 0.8, False), (-0.65, 7100, 1.35, False), (-3.0, 11500, 0.71, True),
    ):
        out = sosfiltfilt(_sos_biquad(gain * 0.5, hz, q, sr, shelf=shelf), out)
    out = sosfiltfilt(butter(4, 14800, fs=sr, btype="lowpass", output="sos"), out)
    out = gentle_compressor(out, sr, threshold_db=-17.5, ratio=1.7)
    out = suppress_breath_air(out, sr, split_hz=5200, max_atten_db=3.5)
    out = soft_downward_expander(out, sr, threshold_db=-35, max_atten_db=-20, ratio=2.3,
                                attack_ms=15, release_ms=102, lookahead_ms=6, rms_win_ms=25)
    frame = round(sr * 0.02)
    frames = out[:len(out) // frame * frame].reshape(-1, frame)
    active = frames[np.sqrt(np.mean(frames * frames, axis=1)) > 0.022]
    rms = max(0.0001, float(np.sqrt(np.mean(active ** 2)))) if len(active) else 0.1
    scale = min(1.6, max(0.65, 0.106 / rms), 0.94 / max(1e-8, float(np.abs(out).max())))
    return out * scale


def purify_wav(audio: np.ndarray, sr: int, profile: str) -> np.ndarray:
    if profile == "dialogue_plus":
        return apply_dialogue_plus(audio, sr)
    if profile == "studio_pure_v2":
        return apply_studio_pure_v2(audio, sr, atten_lim_db=14.0)
    if profile == "studio_pure":
        return apply_studio_pure(audio, sr)
    if profile == "studio_natural":
        return apply_studio_natural(audio, sr)
    if profile == "studio_df3_nopf":
        return apply_studio_df3_nopf(audio, sr)
    if profile == "studio_dsp":
        return apply_studio_dsp(audio, sr)
    if profile == "studio_df3":
        return apply_studio_df3(audio, sr, atten_lim_db=None, with_expander=True, gentle_eq=True)
    if profile == "studio_df3_20":
        return apply_studio_df3(audio, sr, atten_lim_db=20.0, with_expander=True, gentle_eq=True)
    if profile == "studio_df3_pure":
        return apply_studio_df3(audio, sr, atten_lim_db=None, with_expander=False, gentle_eq=False)
    if profile == "studio_df3_clean":
        # DF3 + targeted hiss shelf + soft expander for ultra-clean studio feel
        out = apply_studio_df3(audio, sr, atten_lim_db=None, with_expander=False, gentle_eq=False)
        sos_hp = butter(2, 80.0, btype="highpass", fs=sr, output="sos")
        out = sosfiltfilt(sos_hp, out)
        if 5800.0 < sr / 2:
            b, a = biquad_coeffs(-3.0, 5800.0, 0.9, sr, shelf=False)
            out = lfilter(b, a, out)
        if 8500.0 < sr / 2:
            b, a = biquad_coeffs(-5.5, 8500.0, 0.707, sr, shelf=True)
            out = lfilter(b, a, out)
        if sr > 30000:
            sos_lp = butter(3, 14000.0, btype="lowpass", fs=sr, output="sos")
            out = sosfiltfilt(sos_lp, out)
        out = soft_downward_expander(out, sr, threshold_db=-38.0, max_atten_db=-24.0, ratio=3.0)
        out = gentle_compressor(out, sr, threshold_db=-18.0, ratio=2.0)
        peak = float(np.max(np.abs(out), initial=0.0))
        if peak > 0.99:
            out *= 0.99 / peak
        return out
    raise ValueError(f"Unknown studio profile: {profile}")


def spectral_detail(a: np.ndarray, sr: int) -> dict:
    if a.ndim > 1:
        a = a.mean(axis=1)
    hop = int(sr * 0.02)
    n = len(a) // hop
    frames = a[: n * hop].reshape(n, hop)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms + 1e-12)
    active = rms > 10.0 ** (-42.0 / 20.0)
    if not np.any(active):
        active = np.ones(n, dtype=bool)
    win = np.hanning(hop)
    freqs = np.fft.rfftfreq(hop, 1.0 / sr)
    pwr = np.mean(np.abs(np.fft.rfft(frames[active] * win, axis=1)) ** 2, axis=0)
    tot = float(pwr[(freqs > 80) & (freqs < 16000)].sum()) + 1e-12
    band = pwr[(freqs >= 4000) & (freqs < 10000)] + 1e-18
    flat = float(np.exp(np.mean(np.log(band))) / np.mean(band))
    q_db = db[(db > -90.0) & (db < -35.0)]
    q_med = float(np.median(q_db)) if len(q_db) else -99.0
    floor10 = float(np.percentile(db, 10))
    return {
        "q_med_db": round(q_med, 2),
        "floor10_db": round(floor10, 2),
        "b_2p5_4p5k": round(float(pwr[(freqs >= 2500) & (freqs < 4500)].sum() / tot), 5),
        "b_4p5_7p5k": round(float(pwr[(freqs >= 4500) & (freqs < 7500)].sum() / tot), 5),
        "b_7p5_12k": round(float(pwr[(freqs >= 7500) & (freqs < 12000)].sum() / tot), 5),
        "b_12_16k": round(float(pwr[(freqs >= 12000) & (freqs < 16000)].sum() / tot), 5),
        "flat_4_10k": round(flat, 4),
    }


def selftest_and_build_ref():
    out_dir = ROOT / "refs_opt"
    out_dir.mkdir(parents=True, exist_ok=True)
    sample = ROOT / "voice-auditions-opt/v5turbo_m115_s4-3.wav"
    audio, sr = sf.read(sample, dtype="float64")
    print("=== Testing studio profiles on v5turbo_m115_s4-3.wav ===", flush=True)
    print("  raw            :", json.dumps(spectral_detail(audio, sr)), flush=True)
    df3_ok = False
    for prof in ("studio_dsp", "studio_df3", "studio_df3_20", "studio_df3_clean"):
        try:
            t0 = time.perf_counter()
            y = purify_wav(audio, sr, prof)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            print(f"  {prof:15s}: {dt_ms:6.1f}ms {json.dumps(spectral_detail(y, sr))}", flush=True)
            if prof.startswith("studio_df3"):
                df3_ok = True
                # Time warm second call
                t0 = time.perf_counter()
                _ = purify_wav(audio, sr, prof)
                print(f"    (warm call: {(time.perf_counter() - t0)*1000.0:.1f}ms)", flush=True)
        except Exception as e:
            print(f"  {prof:15s}: FAILED ({type(e).__name__}: {e})", flush=True)

    # Also build hazel_ref_studio.wav from original hazel_ref.wav (never modify original!)
    ref_audio, ref_sr = sf.read(REF_ORIG, dtype="float64")
    ref_prof = "studio_df3_pure" if df3_ok else "studio_dsp"
    ref_clean = purify_wav(ref_audio, ref_sr, ref_prof)
    ref_out = out_dir / "hazel_ref_studio.wav"
    sf.write(ref_out, ref_clean, ref_sr, format="WAV", subtype="PCM_16")
    print(f"\n=== Built {ref_out} using {ref_prof} ===", flush=True)
    print("  ref orig  :", json.dumps(spectral_detail(ref_audio, ref_sr)), flush=True)
    print("  ref studio:", json.dumps(spectral_detail(ref_clean, ref_sr)), flush=True)

    # Check speaker cosine vs original reference via ERes2NetV2 (CPU)
    import torch
    from torchaudio.functional import resample as ta_resample

    old_src = Path(os.environ.get("HZM_GSV_ROOT", ROOT.parent / "local" / "GPT-SoVITS")).resolve()
    os.chdir(old_src)
    sys.path[:0] = [str(old_src / "GPT_SoVITS"), str(old_src / "GPT_SoVITS/eres2net")]
    from sv import SV

    verifier = SV("cpu", False)

    @torch.inference_mode()
    def emb(a, s):
        w = torch.from_numpy(a.astype(np.float32))
        if s != 16000:
            w = ta_resample(w, s, 16000)
        v = verifier.compute_embedding3(w.unsqueeze(0)).cpu().numpy().reshape(-1)
        return v / np.linalg.norm(v)

    cos_ref = float(np.dot(emb(ref_audio, ref_sr), emb(ref_clean, ref_sr)))
    print(f"  ref studio cosine_vs_orig = {cos_ref:.5f}", flush=True)
    if df3_ok:
        y_df3 = purify_wav(audio, sr, "studio_df3_clean")
        print(f"  m115-3 df3_clean cosine_vs_raw = {float(np.dot(emb(audio, sr), emb(y_df3, sr))):.5f}", flush=True)
    y_dsp = purify_wav(audio, sr, "studio_dsp")
    print(f"  m115-3 dsp       cosine_vs_raw = {float(np.dot(emb(audio, sr), emb(y_dsp, sr))):.5f}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()
    if args.selftest:
        selftest_and_build_ref()


if __name__ == "__main__":
    main()
