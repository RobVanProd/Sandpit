"""Check pin closure, hydraulic strokes and real keyboard drives in both HTML games.

Set SANDPIT_CHROMIUM. Run python verification/motion.py . /tmp/motion
and optionally append --against /path/to/the/visible-push/checkout.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
from debut import describe, fingerprint, new_page, start, sync_playwright


# These synthetic poses are isolated from the keyboard drives and screenshots.
# Check the real linkage and draw functions, including what gets sent to WebGL.
SWEEP = """field => {
  const fleet = field ? vehicles : rigs;
  const dist = (a,b) => Math.hypot(...a.map((x,i)=>x-b[i]));
  const length = (a,b,n) => {
    const e = Math.abs(dist(a,b)-n);
    if (!(e<4e-6)) throw Error('link or pin drift '+JSON.stringify({a,b,n,e}));
    worst=Math.max(worst,e);
  };
  const origin = [0,0,0];
  let worst=0, poses=0, unit, count, runs={};
  function stroke(a,b,body) {
    const d=dist(a,b), id=unit+'-'+count++;
    const q=runs[id]??={body,min:Infinity,max:0};
    if (q.body!==body || !(d>body+.02 && d<2*body-.02))
      throw Error('invalid stroke '+JSON.stringify({id,d,body}));
    q.min=Math.min(q.min,d); q.max=Math.max(q.max,d);
  }
  if (field) {
    const draw=hydraulic;
    hydraulic=function(place,a,b,r,body) {
      stroke(a,b,body);
      const parts=[];
      draw((g,m)=>parts.push(m),a,b,r,body);
      const [rod,tube,seal]=parts, end=[0,0,1];
      length(pt(tube,origin),a,0);
      length(pt(tube,end),pt(seal,origin),0);
      length(pt(seal,end),pt(rod,origin),0);
      length(pt(rod,origin),a,body);
      length(pt(rod,end),b,0);
    };
  } else {
    const draw=piston;
    piston=function(a,b,body,r) {
      stroke(a,b,body);
      const original=rod, parts=[];
      rod=(a,b)=>parts.push([a,b]);
      try { draw(a,b,body,r); } finally { rod=original; }
      const [tube,seal,shaft]=parts;
      length(tube[0],a,0); length(tube[1],seal[0],0);
      length(seal[1],shaft[0],0); length(shaft[0],a,body); length(shaft[1],b,0);
    };
  }
  function check(v) {
    const m=field?pose(v.x,v.y+.045,v.z,v.yaw,v.pitch,v.roll):rigFrame(v);
    const rig=field?toolJoints(v,m):null;
    count=0;
    if (unit===0) for (const s of [-1,1]) {
      const local=field?rig.localTool:dozerBlade(v,eye4());
      const [a,k,b]=bladeJoints(local,s);
      length(a,k,field ? .46 : .34); length(k,b,field ? 1.856 : 1.536);
      const tip=field?pt(rig.tool,rig.lip):tf(dozerBlade(v,m),[0,0,bladeEdge]);
      if (field) {
        const t=tipPoint(v);
        length(tip,[t[0],t[3],t[1]],0);
      } else length(tip,toolTip(0,v),0);
    }
    if (unit===2) {
      const bed=field?rig.tool:truckBed(v,m), map=field?pt:tf;
      length(map(bed,origin),map(m,field?[0,.98,-1.54]:[0,.77,-1.31]),0);
    }
    if (unit===1 || unit===3) {
      if (field) {
        const t=tipPoint(v);
        length(pt(rig.tool,rig.lip),[t[0],t[3],t[1]],0);
        if (unit===1) {
          const link=loaderLinkage(rig.localTool);
          length(pt(rig.arm,loaderPin),pt(rig.tool,origin),0);
          length(link.dog,loaderRockerPin,.53); length(link.dog,link.eye,.65);
          length(pt(rig.arm,link.eye),pt(rig.tool,loaderDogEye),0);
          if (!(forkX-.055>loaderLipHalf && dogX-.042>loaderLipHalf &&
                dogX+.042<forkX-.055)) throw Error('loader fork clearance');
        } else {
          length(pt(rig.arm,origin),pt(rig.stick,origin),1.74);
          length(pt(rig.stick,origin),pt(rig.tool,origin),1.41);
        }
      } else {
        const {pivot,tilt,tool}=scoopPose(unit,v);
        const gear=unit===1?loaderGear:diggerGear;
        const owner=unit===1?loaderFront(v,m):excavatorHouse(v,m);
        const [a,k,b]=armJoints(gear,pivot,tilt,gear.foot[0]);
        length(a,k,gear.boom); length(k,b,gear.stick);
        if (dist(a,b)>gear.maxSpan+1e-6) throw Error('beyond reach stop');
        const [,y,z]=tf(rot(0,-tilt),sub(k,b));
        if (y<-.85*gear.stick && z>-.18*gear.stick) throw Error('stick folds into bucket');
        length(tf(owner,b),tf(tool,gear.wrist),0);
        length(tf(tool,unit===1?loaderScoop.lip:excavatorScoop.lip),toolTip(unit,v),0);
      }
    }
    if (field) {
      vehicles=[v]; data=[]; modelParts(); vehicles=fleet;
      const drawn=sceneItems.find(([g])=>g===[blade,bucket,truckBedMesh,digBucket][unit]);
      if (!drawn) throw Error('missing tool mesh');
      length(pt(drawn[1],rig.lip),pt(rig.tool,rig.lip),0);
    } else buildRig(unit);
    if (count!==(field?[2,3,1,3]:[2,4,1,3])[unit]) throw Error('missing actuator');
    poses++;
  }
  for (unit=0;unit<4;unit++) {
    const v=fleet[unit];
    for (const slope of [-.26,0,.26]) for (let i=0;i<=12;i++)
      for (const curl of unit===2?[.5]:[0,.3,.5,.875,1])
        for (const reach of unit===3?[0,.5,1]:[.5]) {
          const swing=reach*2.7;
          Object.assign(v,{lift:i/12,curl,reach,stick:reach,swing,house:swing,
            pitch:slope,roll:-slope,steer:slope/.26,turn:slope/.26});
          if (!field && unit===0) v.hold=bladeDatum(v)+slope*.40;
          check(v);
        }
  }
  if (!field) {
    // Isolate the two extremes of terrain support from the initial yard.
    for (const ground of [-6,6]) {
      h.fill(ground);
      for (unit of [1,3]) {
        const v=fleet[unit];
        for (const lift of [0,.5,1]) for (const curl of [0,.5,1])
          for (const reach of unit===1?[.5]:[0,.5,1]) {
            Object.assign(v,{lift,curl,reach,y:0,pitch:0,roll:0});
            check(v);
          }
      }
    }
  }
  if (gl.getError()) throw Error('WebGL error');
  return {poses,max_error_dm:worst,actuators_dm:runs};
}"""


NAMES = ["dozer", "loader", "truck", "excavator"]


def actions(field, unit):
    return [
        [("wk", 18), ("il", 23), ("i", 34), ("kj", 53), ("si", 29)],
        [("wkl", 25), ("i", 21), ("i", 36), ("j", 44), ("k", 54)] if field else
        [("wke", 24), ("i", 19), ("i", 28), ("q", 38), ("k", 45)],
        [("w", 18), ("i", 29), ("i", 40), ("k", 34), ("k", 40)],
        [("kxq", 34), ("ie", 20), ("ie", 36), ("jz", 27), ("kz", 39)] if field else
        [("ke", 34), ("i", 21), ("i", 28), ("q", 24), ("jq", 24)],
    ][unit]


SAMPLE = """field => {
  const v=(field?vehicles:rigs)[active], s=field?sandpitQA.stats():sandpitTest.state;
  const t=field?tipPoint(v):toolTip(active,v);
  return {active,view,lift:v.lift,curl:v.curl,payload:v.payload*(field?AREA:1),
    tip:field?[t[0],t[3],t[1]]:t,travel:v.travel,water:Math.abs(s.waterError),
    sand:Math.abs(field?s.sand-s.initialSand:s.mass-s.initial),finite:s.finite,gl:s.glError};
}"""


def running_gear(page, field):
    qa = "sandpitQA" if field else "sandpitTest"

    def run(key, ticks):
        if key:
            page.keyboard.down(key)
        page.evaluate(f"{qa}.step({ticks})")
        if key:
            page.keyboard.up(key)
        return page.evaluate("f=>[-.7,.7].map(x=>wheelTravel((f?vehicles:rigs)[0],x))", field)

    back = run("s", 10)
    stopped = run("", 45)
    pivot = run("d", 24)
    assert max(back) < 0, back
    assert (pivot[0] - stopped[0]) * (pivot[1] - stopped[1]) < 0, (pivot, stopped)
    return dict(reverse=back, stopped=stopped, pivot=pivot)


def drive(browser, path, field, unit, out):
    page, errors = new_page(browser, path, qa=True)
    start(page, field)
    page.keyboard.press(str(unit + 1))
    qa = "sandpitQA" if field else "sandpitTest"
    page.evaluate(f"{qa}.step(30)")
    out.mkdir(parents=True, exist_ok=True)
    records = []
    for i, (keys, n) in enumerate([("", 0)] + actions(field, unit)):
        for k in keys:
            page.keyboard.down(k)
        if n:
            page.evaluate(f"{qa}.step({n})")
        for k in keys:
            page.keyboard.up(k)
        for view in (2, 1):
            if field:
                page.evaluate(f"sandpitQA.view({view}); sandpitQA.draw(78)")
            else:
                page.evaluate("sandpitTest.camera(rigs[active].yaw+(active===3?rigs[active].house:0)+1.45,4.2);"
                              f"sandpitTest.view({view}); sandpitTest.render(0)")
            page.locator("#world").screenshot(path=out / f"{i:02}-{view}.png")
        row = page.evaluate(SAMPLE, field)
        assert row["active"] == unit and row["finite"] and not row["gl"]
        assert max(row["sand"], row["water"]) < 1e-7
        records.append(dict(row, keys=keys, ticks=n, state=fingerprint(page, field)))
    assert not errors, errors
    assert max(r["lift"] for r in records) > .99
    if unit in (1, 3):
        assert records[1]["payload"] > 0 and records[2]["payload"] > 0 and records[4]["payload"] == 0
    data = dict(sha256=hashlib.sha256(path.read_bytes()).hexdigest(), frames=records, config=describe(page))
    (out / "run.json").write_text(json.dumps(data, indent=2) + "\n")
    page.close()
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--against", type=Path)
    parser.add_argument("--sweep-only", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ["SANDPIT_CHROMIUM"],
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                  "--disable-dev-shm-usage"])
        for field, name in ((False, "earthworks"), (True, "field")):
            file = Path("field/index.html" if field else "index.html")
            path = args.root.resolve() / file
            folder = args.out / name
            folder.mkdir(parents=True, exist_ok=True)
            page, errors = new_page(browser, path, qa=True)
            start(page, field)
            gear = running_gear(page, field)
            page.close()
            assert not errors, errors
            page, errors = new_page(browser, path, qa=True)
            start(page, field)
            result = page.evaluate(SWEEP, field)
            result["running_gear_dm"] = gear
            assert not errors, errors
            page.close()
            (folder / "sweep.json").write_text(json.dumps(result, indent=2) + "\n")
            print(name, result["poses"], "poses passed", flush=True)
            if args.sweep_only:
                continue
            for unit, machine in enumerate(NAMES):
                rows = drive(browser, path, field, unit, folder / machine)
                if args.against:
                    old = drive(browser, args.against.resolve() / file, field, unit, folder / ("before-" + machine))
                    for a, b in zip(rows, old, strict=True):
                        assert a["state"] == b["state"] and a["tip"] == b["tip"], (a, b)
                print(name, machine, "passed", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
