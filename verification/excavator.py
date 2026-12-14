"""Drive the excavator from fresh starting yards using keyboard events and the game's 30 Hz clock."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from debut import new_page, start, sync_playwright


# Earthworks couples the dipper to Dig. Field has independent reach and curl.
# A dash is hands-off. The number is the number of physics ticks to hold the keys.
ROUTES = {
    "lower": ("k48 -20 i44", "k48 -20 i36"),
    "closed": ("i33 ie32 k58 e28 -9", "i40 x44 k64 xq35 -9"),
    "air": ("i34 ie29 q27", "i36 x24 q31"),
    "swing": ("k22 j33 l56", "k24 j33 l56"),
    "open": ("k25 q30 -12", "k30 e33 -8"),
    "partial": ("k22 e9 -18 i24 -14 q30", "k24 q9 qx4 -12 i23 -15 z31"),
    "combined": ("ke34 i49 q37", "kxq34 ie56 jz39"),
    "hold": ("e65 -8 i39 q35", "k24 q48 x36 -9 i28 z32"),
    "stroke": ("-18 k18 -6 e10 e15 -9 i30 -14 j15 q25 -20",
               "-18 k20 -5 q13 qx24 -5 i27 -14 j10 z32 -12"),
}

# Read the rendered tooth line, the floor behind it, and actual contained
# litres. Include Earthworks clumps in transit to separate cutting from settling.
SAMPLE = """([field, count, draw]) => {
  const qa=field?sandpitQA:sandpitTest, v=(field?vehicles:rigs)[3], rows=[];
  for (let i=0; i<count; i++) {
    const prior=field?worked:0;
    qa.step(1);
    const g=field ? toolJoints(v,pose(v.x,v.y+.045,v.z,v.yaw,v.pitch,v.roll)) : scoopPose(3,v);
    const map=field?pt:tf, lip=field?g.lip:excavatorScoop.lip;
    const tip=map(g.tool,lip), heel=map(g.tool,field?[0,lip[1]-.01,lip[2]-.49]:[0,-.13,-.10]);
    const t=field?tipPoint(v):toolTip(3,v), a=v.yaw+(field?v.swing:v.house);
    const gap=x=>{const [u,y,wz]=map(g.tool,[x,lip[1],lip[2]]);return y-sample(h,u,wz)};
    const pitch=field?.151:excavatorScoop.width*.187;
    rows.push({work:field?(worked-prior)*AREA:v.work/30, lift:v.lift, curl:v.curl, reach:field?v.stick:v.reach,
      payload:v.payload*(field?AREA:1), pending:field?0:v.pendingGrain,
      gap:Math.min(...[-2,-1,0,1,2].map(s=>gap(s*pitch))),
      forward:(tip[0]-v.x)*Math.sin(a)+(tip[2]-v.z)*Math.cos(a),
      lipAboveHeel:tip[1]-heel[1], teethY:g.tool[9],
      error:Math.hypot(tip[0]-t[0],tip[1]-t[field?3:1],tip[2]-t[field?1:2])});
  }
  if(draw){if(field)qa.draw();else qa.render(1/30)}
  return rows;
}"""


def drive(browser, root, out, field, name, encoder=None):
    file = root / ("field/index.html" if field else "index.html")
    page, errors = new_page(browser, file.resolve(), qa=True)
    start(page, field)
    page.keyboard.press("4")
    page.evaluate("sandpitQA.step(30); sandpitQA.view(2); sandpitQA.draw(78)" if field else
                  "sandpitTest.step(30); sandpitTest.view(2); sandpitTest.render(0)")
    out.mkdir(exist_ok=True, parents=True)
    frames, ends, held = [], [], set()
    for stage, token in enumerate(ROUTES[name][field].split()):
        keys = token.rstrip("0123456789")
        count = int(token[len(keys):])
        chord = set(keys.strip("-"))
        for k in sorted(held - chord):
            page.keyboard.up(k)
        for k in sorted(chord - held):
            page.keyboard.down(k)
        held = chord
        shot = name == "stroke"
        while count:
            ticks = 1 if encoder else count
            rows = page.evaluate(SAMPLE, [field, ticks, shot])
            frames.extend(dict(r, keys=keys) for r in rows)
            if encoder:
                encoder.stdin.write(page.screenshot())
            count -= ticks
        if shot:
            page.locator("#world").screenshot(path=out / f"{stage:02}.png")
        ends.append(len(frames))
    for k in held:
        page.keyboard.up(k)
    s = page.evaluate("sandpitQA.stats()" if field else "sandpitTest.state")
    assert s["active"] == 3 and s["view"] == 2 and s["finite"] and not s["glError"]
    assert not errors, errors
    page.close()
    sand = abs(s["sand"] - s["initialSand"] if field else s["mass"] - s["initial"])
    water = abs(s["waterError"])
    assert max(sand, water) < 1e-8 and max(f["error"] for f in frames) < 1e-6
    record = dict(sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                  sand=sand, water=water, ends=ends, frames=frames)
    (out / "trace.json").write_text(json.dumps(record, indent=2) + "\n")
    return record


def check(runs):
    def total(row):
        return row["payload"] + row["pending"]

    for name in ("lower", "closed", "air", "swing", "open"):
        assert all(total(r) == 0 and r['work'] == 0 for r in runs[name]["frames"]), name
    closed = runs["closed"]["frames"]
    assert any(r["lift"] < .01 and r["curl"] > .99 for r in closed)
    assert min(r["gap"] for r in runs["lower"]["frames"]) < -.05
    for name in ("partial", "combined", "hold", "stroke"):
        frames = runs[name]["frames"]
        assert max(r["payload"] for r in frames) > .001, name
        assert total(frames[-1]) < 1e-8, (name, frames[-1])
    data = runs["stroke"]
    frames = data["frames"]
    start, entry, wait, bite, curled, held, lift, carry, swing, dump, end = [frames[i-1] for i in data["ends"]]
    assert len(frames) == 180
    assert start["gap"] > .1 and start["lipAboveHeel"] < -.25 and start["teethY"] < -.5
    assert wait["gap"] < -.05 and all(total(r) == 0 for r in frames[:data["ends"][2]])
    assert 0 < total(bite) < total(held) and wait["forward"] - curled["forward"] > .5
    assert curled["curl"] > .99 and lift["lift"] > .45 and lift["gap"] > .45
    assert lift["lipAboveHeel"] > .02 and lift["payload"] > .025
    assert abs(held["payload"] - carry["payload"]) < 1e-7 and abs(carry["payload"] - swing["payload"]) < 1e-7
    partial = runs["partial"]["frames"]
    assert 0 < max(r["payload"] for r in partial) < carry["payload"]
    assert any(r["lift"] > .37 and r["payload"] > 0 for r in partial)
    # Measure excavation before dumping. In Field, loose grains can also fall
    # back into the bucket after it clears the ground.
    cuts = [(a,b) for a,b in zip(frames,frames[1:data["ends"][8]]) if b["work"] > 1e-9]
    assert len(cuts) >= 3
    for a,b in cuts:
        assert min(a["gap"], b["gap"]) < .01 and a["forward"] > b["forward"] and a["teethY"] < 0, (a, b)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--against", type=Path, help="Also measure the released build on the same routes.")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["SANDPIT_CHROMIUM"],
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"])
        results = []
        for field, edition in enumerate(("earthworks", "field")):
            runs = {}
            for name in ROUTES:
                pair = []
                for root, label in ((args.against, "before"), (args.root, "after")):
                    if root is None:
                        continue
                    record = drive(browser, root, args.out / label / edition / name, field, name)
                    pair.append(round(max(r["payload"] for r in record["frames"]) * 1000, 2))
                runs[name] = record
                print(edition, name, "peak mL", pair, flush=True)
            results.append(runs)
        browser.close()
    for runs in results:
        check(runs)
    print("Both excavators passed")


if __name__ == "__main__":
    main()
