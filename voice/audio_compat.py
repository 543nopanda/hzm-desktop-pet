"""Read the v5 reference WAV without a separate TorchCodec runtime."""
import os
from pathlib import Path


def _prepare_nltk():
    folder = Path(__file__).resolve().parents[1] / "local" / "nltk_data"
    os.environ.setdefault("NLTK_DATA", str(folder))
    import nltk
    if str(folder) not in nltk.data.path:
        nltk.data.path.insert(0, str(folder))


def _patch_torchaudio_io():
    import torch
    import torchaudio
    import soundfile
    original = torchaudio.load

    def load(uri, frame_offset=0, num_frames=-1, normalize=True, channels_first=True, **kwargs):
        if normalize and isinstance(uri, (str, Path)) and str(uri).lower().endswith(".wav"):
            data, rate = soundfile.read(uri, start=frame_offset, frames=num_frames,
                                        dtype="float32", always_2d=True)
            return torch.from_numpy((data.T if channels_first else data).copy()), rate
        return original(uri, frame_offset, num_frames, normalize, channels_first, **kwargs)

    torchaudio.load = load

def prepare_inference():
    import sys
    import types
    import jieba
    import jieba.posseg
    sys.modules.setdefault("jieba_fast", jieba)
    sys.modules.setdefault("jieba_fast.posseg", jieba.posseg)
    # tools.my_utils imports Gradio only for the optional training UI.
    import importlib.util
    if "gradio" not in sys.modules and importlib.util.find_spec("gradio") is None:
        sys.modules["gradio"] = types.ModuleType("gradio")
