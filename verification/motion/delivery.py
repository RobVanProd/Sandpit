"""Drive a loader and truck from the untouched starting yard, using real keys."""
import json
import os
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from debut import fingerprint, new_page, start, sync_playwright

# Numbers select machines. Chords and idle periods (-) last the given number of ticks.
ROUTES = [
    "3 w57 2 wk24 e23 i30 wia26 wi17 -26 q38 -22 s36 3 s59 i24 i22 k46",
    "wkl25 i54 s69 -24 3 wa27 w48 -20 2 wa23 -24 j48 -40 s35 3 w55 i115 k75",
]
READ = """field => {
    const [,v,t]=field?vehicles:rigs, rate=field?AREA:1;
    const tip=field?tipPoint(v):toolTip(1,v);
    const s=field?sandpitQA.stats():sandpitTest.state;
    return {loader:v.payload*rate, truck:t.payload*rate, lift:t.lift,
        travel:t.travel, tip:field?[tip[0],tip[3],tip[1]]:tip,
        sand:Math.abs(field?s.sand-s.initialSand:s.mass-s.initial), water:Math.abs(s.waterError),
        finite:s.finite, gl:s.glError};
}"""


def delivery(browser, path, field):
    page, errors = new_page(browser, path, qa=True)
    start(page, field)
    page.keyboard.press("2")
    qa = "sandpitQA" if field else "sandpitTest"
    page.evaluate(f"{qa}.step(30)")
    records = []
    for token in ["-0"] + ROUTES[field].split():
        if token.isdigit():
            page.keyboard.press(token)
        else:
            keys, ticks = re.fullmatch(r"([a-z-]+)([0-9]+)", token).groups()
            keys = keys.strip("-")
            for k in keys:
                page.keyboard.down(k)
            page.evaluate(f"{qa}.step({ticks})")
            for k in keys:
                page.keyboard.up(k)
        row = page.evaluate(READ, field)
        assert row["finite"] and not row["gl"] and max(row["sand"], row["water"]) < 1e-7
        records.append(dict(row, keys=token, state=fingerprint(page, field)))
    assert not errors, errors
    page.close()

    full = max(r["loader"] for r in records)
    loaded = next(r for r in records if r["truck"] > .05)
    carried = [r for r in records if r["truck"] > .05 and r["lift"] < .1]
    assert full > .10 and loaded["loader"] < 1e-8
    assert loaded["truck"] > full * (.6 if field else .99)
    assert max(abs(r["travel"] - loaded["travel"]) for r in carried) > 3
    assert max(r["lift"] for r in records) > .99
    assert records[-1]["lift"] < .01 and records[-1]["truck"] < 1e-8
    return records


def main():
    before, after, out = (Path(p).resolve() for p in sys.argv[1:])
    results = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["SANDPIT_CHROMIUM"],
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"])
        for field, file in ((False, "index.html"), (True, "field/index.html")):
            old = delivery(browser, before / file, field)
            new = delivery(browser, after / file, field)
            for a, b in zip(old, new, strict=True):
                assert a["state"] == b["state"] and a["tip"] == b["tip"], (a, b)
            results[file] = new
            print(file, len(new), "matched checkpoints, truck received", max(r["truck"] for r in new), "L")
        browser.close()
    out.write_text(json.dumps(results, indent=2) + "\n")


if __name__ == "__main__":
    main()
