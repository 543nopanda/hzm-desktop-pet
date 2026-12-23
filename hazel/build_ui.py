"""Assemble the offline Canvas player. Only the UI folder is included."""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import re
import struct
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
UI = ROOT / "ui"
OUTPUT = ROOT / "haizawa_mitsuru_live2d.html"
MODULES = ("controls", "expressions", "physics", "body", "face", "mesh", "rig",
           "wardrobe", "cream", "fringe", "hair", "filaments", "parts", "looks", "twintails", "accessories", "headwear",
           "hats", "raccoon", "beret", "motion", "render", "performance", "studio", "vocal-gate", "amadeus")


def validate_fringe(manifest: dict, fringe: dict) -> dict[str, tuple[int, int]]:
    """Check every rig attachment before the browser starts a frame."""
    front = next((layer for layer in manifest["layers"]
                  if layer["name"] == fringe.get("source")), None)
    if not front or front.get("file") != "front_hair.png":
        raise ValueError("Expected the supplied front hair source")
    width, height = front["w"], front["h"]
    density = manifest["texture_density"]
    sizes = {"crown": (density * width, density * height)}
    parents = {}

    def numeric(value):
        return type(value) in (int, float) and math.isfinite(value)

    def vector(value, n):
        return isinstance(value, list) and len(value) == n and all(map(numeric, value))

    if not fringe.get("locks") or not fringe.get("cut"):
        raise ValueError("Missing fringe layers or crown cut")
    for part in fringe["locks"]:
        key = part.get("key")
        if not isinstance(key, str) or not re.fullmatch(r"fringe-[a-z][a-z0-9-]*", key) or key in sizes:
            raise ValueError(f"Invalid or repeated fringe layer {key!r}")
        box = part.get("box")
        if not vector(box, 4) or not all(type(v) is int for v in box):
            raise ValueError(f"Expected integer coordinates for {key}")
        x, y, w, h = box
        if min(x, y) < 0 or min(w, h) <= 0 or x + w > width or y + h > height:
            raise ValueError(f"Fringe crop outside source for {key}")
        for anchor in ("root", "tip"):
            point = part.get(anchor)
            if not vector(point, 2) or not (x <= point[0] < x+w and y <= point[1] < y+h):
                raise ValueError(f"Invalid {anchor} for {key}")
        hinge, tip = part.get("hinge"), part["tip"][1]
        if not numeric(hinge) or not part["root"][1] <= hinge < tip:
            raise ValueError(f"Invalid hinge or zero span for {key}")
        if "wrap" in part or "wrapStart" in part:
            start = part.get("wrapStart")
            if not vector(part.get("wrap"), 2) or not numeric(start) or not hinge <= start < tip:
                raise ValueError(f"Invalid wrap range for {key}")
        for field in ("frequency", "damping", "travel", "lift", "depth", "sweep", "lag", "margin"):
            if not numeric(part.get(field)):
                raise ValueError(f"Invalid {field} for {key}")
        if (min(part[f] for f in ("frequency", "damping", "travel", "lift")) <= 0
                or part["lag"] < 0 or part["margin"] not in (-1, 0, 1)):
            raise ValueError(f"Invalid dynamics for {key}")
        if not part.get("label") or not part.get("mask"):
            raise ValueError(f"Missing mask or label for {key}")
        sizes[key] = (density * w, density * h)
        parents[key] = part.get("parent")

    guides = fringe.get("guides")
    if not isinstance(guides, dict) or not parents.keys() <= guides.keys():
        raise ValueError("Missing strand guides")
    for key, guide in guides.items():
        grid = guide.get("grid") if isinstance(guide, dict) else None
        if not vector(grid, 2) or any(type(n) is not int or not 4 <= n <= 240 for n in grid):
            raise ValueError(f"Invalid strand grid for {key}")
        if "compact" in guide:
            compact = guide["compact"]
            if not vector(compact, 2) or any(type(n) is not int or not 3 <= n <= limit
                                             for n, limit in zip(compact, grid)):
                raise ValueError(f"Invalid compact grid for {key}")
        edges = guide.get("edges")
        if not isinstance(edges, list) or len(edges) < 3:
            raise ValueError(f"Incomplete strand path for {key}")
        previous = -1
        for edge in edges:
            if not vector(edge, 3):
                raise ValueError(f"Invalid strand sample for {key}")
            y, left, right = edge
            if not (0 <= y <= height and previous < y and 0 <= left < right <= width):
                raise ValueError(f"Invalid strand edges for {key}")
            previous = y

    # Layer order controls occlusion, so a child may precede its parent.
    for key in parents:
        seen = set()
        node = key
        while node is not None:
            if not isinstance(node, str) or node not in parents or node in seen:
                raise ValueError(f"Unknown or circular parent for {key}")
            seen.add(node)
            node = parents[node]
    return sizes


def validate_png(raw: bytes, name: str, expected: tuple[int, int] | None = None) -> None:
    if len(raw) < 33 or not raw.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"):
        raise ValueError(f"Invalid PNG header for {name}")
    size = struct.unpack_from(">II", raw, 16)
    if expected and size != expected:
        raise ValueError(f"Wrong dimensions for {name}. Expected {expected}, found {size}")
    pos = 8
    pixels = False
    while pos + 12 <= len(raw):
        length = struct.unpack_from(">I", raw, pos)[0]
        tag = raw[pos + 4:pos + 8]
        end = pos + 8 + length
        if end + 4 > len(raw) or zlib.crc32(raw[pos + 4:end]) != struct.unpack_from(">I", raw, end)[0]:
            raise ValueError(f"Damaged PNG chunk in {name}")
        pos = end + 4
        if tag == b"IDAT" and length:
            pixels = True
        if tag == b"IEND":
            if pixels and not length and pos == len(raw):
                return
            break
    raise ValueError(f"Incomplete PNG for {name}")


def read_overrides(folder: Path, index: Path) -> dict[str, str]:
    """Read staged PSD edits. Unmodified models don't require any editor files."""
    if not folder.exists():
        return {}
    files = sorted(folder.glob("*.png"))
    if not files:
        return {}
    layout = json.loads(index.read_text(encoding="utf-8"))
    records = {p["key"]: p for p in layout["parts"]}
    images = {}
    for file in files:
        part = records.get(file.stem)
        if not part or not re.fullmatch("[a-z0-9_-]+", file.stem):
            raise ValueError(f"Unknown override: {file.name}")
        if part.get("dynamic"):
            raise ValueError(f"Dynamic pose only. Edit ui/face.js for {file.name}")
        raw = file.read_bytes()
        validate_png(raw, file.name, (part["width"], part["height"]))
        images[file.stem] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
    return images


def build() -> str:
    manifest = json.loads((UI / "manifest.json").read_text(encoding="utf-8"))
    fringe = json.loads((UI / "fringe.json").read_text(encoding="utf-8"))
    sizes = validate_fringe(manifest, fringe)
    plates = UI / "hd"
    dataset = json.loads((plates / "source.json").read_text(encoding="utf-8"))
    if dataset["density"] != manifest["texture_density"]:
        raise ValueError("Source resolution does not match the rig")
    parts = plates / "fringe"
    layout = [fringe["cut"], *[[p["key"], p["box"], p["mask"]] for p in fringe["locks"]]]
    checksum = hashlib.sha256((plates / "front_hair.png").read_bytes())
    checksum.update(json.dumps(layout, separators=(",", ":"), ensure_ascii=False).encode())
    stamp = parts / "source.sha256"
    fringe["packed"] = (stamp.is_file() and stamp.read_text().strip() == checksum.hexdigest()
                         and all((parts / f"{name}.png").is_file() for name in sizes))
    manifest["fringe"] = fringe
    # Only the visible base plates are needed. Lids, lips and the head
    # ornaments are drawn from curves and do not use the legacy bitmaps.
    density = manifest["texture_density"]
    files = {layer["file"]: (layer["w"] * density, layer["h"] * density)
             for layer in manifest["layers"] if layer["name"] in {
                 "topwear", "face", "front hair", "back hair", "ponytail_left", "irides-r", "irides-l"}}
    files["jelly.png"] = (45 * density, 39 * density)
    if files.keys() != dataset["files"].keys():
        raise ValueError("Missing or unexpected HD source")
    registry = ROOT / "art" / "hd-onecap" / "layers.json"
    if not registry.is_file():
        registry = ROOT / "art" / "hd-final" / "layers.json"
    overrides = read_overrides(UI / "overrides", registry)
    manifest["overrides"] = list(overrides)
    images = {}
    if fringe["packed"]:
        for key, expected in sizes.items():
            name = f"{key}.png"
            raw = (parts / name).read_bytes()
            validate_png(raw, name, expected)
            images[name] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
    else:
        print("使用前发轮廓实时拆层。运行 node tests/fringe.cjs --layers 后重新打包可内嵌分层图。")
    for name in sorted(files):
        if Path(name).name != name or not name.endswith(".png"):
            raise ValueError(f"Invalid layer name {name!r}")
        raw = (plates / name).read_bytes()
        validate_png(raw, name, files[name])
        if hashlib.sha256(raw).hexdigest() != dataset["files"][name]["sha256"]:
            raise ValueError(f"Source has changed. Use ui/overrides for PSD edits: {name}")
        # Keep verifying the source archive, but the unified bob has no
        # separate crown to decode or register in the player.
        if name != "back_hair.png":
            images[name] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")

    for key, encoded in overrides.items():
        images[f"override/{key}.png"] = encoded

    # Preserve the original plate archive. The fitting room uses its own
    # registered artwork and relies on these pixel coordinates for the UVs.
    for name, size in (("wear/raccoon.png", (1317, 1194)), ("wear/cream.png", (2119, 4000))):
        raw = (UI / name).read_bytes()
        validate_png(raw, name, size)
        if raw[25] != 6:
            raise ValueError(f"{name} must have transparent RGBA edges")
        images[name] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")

    def read(name: str) -> str:
        return (UI / name).read_text(encoding="utf-8").rstrip()

    def js_const(name: str, value: dict) -> str:
        data = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        return f"    const {name} = " + data.replace("<", r"\u003c") + ";"

    template = read("studio.html")
    # One isolated template, stylesheet and script for Electron and the single-file studio.
    desktop = ROOT / "desktop"
    conversation = (desktop / "chat.html").read_text("utf-8").split("<!-- CONVERSATION -->")[1]
    conversation = conversation.split("<!-- END CONVERSATION -->")[0].strip()
    conversation = conversation.replace('<link rel="stylesheet" href="chat.css">',
                                        "<style>" + (desktop / "chat.css").read_text("utf-8") + "</style>")
    # The wearable jelly.png remains in the model atlas, separate from the animated chat avatar.
    for name, mime in (("hazel-chat.png", "png"), ("lvdong.webp", "webp")):
        slot = f'src="{name}"'
        if conversation.count(slot) != 1:
            raise ValueError(f"Expected one chat avatar slot for {name}")
        raw = (desktop / name).read_bytes()
        if mime == "webp" and (raw[:4] != b"RIFF" or raw[8:12] != b"WEBP" or b"ANIM" not in raw):
            raise ValueError("Expected an animated WebP for the default chat avatar")
        avatar = base64.b64encode(raw).decode("ascii")
        conversation = conversation.replace(slot, f'src="data:image/{mime};base64,{avatar}"')
    template = template.replace("<!-- CONVERSATION -->", conversation)
    # The short spoken cue travels with the portable controller. The
    # music belongs to the edited movie, never to a stage connection.
    cue = (UI / "mua.wav").read_bytes()
    if (not cue.startswith(b"RIFF") or cue[8:12] != b"WAVE"
            or not 512 < len(cue) < 96000 or template.count("{{MUA_WAV}}") != 1):
        raise ValueError("Expected one short WAV and one controller audio slot")
    template = template.replace("{{MUA_WAV}}", base64.b64encode(cue).decode("ascii"))
    for key in ("<!-- STYLES -->", "<!-- PLAYER -->"):
        if template.count(key) != 1:
            raise ValueError(f"Missing or repeated UI slot {key}")
    scripts = [(desktop / "chat.js").read_text("utf-8"), read("conversation.js"),
               js_const("MANIFEST", manifest), js_const("IMAGES_B64", images)]
    for module in MODULES:
        scripts.append(f"\n    // ui/{module}.js\n{read(module + '.js')}")
    html = template.replace("<!-- STYLES -->", "<style>\n" + read("studio.css") + "\n  </style>")
    return html.replace("<!-- PLAYER -->", "<script>\n" + "\n".join(scripts) + "\n  </script>") + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="打包自包含的 Live2D 网页")
    parser.add_argument("--check", action="store_true", help="检查已打包的文件与源码是否同步")
    parser.add_argument("--chat", action="store_true", help="生成直接打开聊天窗口的单页")
    parser.add_argument("--demo", action="store_true", help="另存默认打开演出面板的离线单页")
    parser.add_argument("--twins", action="store_true", help="生成默认选中双马尾的单页演示")
    parser.add_argument("--fitting", action="store_true", help="另存浣熊贝雷帽试戴页，默认循环转头与回摆")
    parser.add_argument("--cream", action="store_true", help="另存奶油白裙试穿页")
    parser.add_argument("--bundle", action="store_true", help="打包原版短发演示、短片与银白半框预览")
    args = parser.parse_args()
    if args.chat and any((args.demo, args.twins, args.bundle, args.fitting, args.cream)):
        parser.error("--chat 与演出预览选项分开使用")
    if sum((args.twins, args.bundle, args.fitting, args.cream)) > 1:
        parser.error("--bundle、--twins、--fitting、--cream 使用不同的预览入口，需分开生成")
    if args.bundle or args.twins or args.fitting or args.cream:
        args.demo = True
    content = build()
    if args.chat:
        OUTPUT = ROOT / "preview" / "Hazel-chat.html"
        content = content.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-open-chat>', 1)
        if not args.check:
            OUTPUT.parent.mkdir(exist_ok=True)
    if args.demo:
        name, preset = "Hazel-demo.html", ""
        if args.twins:
            name, preset = "Hazel-twins.html", ' data-initial-hair="twin"'
        elif args.fitting:
            name, preset = "Hazel-fitting.html", ' data-initial-hat="raccoon"'
        elif args.cream:
            name, preset = "Hazel-cream.html", ' data-initial-outfit="cream"'
        OUTPUT = ROOT / "preview" / name
        content = content.replace('<html lang="zh-CN">', f'<html lang="zh-CN" data-demo{preset}>', 1)
        if args.twins:
            content = content.replace("<title>灰泽满 Hazel", "<title>灰泽满双马尾 · Hazel", 1)
        elif args.fitting:
            content = content.replace("<title>灰泽满 Hazel", "<title>灰泽满试帽间 · Hazel", 1)
        elif args.cream:
            content = content.replace("<title>灰泽满 Hazel", "<title>灰泽满奶油白裙 · Hazel", 1)
        if not args.check:
            OUTPUT.parent.mkdir(exist_ok=True)
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != content:
            raise SystemExit("HTML is stale. Run python build_ui.py")
    else:
        tmp = OUTPUT.with_suffix(".html.tmp")
        tmp.write_text(content, encoding="utf-8", newline="\n")
        tmp.replace(OUTPUT)
    print(f"{OUTPUT.name}  {OUTPUT.stat().st_size:,} bytes")
    if args.bundle:
        bundle = OUTPUT.with_name("Hazel-Demo.zip")
        items = [OUTPUT, OUTPUT.with_name("Hazel-love.mp4"), OUTPUT.with_name("Hazel-cover.webp"),
                 OUTPUT.with_name("Hazel-expressions.webp"), OUTPUT.with_name("Hazel-glasses.webp")]
        if not args.check:
            tmp = bundle.with_suffix(".zip.tmp")
            with zipfile.ZipFile(tmp, "w") as z:
                for file in items:
                    z.write(file, file.name, compress_type=zipfile.ZIP_DEFLATED if file.suffix == ".html" else zipfile.ZIP_STORED)
            tmp.replace(bundle)
        with zipfile.ZipFile(bundle) as z:
            if z.namelist() != [p.name for p in items] or any(z.read(p.name) != p.read_bytes() for p in items):
                raise SystemExit("Demo bundle is stale. Run python build_ui.py --bundle")
        print(f"{bundle.name}  {bundle.stat().st_size:,} bytes")
