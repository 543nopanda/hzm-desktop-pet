"""Assemble the private portrait target. No operator dashboard, recordings or Bot configuration."""
from __future__ import annotations
import argparse
from pathlib import Path
import build_ui

BASE = Path(__file__).resolve().parent
OUT = BASE / "desktop"


def before(text: str, mark: str) -> str:
    if mark not in text:
        raise ValueError(f"Missing source boundary {mark!r}")
    return text.split(mark, 1)[0]


def player() -> str:
    # Reuse the exact vetted image and manifest payload from the canonical builder.
    html = build_ui.build()
    cut = html.index("    const MANIFEST = ")
    data = html[cut:html.index("    // ui/controls.js", cut)]
    scripts = ["'use strict';", data]
    for name in build_ui.MODULES:
        if name in ("performance", "studio"):
            continue
        code = (BASE / "ui" / (name + ".js")).read_text(encoding="utf-8")
        if name == "controls":
            code = before(code, "    function buildLayerList(")
        if name == "motion":
            # Keep the actual authored clips and their physics, omit studio DOM
            # bindings, audio cues, export controls and the stress tester.
            code = before(code, "    function reviewStart(") + code[
                code.index("    function sampleFringe("):code.index("    function stopStress(")]
            code = code.replace("if(present)showMotionTime(d,t);", "")
            code = code.replace("document.getElementById('tab-params').classList.contains('hidden')", "true")
        if name == "mesh":
            # Rotated grid gives four distinct offsets along either axis.
            start = code.index("          ' vec2 u=dFdx(tex)*.25")
            end = code.index("          '}',", start)
            code = code[:start] + """
          ' vec2 u=dFdx(tex)*.5, v=dFdy(tex)*.5;',
          ' vec2 a=.75*u+.25*v, b=.25*u-.75*v;',
          ' return .25*(textureGrad(art,tex-a,u,v)+textureGrad(art,tex+a,u,v)',
          '   +textureGrad(art,tex-b,u,v)+textureGrad(art,tex+b,u,v));',
""" + code[end:]
        if name == "rig":
            code = code.replace("density=DENSITY) {", "density=DENSITY) {\n      density=Math.min(density,2);", 1)
        if name == "hair":
            code = code.replace("      const d=1.5;", "      const d=1;")
        if name == "render":
            code = before(code, "    function render(now)")
            code = code.replace("const PLAYBACK_HZ=240;", "const PLAYBACK_HZ=120;")
            code = code.replace("document.getElementById('tab-params').classList.contains('hidden')", "true")
            code = code.replace("document.getElementById('fps-readout').textContent =", "state.desktopRate =")
        if name == "expressions":
            code = code.replace("document.getElementById('tab-params').classList.contains('hidden')", "true")
        if name == "amadeus":
            code = before(code, "    function setAmaStatus(") + "\n" + code[
                code.index("    function stepAmadeusLipSync("):code.index("    function releaseSpeech(")]
        scripts.append(code)
    scripts.append("""
    const performing={stage:false};

    function performFrame(now,advance,dt,canvas,present=true){
      return simulatePose(now,advance,dt,1,canvas,present,state.mouseTrack?1:0);
    }
    """)
    scripts.append((OUT / "engine.js").read_text(encoding="utf-8"))
    scripts.append((OUT / "hazel.js").read_text(encoding="utf-8"))
    return "\n".join(scripts) + "\n"


def build(check=False):
    template = (OUT / "pet.html").read_text(encoding="utf-8")
    a = template.index("  <!-- AVATAR -->")
    b = template.index("  <!-- END AVATAR -->") + len("  <!-- END AVATAR -->")
    html = template[:a] + '  <script src="portrait.js"></script>' + template[b:]
    assert html.count("<input ") == 1 and html.count('<button id="open-chat"') == 1
    jelly = (BASE / "ui" / "hd" / "jelly.png").read_bytes()
    icon = OUT / "jelly.png"
    if check:
        if not icon.is_file() or icon.read_bytes() != jelly:
            raise SystemExit("Stale jelly.png. Run python build_desktop.py")
    else:
        icon.write_bytes(jelly)
    for name, text in [("portrait.js", player()), ("portrait.html", html)]:
        target = OUT / name
        if check:
            if not target.exists() or target.read_text(encoding="utf-8") != text:
                raise SystemExit(f"Stale {name}. Run python build_desktop.py")
        else:
            tmp = target.with_suffix(target.suffix + ".tmp")
            tmp.write_text(text, encoding="utf-8", newline="\n")
            tmp.replace(target)
        print(name, target.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    build(parser.parse_args().check)
