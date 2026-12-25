"use strict";
// A probe, not a check: can stick inputs alone win Field Simulator's "Divert the Creek" from its real spawn?
// usage: node field-first-level.cjs [idle|low|low3|cut] [seconds] [field html]
const path = require("node:path"), { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const plan = process.argv[2] || "low3", limit = +process.argv[3] || 330;
const file = path.resolve(process.argv[4] || path.join(__dirname, "../../field/index.html"));

function play([plan, limit]) {
  const q = window.sandpitQA, log = [];
  const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
  q.pause(true); q.scenario(0);
  let r, ticks = 0, won = false, campWetAt = null;
  q.fixture(f => { r = f.vehicles[0]; });
  class Over extends Error {}
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clip = v => Math.max(-1, Math.min(1, v));
  // Undo the pad's dead zone so a small command stays small.
  const stick = v => v ? Math.sign(v) * (0.13 + 0.87 * Math.abs(v)) : 0;
  const act = (drive, steer, lift) => {
    pad.axes = [stick(steer), stick(-drive), 0, stick(-lift)];
    q.step(1); ticks++;
    if (ticks % 30 === 0) {
      const s = q.stats();
      if (campWetAt == null && s.campDepth > 0.13) campWetAt = ticks / 30;
      if (ticks % 900 === 0) log.push({ s: ticks / 30, basins: s.basinFill.map(v => +v.toFixed(2)), camp: +s.campDepth.toFixed(2) });
      if (s.goal) { won = true; throw new Over(); }
    }
    if (ticks > limit * 30) throw new Over();
  };
  const go = (x, z, { back = false, lift = 0.6, down = false } = {}) => {
    for (let i = 0, still = 0; i < 500 && still < 50; i++) {
      const dx = x - r.x, dz = z - r.z, from = [r.x, r.z];
      if (Math.hypot(dx, dz) < 0.4) return;
      const off = wrap(Math.atan2(dx, dz) + (back ? Math.PI : 0) - r.yaw), pivot = Math.abs(off) > 0.6;
      act(pivot ? 0 : back ? -1 : 1, clip(-off * 2.5), down ? -1 : clip((lift - r.lift) * 8));
      still = !pivot && Math.hypot(r.x - from[0], r.z - from[1]) < 0.004 ? still + 1 : 0;
    }
  };
  const pass = (a, b) => { go(...a); go(...b, { down: true }); for (let i = 0; i < 14; i++) act(0, 0, 1); go(...a, { back: true }); };
  const damLow = () => pass([-9.6, 4.4], [-4.6, 4.6]), damHigh = () => pass([-9.4, -1.6], [-4.4, -1.6]);
  const plans = {
    idle() { for (;;) act(0, 0, 0); },
    low() { for (;;) damLow(); },
    low3() { for (let i = 0; i < 3; i++) damLow(); go(-9.8, 1.5); for (;;) damHigh(); },
    cut() {
      for (let i = 0; i < 4; i++) damLow();
      go(-9.6, 1.2); go(-8.6, -1.6);
      for (let i = 0; i < 4; i++) damHigh();
      for (;;) { pass([-9.4, -3.4], [2.4, -3.8]); pass([-9.4, -1.8], [1.2, -1.6]); }
    },
  };
  try { plans[plan](); } catch (e) { if (!(e instanceof Over)) throw e; }
  const s = q.stats();
  return { plan, won, seconds: Math.round(ticks / 30), campWetAt, basins: s.basinFill.map(v => +v.toFixed(2)), camp: +s.campDepth.toFixed(2), sandError: s.sand - s.initialSand, log };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href + "?qa");
    await page.waitForFunction(() => window.sandpitQA);
    console.log(JSON.stringify(await page.evaluate(play, [plan, limit])));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
