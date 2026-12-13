"""Exercise the dozer with real keys, using only the shipped QA clock.

Set SANDPIT_CHROMIUM, then run python verification/push.py . /tmp/push
Optionally add --against /path/to/an/earlier/checkout to compare physics.
"""
import argparse
import json
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from debut import describe, fingerprint, new_page, start, sync_playwright


# Read the grains independently of the draw. Integrate the height rendered
# above the simulated bed and count the fraction left as separate clods.
MEASURE = """field => {
    const qa = field ? sandpitQA : sandpitTest;
    const stats = field ? qa.stats() : qa.state;
    const list = field ? fallingSand : grainClumps;
    const unit = field ? AREA : area, rig = (field ? vehicles : rigs)[0];
    const blade = field ? tipPoint(rig) : toolPoint(0, rig);
    let carried = 0, residual = 0, front = 0, surface = 0, peak = 0, heightError = 0;
    const layered = typeof bladeDepth !== 'undefined';
    for (let k = 0; k < list.length; k++) {
        const p = list[k], share = layered ? bladeShare[k] : 0;
        const fromBlade = (field ? p.origin : p.kind) === 'blade';
        if (share < 0 || share > 1 || (!fromBlade && share)) throw Error('invalid share');
        if (!fromBlade) continue;
        const v = field ? p.amount * AREA : p.volume;
        carried += v;
        residual += v * (1 - share);
    }
    if (layered) {
        const packed = field ? texels : pixels;
        const sn = Math.sin(rig.yaw), cs = Math.cos(rig.yaw);
        for (let i = 0; i < h.length; i++) {
            const rise = bladeDepth[i];
            if (!Number.isFinite(rise) || rise < 0) throw Error('invalid ridge depth');
            surface += rise * unit;
            peak = Math.max(peak, rise);
            if (!rise) continue;
            const x = (field ? (i%NX)*DX-HX : xx(i)) - blade[0];
            const z = (field ? Math.floor(i/NX)*DX-HZ : zz(i)) - blade[1];
            const d = x*sn + z*cs;
            if (Math.abs(x*cs-z*sn)<1.7 && d>=-.06 && d<1.15) front += rise * unit;
            if (!gl) continue;
            heightError = Math.max(heightError, Math.abs(packed[4*i] - h[i] - rise));
            const depth = (field ? w : water)[i];
            if (depth > .018)
                heightError = Math.max(heightError,
                    Math.abs(packed[4*i] + packed[4*i+1] - h[i] - depth));
        }
    }
    return {tick: field ? tick : stepNo, travel:rig.travel, lift:rig.lift,
            carried, surface, front, peak, heightError,
            splitError:Math.abs(surface + residual - carried),
            sandError:Math.abs(field ? stats.sand-stats.initialSand : stats.mass-stats.initial),
            waterError:Math.abs(stats.waterError), finite:stats.finite, glError:stats.glError};
}"""

# Hold pose, grains and clock fixed and temporarily remove only the ridge
# from the display texture. The restored image must be pixel-identical.
# The player-facing screenshots are taken before this diagnostic.
VISIBILITY = """field => {
    const packed = field ? texels : pixels, plain = packed.slice();
    for (let i = 0; i < bladeDepth.length; i++) {
        if (!bladeDepth[i]) continue;
        plain[4*i] = h[i];
        plain[4*i+1] += bladeDepth[i];
        plain[4*i+3] = mix(rut[i], -1, Math.min(.5, 2*movedDepth[i]));
    }
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    function frame(data) {
        if (data) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, fieldTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ, gl.RGBA, gl.FLOAT, data);
        }
        render(0);
        const rgba = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return rgba;
    }
    const normal = frame(), hidden = frame(plain), restored = frame(packed);
    let changed = 0;
    for (let i = 0; i < normal.length; i+=4) {
        let diff = 0;
        for (let j = i; j < i+3; j++) {
            if (normal[j] !== restored[j]) throw Error('unstable draw');
            diff += Math.abs(normal[j] - hidden[j]);
        }
        if (diff > 24) changed++;
    }
    return changed;
}"""


def drive(browser, root, out, field, view, *, software=False, baseline=False, raised=False):
    file = root.resolve() / ("field/index.html" if field else "index.html")
    page, errors = new_page(browser, file, qa=True, software=software)
    start(page, field)
    qa = "sandpitQA" if field else "sandpitTest"
    page.evaluate(f"{qa}.view({view})")
    if field:
        page.evaluate("sandpitQA.draw(72)")
    out.mkdir(parents=True, exist_ok=True)
    frames = []
    held = set()

    def advance(keys, n):
        for k in sorted(held - set(keys)):
            page.keyboard.up(k)
        for k in sorted(set(keys) - held):
            page.keyboard.down(k)
        held.clear()
        held.update(keys)
        draw = f"{qa}.draw({n})" if field else f"{qa}.render({n}/30)"
        page.evaluate(f"{qa}.step({n}); {draw}")

    def sample(t):
        rec = page.evaluate(MEASURE, field)
        rec["time"] = t
        assert rec["finite"] and not rec["glError"], rec
        assert max(rec[k] for k in ("sandError", "waterError", "splitError")) < 1e-7, rec
        assert rec["heightError"] < 2e-6, rec
        if t in (0, 8, 16, 34, 55, 74, 100, 150):
            page.screenshot(path=out / f"{t:03}.png")
            rec["state"] = fingerprint(page, field)
        if not (baseline or software or raised) and t in (8, 16, 34, 55, 74):
            rec["visible"] = page.evaluate(VISIBILITY, field)
        frames.append(rec)

    if raised:
        advance("i", 70)
        sample(0)
        for t in (5, 10, 15, 20):
            advance("w", 5)
            sample(t)
        assert frames[-1]["travel"] > .2
        assert all(r["lift"] > .9 and not r["carried"] and not r["surface"] for r in frames), frames
    else:
        # Let the native idle cut and camera settle first. Reverse before
        # the parked excavator can obstruct the Field dozer.
        advance("", 60)
        sample(0)
        previous = 0
        for keys, ticks in (("wk", (3, 5, 8, 12, 16, 21, 27, 34, 41, 48, 55)),
                            ("si", (58, 62, 67, 74, 82, 91, 100)),
                            ("", (115, 130, 150, 180))):
            for t in ticks:
                advance(keys, t - previous)
                previous = t
                sample(t)
    data = dict(browser=browser.version, config=describe(page), frames=frames, errors=errors)
    assert not errors and not data["config"]["glError"], errors
    assert data["config"]["view"] == view and data["config"]["active"] == 0
    page.close()
    (out / "trace.json").write_text(json.dumps(data, indent=2)+"\n")
    if not (baseline or raised):
        at = {r["time"]: r for r in frames}
        assert 0 < at[8]["front"] < at[16]["front"] < at[34]["front"], out
        assert at[55]["front"] > at[16]["front"] and at[55]["travel"] > 1, out
        assert at[58]["surface"] > 0 and at[74]["surface"] > at[100]["surface"], out
        assert at[180]["carried"] == at[180]["surface"] == 0, out
        if not software:
            # Count actual framebuffer changes, including at wide zoom.
            assert all(at[t]["visible"] > 0 for t in (8, 16, 34, 55)), out
    print(out.name, "passed", flush=True)
    return frames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--against", type=Path)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["SANDPIT_CHROMIUM"],
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"])
        for field, edition in ((False, "earthworks"), (True, "field")):
            for view, angle in ((2, "chase"), (1, "rim")):
                name = f"{edition}-{angle}"
                frames = drive(browser, args.root, args.out / name, field, view)
                if args.against:
                    ref = drive(browser, args.against, args.out / ("before-"+name),
                                field, view, baseline=True)
                    for r, original in zip(frames, ref, strict=True):
                        for k in ("tick", "carried", "travel", "lift", "state"):
                            assert r.get(k) == original.get(k), (name, r["time"], k)
            drive(browser, args.root, args.out / (edition+"-raised"), field, 2, raised=True)
        drive(browser, args.root, args.out / "earthworks-cpu", False, 2, software=True)
        browser.close()


if __name__ == "__main__":
    main()
