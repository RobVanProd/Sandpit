"use strict";
// Drive every rig into every other one, then ask for reverse alone. No parked machine may hold it there.
// usage: node backout.cjs [earthworks html] [field html]
const path = require("node:path"), { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const files = [process.argv[2] || path.join(__dirname, "../../index.html"), process.argv[3] || path.join(__dirname, "../../field/index.html")];

async function trial(browser, file, field) {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.resolve(file)).href + "?qa");
  await page.waitForFunction(() => window.sandpitTest || window.sandpitQA);
  const rows = await page.evaluate(field => {
    let rigs, place, drive, pick;
    if (field) {
      const q = window.sandpitQA, pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
      q.pause(true);
      pick = n => { q.scenario(2); q.unit(n); q.fixture(f => { rigs = f.vehicles; f.setFlow(0); }); };
      place = (n, x, z, yaw) => q.fixture(f => Object.assign(rigs[n], { x, z, yaw, y: f.sample(f.h, x, z), speed: 0 }));
      drive = (ticks, dir) => { pad.axes = [0, -dir, 0, 0]; q.step(ticks); };
    } else {
      const t = window.sandpitTest;
      t.pause();
      pick = n => { t.reset(0); t.start(); t.select(n); rigs = t.rigs; };
      place = (n, x, z, yaw) => t.aim(n, x, z, yaw);
      drive = (ticks, dir) => t.step(ticks, { drive: dir, turn: 0, lift: 0, side: 0, dig: 0, dump: 0, feather: 0 });
    }
    const rows = [];
    for (let n = 0; n < 4; n++) for (let other = 0; other < 4; other++) for (const [offset, yaw] of [[0, 0], [0.7, 0.9], [-0.8, -1.6]]) {
      if (other === n) continue;
      pick(n);
      // Dry ground east of the creek, with the spare rigs out of the way.
      let slot = 0;
      for (let k = 0; k < 4; k++) if (k !== n && k !== other) place(k, slot++ ? 10.5 : -10.5, 7.2, 0);
      place(other, 6.6, 1.4 + offset, yaw);
      place(n, -0.6, 1.4, Math.PI / 2);
      drive(130, 1);
      const met = rigs[n].x;
      drive(60, -1);
      rows.push({ n, other, yaw, met: +met.toFixed(2), back: +(met - rigs[n].x).toFixed(2) });
    }
    return rows;
  }, field);
  await page.close();
  return rows;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const [earthworks, field] = await Promise.all(files.map((f, i) => trial(browser, f, !!i)));
    let held = 0;
    for (const [name, rows] of Object.entries({ earthworks, field })) {
      const stuck = rows.filter(r => r.back < 0.5);
      held += stuck.length;
      console.log(name, JSON.stringify({ pairs: rows.length, held: stuck.length, leastBack: Math.min(...rows.map(r => r.back)), stuck }));
    }
    if (held) throw new Error("A parked machine held a reversing rig");
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
