"""Time four active movement samples per machine, alternating both checkouts."""
import hashlib
import json
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from debut import describe, fingerprint, new_page, start, summary, sync_playwright, timed
from motion import actions, NAMES, SAMPLE


def compare(browser, field, software, roots):
    items = {}
    totals = {key: [] for key in roots}
    filename = "field/index.html" if field else "index.html"
    paths = {key: root / filename for key, root in roots.items()}
    for unit, name in enumerate(NAMES):
        tabs = {}
        samples = {key: [] for key in roots}
        for version, file in paths.items():
            page, errors = new_page(browser, file, qa=True, software=software)
            start(page, field)
            page.keyboard.press(str(unit + 1))
            page.evaluate("sandpitQA.view(2); sandpitQA.draw(60)" if field else "sandpitTest.view(2)")
            timed(page, field, 14)
            tabs[version] = page, errors
        keys = [k for k, _ in actions(field, unit)[:4]]
        for i, chord in enumerate(keys):
            for version in list(roots)[::1 if (unit + i) % 2 == 0 else -1]:
                page, errors = tabs[version]
                page.bring_to_front()
                for k in chord:
                    page.keyboard.down(k)
                samples[version].extend(timed(page, field, 12))
                for k in chord:
                    page.keyboard.up(k)
        configs, states = [], []
        for version, (page, errors) in tabs.items():
            r = page.evaluate(SAMPLE, field)
            assert r["active"] == unit and r["view"] == 2 and r["finite"] and not r["gl"]
            assert max(r["water"], r["sand"]) < 1e-7
            configs.append(describe(page))
            states.append(fingerprint(page, field))
            assert not errors, errors
            totals[version].extend(samples[version])
            page.close()
        assert configs[0] == configs[1] and states[0] == states[1], (configs, states)
        assert configs[0]["physics"] == 30 and (configs[0]["device"] == "Canvas 2D") == software
        items[name] = dict(keys=keys, state=states[0], config=configs[0],
                           **{v: summary(s) for v, s in samples.items()})
        print(name, [summary(s)["p50_ms"] for s in samples.values()], flush=True)
    result = {key: summary(vals) for key, vals in totals.items()}
    for row in result.values():
        del row["samples_ms"]
    return dict(files={k: hashlib.sha256(v.read_bytes()).hexdigest() for k, v in paths.items()},
                machines=items, totals=result)


def main():
    before, after, out = (Path(v).resolve() for v in sys.argv[1:])
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["SANDPIT_CHROMIUM"],
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"])
        runs = dict(chromium=browser.version)
        for name in ["earthworks", "field", "canvas"]:
            runs[name] = compare(browser, name == "field", name == "canvas", dict(before=before, after=after))
            out.write_text(json.dumps(runs, indent=2) + "\n")
            print(name, runs[name]["totals"], flush=True)
        browser.close()


if __name__ == "__main__":
    main()
