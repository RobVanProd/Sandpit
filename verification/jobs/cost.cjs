"use strict";
// Gate M1: median step-and-draw time of a rendered push, candidate against baseline, interleaved.
// usage: node cost.cjs <baseline html> [candidate html]
const path = require("node:path"), { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const files = [process.argv[2], process.argv[3] || path.join(__dirname, "../../index.html")].map(f => path.resolve(f));
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const pages = [];
  for (const file of files) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
    await page.goto(pathToFileURL(file).href + "?qa");
    await page.waitForFunction(() => window.sandpitTest);
    await page.evaluate(() => {
      const t = window.sandpitTest, canvas = [...document.querySelectorAll("canvas")].find(c => c.getContext("webgl2"));
      const gl = canvas.getContext("webgl2"), pixel = new Uint8Array(4);
      t.pause();
      window.timePush = ticks => {
        t.reset(0); t.start(); t.select(0);
        t.aim(1, -4, -3, 0.6); t.aim(2, -11, -4, 1.2); t.aim(3, -4.5, 6.5, -0.8); t.aim(0, -9, 0, Math.PI / 2);
        t.camera(0.6, 2.2); t.view(1);
        const times = [], script = [];
        for (let i = 0; i < ticks; i++) {
          const start = performance.now();
          t.step(1, { drive: 1, turn: 0, lift: -1, side: 0, dig: 0, dump: 0, feather: 0 });
          t.render(1 / 30);
          script.push(performance.now() - start);
          // Reading a pixel waits for the software rasterizer to finish the frame.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          times.push(performance.now() - start);
        }
        return { times: times.slice(8), script: script.slice(8) };
      };
    });
    pages.push(page);
  }
  const all = [[], []], js = [[], []], rounds = [];
  for (let round = 0; round < 5; round++) {
    const pair = [];
    for (const k of round % 2 ? [1, 0] : [0, 1]) {
      const { times, script } = await pages[k].evaluate(() => window.timePush(36));
      pair[k] = median(times);
      if (process.env.COST_TRACE) console.error(round, k, pair[k].toFixed(1));
      if (round) { all[k].push(...times); js[k].push(...script); }
    }
    if (round) rounds.push(+(pair[1] / pair[0]).toFixed(3));
  }
  await browser.close();
  const [base, candidate] = all.map(median), ratio = candidate / base;
  console.log(JSON.stringify({ base: +base.toFixed(2), candidate: +candidate.toFixed(2), ratio: +ratio.toFixed(3), rounds, scriptOnly: js.map(v => +median(v).toFixed(2)), pass: ratio <= 1.15 }));
  if (ratio > 1.15) process.exitCode = 1;
})().catch(e => { console.error(e); process.exit(1); });
