"""Deterministic prompt selection for the v5Dev natural conversation profile."""
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

MODEL_ID = "hazel-v5dev-natural-s164-mid8-v1"
MODEL_LABEL = "灰泽满 GPT-SoVITS v5Dev · 自然对话"
PROMPTS = {"neutral", "gentle", "soft_low", "happy", "playful", "fierce", "name", "tone"}
EMOTIONS = (PROMPTS - {"name", "tone"}) | {"curious"}
INTRO = r"(?:我是|我叫|这里是)灰泽满"
PUNCTUATION = r"[。！？.!?，,\s]"


@dataclass(frozen=True)
class Route:
    prompt: str
    use_tone: bool = True
    seed: int = 42
    connected: bool = False

    def prepare(self, text):
        if self.connected:
            # Preserve the displayed text and let the model say both clauses in one pass.
            return re.sub(r"^(" + INTRO + r")。(?=\S)", r"\1，", text)
        return text

    def sampling(self, defaults):
        settings = dict(defaults, seed=self.seed)
        if self.connected:
            settings.update(temperature=0.735, top_k=11, top_p=0.84)
        return settings


def choose_route(text, emotion, seed=42):
    """Condition on the sentence, never on a stored reply or a specific test sentence."""
    if "灰泽满" in text:
        if re.fullmatch(r"\s*" + INTRO + PUNCTUATION + "*", text) or re.fullmatch(
            r"[\s。！？.!?]*灰泽满[\s。！？.!?]*", text
        ):
            return Route("radio", seed=59)
        if re.search(INTRO + r"[。！？.!?，,]\s*\S", text):
            return Route("name", seed=89, connected=True)
        at_end = re.search("灰泽满" + PUNCTUATION + "*$", text)
        return Route("name", use_tone=not (at_end or re.search(INTRO, text)))
    if emotion == "neutral":
        return Route("neutral", seed=638)
    if emotion == "gentle":
        return Route("gentle", seed=207)
    if emotion == "playful":
        return Route("playful")
    return Route(emotion, use_tone=emotion != "soft_low", seed=seed)


def load_references(model_dir, presets, radio):
    """Only bundled, verified prompt files can be selected. Never accept paths from a request."""
    folder = Path(model_dir) / "natural"
    catalog = json.loads((folder / "references.json").read_text("utf8"))
    if set(catalog) != PROMPTS or set(presets) != EMOTIONS:
        raise ValueError("自然对话缺少参考音配置")
    refs = {"radio": radio, "curious": (presets["curious"]["path"], presets["curious"]["text"])}
    for key in sorted(PROMPTS):
        entry = catalog[key]
        path = folder / (key + ".wav")
        if not entry["text"].strip() or hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
            raise ValueError(f"参考音或文字校验失败 {path.name}")
        refs[key] = (path, entry["text"])
    return refs
