"use strict";
// Gates S1-S4: one blade-down push over a flat, dry, loose bed, read from the heightfield.
// usage: node push.cjs [--check] [path to an Earthworks html file]
// --check holds the result to the gates, against the figures measured at 4fb222a with this script.
const path = require("node:path"), { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const check = process.argv.includes("--check"), named = process.argv.slice(2).find(a => a !== "--check");
const baseline = { heap: 0.9535, windrow: 0.04008, loadedSpeed: 1.1119 };
const file = path.resolve(named || path.join(__dirname, "../../index.html"));

async function measure(target) {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
    await page.goto(pathToFileURL(target).href + "?qa");
    await page.waitForFunction(() => window.sandpitTest);
    const result = await page.evaluate(() => {
      const t = window.sandpitTest, grade = 0.6, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
      const go = (n, c = {}) => t.step(n, { drive: 0, turn: 0, lift: 0, side: 0, dig: 0, dump: 0, feather: 0, ...c });
      const stage = () => {
        t.reset(0);
        t.fixture(({ h, bed, water, wet, pack }) => {
          for (let i = 0; i < h.length; i++) { h[i] = grade; bed[i] = -0.9; water[i] = 0; wet[i] = 0.1; pack[i] = 0; }
        });
        t.aim(1, -11, -7, 0); t.aim(2, 11, -7, 0); t.aim(3, 11, 7, 0);
        t.select(0); t.aim(0, -9, 0, Math.PI / 2);
        t.rigs[0].lift = 0.5; t.rigs[0].curl = 0.5;
      };
      t.pause(); t.start();
      stage(); go(100, { drive: 1 });
      const freeSpeed = t.rigs[0].speed;
      stage(); go(10);
      const start = t.rigs[0].x;
      let heap = 0;
      for (let k = 0; k < 150; k++) { go(1, { drive: 1, lift: -1 }); heap = Math.max(heap, t.rigs[0].heap || 0); }
      const r = t.rigs[0], ex = t.tip(0, r)[0], windrow = [], floor = [];
      for (let x = start + 2.6; x < ex - 0.7; x += 0.25) {
        for (const z of [-1.4, 1.4]) windrow.push(t.height(x, z) - grade);
        floor.push(t.height(x, 0) - grade);
      }
      const loadedSpeed = r.speed, travel = r.x - start;
      const sandError = Math.abs(t.state.mass - t.state.initial);
      const end = r.x, spots = [];
      for (let x = start + 2.4; x < end - 1.6; x += 0.12) for (const z of [-0.2, 0, 0.2]) spots.push([x, z]);
      // The staged bed exposes loam in patches, so compare each spot with itself:
      // once behind a real push, once untouched with the parked machine in the same place.
      window.view = () => {
        t.camera(0, 2.2); t.view(1);
        for (let i = 0; i < 12; i++) t.render(0.2);
        return spots.map(([x, z]) => t.ray(x, t.height(x, z), z).slice(0, 2));
      };
      window.untouched = () => { stage(); t.aim(0, end, 0, Math.PI / 2); t.rigs[0].lift = 0.3; go(4); return window.view(); };
      return { freeSpeed, loadedSpeed, travel, heap, windrow: mean(windrow), depth: mean(floor), sandError };
    });
    const luminance = async spots => {
      const clip = await page.locator("#stage").boundingBox();
      const data = (await page.screenshot({ clip })).toString("base64");
      return page.evaluate(async ([data, spots]) => {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const c = document.createElement("canvas");
        c.width = image.width; c.height = image.height;
        const g = c.getContext("2d");
        g.drawImage(image, 0, 0);
        return spots.map(([x, y]) => {
          const [r, gg, b] = g.getImageData(Math.round(x) + 2, Math.round(y) + 2, 1, 1).data;
          return 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        });
      }, [data, spots]);
    };
    const cut = await luminance(await page.evaluate(() => window.view()));
    const bare = await luminance(await page.evaluate(() => window.untouched()));
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
    result.luminance = { cut: mean(cut), bare: mean(bare), contrast: Math.abs(mean(cut) - mean(bare)) / mean(bare) };
    return result;
  } finally { await browser.close(); }
}
module.exports = measure;
if (require.main === module)
  measure(file).then(r => {
    console.log(JSON.stringify(r, null, 2));
    if (!check) return;
    const gates = {
      S1: r.heap >= 1.5 * baseline.heap && r.windrow >= 2 * baseline.windrow,
      S2: r.loadedSpeed >= 1.25 * baseline.loadedSpeed && r.loadedSpeed < 0.85 * r.freeSpeed,
      S3: r.luminance.contrast >= 0.15,
      S4: r.sandError < 1e-8,
    };
    console.log(JSON.stringify(gates));
    if (Object.values(gates).includes(false)) throw new Error("A pushing gate missed");
  }).catch(e => { console.error(e); process.exitCode = 1; });
