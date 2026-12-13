"""Reproduce matched frames and time both Sandpit games with keyboard input.

With Playwright installed, set SANDPIT_CHROMIUM to a Chromium executable.
Run on an otherwise idle computer. Live intervals include adaptive quality and
compositor scheduling. Fixed runs use the shipped QA clock and wait for a pixel
after each WebGL draw. Compare versions within each mode.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import statistics

from playwright.sync_api import sync_playwright


def new_page(browser, path, qa=False, software=False, mobile=False):
    size = {"width": 390, "height": 844} if mobile else {"width": 1360, "height": 800}
    page = browser.new_page(viewport=size, is_mobile=mobile, has_touch=mobile)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.route("https://fonts.googleapis.com/**",
               lambda r: r.fulfill(status=200, content_type="text/css", body=""))
    if qa:
        page.add_init_script("""addEventListener("DOMContentLoaded",()=>{
            window.sandpitTest?.pause(); window.sandpitQA?.pause();
        })""")
    if software:
        page.add_init_script("""const originalGet = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (name,...opts) {
            return name === 'webgl2' ? null : originalGet.call(this,name,...opts);
          }""")
    page.goto(path.as_uri() + ("?qa" if qa else ""))
    assert not errors, errors
    return page, errors


def describe(page):
    return page.evaluate("""() => {
        const cv=document.querySelector("#world");
        const ext=gl && gl.getExtension("WEBGL_debug_renderer_info");
        return {render: [cv.width,cv.height],
                device: gl ? gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER) : "Canvas 2D",
                physics: typeof simHz==="number" ? simHz : physicsRate,
                glError: gl?.getError() || 0, view, active};
    }""")


def fingerprint(page, field):
    """Hash ground, water, fluxes and the fleet at a stopped clock."""
    return page.evaluate("""async field => {
        const terrain = [h,field ? w : water,field ? silt : sed,wet,pack,rut,qx,qz];
        const fleet = new TextEncoder().encode(JSON.stringify(field ? vehicles : rigs));
        const bytes = new Uint8Array(terrain.reduce((n,a)=>n+a.byteLength, fleet.length));
        let offset=0;
        for (const a of [...terrain, fleet]) {
            bytes.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),offset);
            offset += a.byteLength;
        }
        const result = await crypto.subtle.digest("SHA-256",bytes);
        return Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,'0')).join('');
    }""", field)


def summary(values):
    vals = sorted(values)
    return {
        "count": len(vals),
        "p50_ms": round(statistics.median(vals), 2),
        "p95_ms": round(vals[math.ceil(.95 * len(vals)) - 1], 2),
        "mean_ms": round(statistics.mean(vals), 2),
        "samples_ms": [round(v, 3) for v in values],
    }


def change_camera(page, field):
    if field:
        page.keyboard.press("Space")
    else:
        page.locator("#camera").click()


def start(page, field):
    if field:
        page.keyboard.press("1")
    else:
        page.locator("#start").click()


def live(browser, path, field, out, count):
    page, errors = new_page(browser, path)
    # No query string, diagnostics, clock override or custom drawing on this path.
    assert page.evaluate("!window.sandpitTest && !window.sandpitQA")
    page.wait_for_function("typeof VP!=='undefined' && !!VP")
    page.screenshot(path=out / "live-open.png")
    start(page, field)
    change_camera(page, field)
    page.keyboard.down("i")
    page.keyboard.down("w")
    measure = """n=>new Promise(resolve=>{
        const samples=[]; let last;
        function next(t) {
            if(last!==undefined) samples.push(t-last);
            last=t;
            if(samples.length>=n)resolve(samples);
            else requestAnimationFrame(next);
        }
        requestAnimationFrame(next);
    })"""
    page.evaluate(measure, 36)
    page.keyboard.up("i")
    initial = describe(page)
    assert initial["view"] == 2 and not initial["glError"], initial
    intervals = page.evaluate(measure, count)
    page.keyboard.up("w")
    final = describe(page)
    assert not final["glError"], final
    page.screenshot(path=out / "live-drive.png")
    travel = abs(page.evaluate("vehicles[0].travel" if field else "rigs[0].travel"))
    assert travel > .5, travel
    page.keyboard.press("3")
    change_camera(page, field)
    page.evaluate(measure, 5)
    assert page.evaluate("view === 0 && active === 2")
    assert not errors, errors
    page.close()
    return dict(summary(intervals), initial=initial, final=final, travel=travel)


def timed(page, field, count):
    script = """([field,n]) => {
        const qa=field ? window.sandpitQA : window.sandpitTest, pixel=new Uint8Array(4);
        const values=[];
        for(let i=0;i<n;i++) {
            const t=performance.now();
            qa.step(1);
            if(field) qa.draw(); else qa.render(1/30);
            if(gl)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
            values.push(performance.now()-t);
        }
        return values;
    }"""
    return page.evaluate(script, [field, count])


def fixed_result(page, errors, field, software, count, initial, values):
    final = describe(page)
    assert initial == final and not final["glError"], [initial, final]
    assert initial["view"] == 2 and initial["physics"] == 30, initial
    assert (initial["device"] == "Canvas 2D") == software, initial
    digest = fingerprint(page, field)
    stats = page.evaluate("sandpitQA.stats()" if field else "sandpitTest.state")
    assert stats["finite"] and abs(stats["waterError"]) < 1e-8
    assert stats.get("tick", stats.get("stepNo")) == 24 + count
    assert not errors, errors
    return dict(summary(values), config=initial, state_sha256=digest,
                ticks=stats.get("tick", stats.get("stepNo")))


def fixed(browser, path, field, count, software=False, against=None):
    """For a paired run, alternate which version goes first every ten draws."""
    pages = {}
    settings = {}
    samples = {}
    for version, source in [("before", against), ("after", path)]:
        if not source:
            continue
        page, errors = new_page(browser, source, qa=True, software=software)
        pages[version] = (page, errors)
        start(page, field)
        change_camera(page, field)
        page.keyboard.down("i")
        page.keyboard.down("w")
        timed(page, field, 24)
        page.keyboard.up("i")
        settings[version] = describe(page)
        samples[version] = []

    block = 10 if against else count
    for offset in range(0, count, block):
        order = list(pages)
        if (offset // block) % 2:
            order.reverse()
        for version in order:
            page, _ = pages[version]
            if against:
                # Switching tabs releases held controls.
                page.bring_to_front()
                page.keyboard.down("w")
            samples[version].extend(timed(page, field, min(block, count - offset)))

    results = {}
    for version, (page, errors) in pages.items():
        results[version] = fixed_result(page, errors, field, software, count,
                                        settings[version], samples[version])
        page.close()
    if not against:
        return results["after"]
    for key in ("config", "ticks", "state_sha256"):
        assert results["before"][key] == results["after"][key], key
    return results


def shots(browser, path, field, out, software=False):
    page, errors = new_page(browser, path, qa=True, software=software)
    log = {}

    def hold(n, keys=""):
        for key in keys:
            page.keyboard.down(key)
        page.evaluate(f"{'sandpitQA' if field else 'sandpitTest'}.step({n})")
        for key in keys:
            page.keyboard.up(key)

    def capture(name, view, yaw=.62, zoom=1):
        if field:
            page.evaluate(f"sandpitQA.view({view}); sandpitQA.draw(60)")
        else:
            page.evaluate(f"sandpitTest.camera({yaw},{zoom});"
                          f"sandpitTest.view({view});sandpitTest.render(.05)")
        state = page.evaluate("sandpitQA.stats()" if field else "sandpitTest.state")
        assert not state["glError"] and state["finite"] and abs(state["waterError"]) < 1e-8
        log[name] = dict(describe(page), state_sha256=fingerprint(page, field),
                         ticks=state.get("tick", state.get("stepNo")))
        page.screenshot(path=out / f"{name}.png")

    capture("open", 1)
    start(page, field)
    hold(30)
    capture("creek", 2)
    hold(26, "wi")
    hold(21, "w")
    hold(23, "wd")
    hold(10, "w")
    capture("tracks", 2)
    capture("turn", 1, 1.4, 3.65)
    capture("overview", 0)
    if field:
        page.evaluate("sandpitQA.scenario(0)")
    else:
        page.evaluate("sandpitTest.reset(0)")
    hold(45, "wk")
    capture("blade", 2 if field else 1, 1.08, 3.9)
    page.keyboard.press("3")
    hold(60, "w")
    hold(22, "wa")
    capture("truck", 2 if field else 1, .2, 3.25)
    if field:
        page.evaluate("sandpitQA.scenario(0)")
        hold(68, "wi")
        hold(35, "w")
        capture("water", 2)
    else:
        page.evaluate("sandpitTest.reset(0)")
        hold(48)
        page.keyboard.press("2")
        hold(58, "wi")
        hold(48, "w")
        capture("water", 1, -.6, 3.6)
        capture("crossing", 2)
    assert not errors, errors
    page.close()
    return log


def touch(browser, path, field, out):
    """Capture the emulated phone before play, after starting and after rotation."""
    page, errors = new_page(browser, path, qa=True, mobile=True)
    results = {}
    qa = "sandpitQA" if field else "sandpitTest"
    for name in ("open", "start", "landscape"):
        if name == "start":
            if not field:
                page.locator("#start").tap()
            page.evaluate(f"{qa}.step(40)")
        if name == "landscape":
            page.set_viewport_size({"width": 844, "height": 390})
        page.evaluate("sandpitQA.draw(65)" if field else "sandpitTest.view(1); sandpitTest.render(0)")
        page.screenshot(path=out / f"{name}.png")
        info = describe(page)
        assert not info["glError"] and not errors, (info, errors)
        results[name] = dict(info, viewport=page.viewport_size, state_sha256=fingerprint(page, field))
    page.close()
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="directory containing the two HTML games")
    parser.add_argument("out", type=Path, help="new directory for PNGs and JSON samples")
    parser.add_argument("--edition", choices=["both", "field", "earthworks"], default="both")
    parser.add_argument(
        "--modes", nargs="+", choices=["live", "fixed", "shots", "software", "cpu", "touch"],
        default=["live", "fixed", "shots", "software", "cpu", "touch"],
        help="software and cpu are the Earthworks Canvas 2D captures and fixed timing",
    )
    parser.add_argument("--frames", type=int, default=120)
    parser.add_argument("--against", type=Path,
                        help="baseline directory for alternating ten-frame blocks in fixed and cpu modes")
    args = parser.parse_args()
    if args.frames < 1:
        parser.error("--frames must be positive")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            executable_path=os.environ.get("SANDPIT_CHROMIUM") or os.environ.get("CHROME_BIN"),
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"],
        )
        for edition in ["earthworks", "field"]:
            if args.edition not in ("both", edition):
                continue
            field = edition == "field"
            path = (args.source / ("field/index.html" if field else "index.html")).resolve()
            out = args.out / edition
            out.mkdir(parents=True, exist_ok=True)
            report = dict(browser=browser.version, html_sha256=hashlib.sha256(path.read_bytes()).hexdigest())
            against = None
            if args.against:
                against = (args.against / path.relative_to(args.source.resolve())).resolve()
                report["baseline_sha256"] = hashlib.sha256(against.read_bytes()).hexdigest()
            for mode in args.modes:
                if field and mode in ("software", "cpu"):
                    continue
                if mode == "live":
                    result = live(browser, path, field, out, args.frames)
                elif mode in ("cpu", "fixed"):
                    result = fixed(browser, path, field, args.frames, mode == "cpu", against)
                elif mode == "touch":
                    dest = out / "touch"
                    dest.mkdir(exist_ok=True)
                    result = touch(browser, path, field, dest)
                else:
                    dest = out / "cpu" if mode == "software" else out
                    dest.mkdir(exist_ok=True)
                    result = shots(browser, path, field, dest, software=mode == "software")
                report[mode] = result
                (out / "review.json").write_text(json.dumps(report, indent=2) + "\n")
                timing = result["after"] if "after" in result else result
                print(edition, mode, {k: timing[k] for k in ("p50_ms", "p95_ms") if k in timing},
                      flush=True)
        browser.close()


if __name__ == "__main__":
    main()
