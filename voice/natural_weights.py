"""Load the v5Dev conversation update without serializing a second checkpoint.

The archive contains only bytewise XORs of named FP16 tensors from the published
e6 checkpoint. No pickle, tensor shape, path or executable code is read from it.
"""
import hashlib
import json
import lzma
import sys
from pathlib import Path

MODEL = Path(__file__).resolve().parent / "model" / "natural"
DELTA = MODEL / "gpt-e6-s164.xz"
INDEX = MODEL / "weights.json"


def file_digest(path):
    with Path(path).open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def tensor_bytes(tensor):
    import torch

    if tensor.dtype != torch.float16 or sys.byteorder != "little":
        raise ValueError("自然对话权重需要小端 FP16 参数")
    return tensor.detach().cpu().contiguous().numpy().view("uint8").reshape(-1)


def state_digest(state):
    digest = hashlib.sha256()
    for name, tensor in sorted(state.items()):
        digest.update(name.encode("utf8") + b"\0")
        digest.update(str(tuple(tensor.shape)).encode("ascii") + b"\0")
        digest.update(tensor_bytes(tensor))
    return digest.hexdigest()


def verify_archive(path=DELTA, index_path=INDEX):
    info = json.loads(Path(index_path).read_text("utf8"))
    if info.get("format") != "fp16-xor-planes-v1" or file_digest(path) != info["sha256"]:
        raise ValueError("自然对话增量权重不完整，请重新获取本版 voice/model/natural")
    return info


def apply_delta(module, path=DELTA, index_path=INDEX):
    """Patch a newly loaded model before its first request. Never change the e6 file."""
    import numpy as np
    import torch

    info = verify_archive(path, index_path)
    state = module.state_dict()
    names = info["changed"]
    if not names or names != sorted(set(names)) or not set(names) <= state.keys():
        raise ValueError("增量参数名不匹配")
    if state_digest(state) != info["before"]:
        raise ValueError("GPT 参数不匹配，请使用安装器校验的 expressive dry GPT e6")
    with torch.no_grad(), lzma.open(path, "rb") as src:
        for name in names:
            param = state[name]
            n = param.numel() * 2
            diff = src.read(n)
            if len(diff) != n:
                raise ValueError("自然对话权重缺少数据")
            planes = np.frombuffer(diff, dtype=np.uint8).reshape(2, -1)
            bits = np.bitwise_xor(tensor_bytes(param).reshape(-1, 2), planes.T)
            decoded = np.ascontiguousarray(bits).view("<f2").reshape(tuple(param.shape))
            if not np.isfinite(decoded).all():
                raise ValueError("增量权重还原结果异常")
            param.copy_(torch.from_numpy(decoded))
        if src.read(1):
            raise ValueError("增量权重包含多余数据")
    if state_digest(state) != info["after"]:
        raise ValueError("自然对话 GPT 参数校验失败")
    return info["after"]


def export_delta(base, target, folder):
    """Export two trusted local state dicts as a data-only, reversible update."""
    import numpy as np

    if base.keys() != target.keys():
        raise ValueError("两套参数的层名不同")
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / DELTA.name
    names = []
    with lzma.open(path, "xb", preset=3) as dest:
        for name in sorted(base):
            if base[name].shape != target[name].shape:
                raise ValueError(f"参数形状不同 {name}")
            a, b = tensor_bytes(base[name]), tensor_bytes(target[name])
            if np.array_equal(a, b):
                continue
            names.append(name)
            # Group the low/high bytes to improve compression without rounding.
            dest.write(np.bitwise_xor(a, b).reshape(-1, 2).T.tobytes())
    info = {
        "format": "fp16-xor-planes-v1",
        "sha256": file_digest(path),
        "before": state_digest(base),
        "after": state_digest(target),
        "changed": names,
    }
    with (folder / INDEX.name).open("x", encoding="utf8", newline="\n") as out:
        json.dump(info, out, indent=2)
        out.write("\n")
    return info
