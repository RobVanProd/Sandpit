"use strict";
// Contact mechanics of the Earthworks edition on a staged bed of level, dry, loose sand.
// Every number is read from the heightfield after the game's own controls have run.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    await page.goto(pathToFileURL(path.join(__dirname, "../index.html")).href + "?qa");
    await page.waitForFunction(() => window.sandpitTest);
    const report = await page.evaluate(() => {
      const t = window.sandpitTest, grade = 0.6,
        neutral = { drive: 0, turn: 0, lift: 0, side: 0, dig: 0, dump: 0, feather: 0 },
        go = (count, changes = {}) => t.step(count, { ...neutral, ...changes }),
        mean = list => list.reduce((a, b) => a + b, 0) / list.length,
        rise = (x, z) => t.height(x, z) - grade;
      let sandError = 0;
      const audit = () => { sandError = Math.max(sandError, Math.abs(t.state.mass - t.state.initial)); };
      function stage() {
        t.reset(0);
        t.fixture(({ h, bed, water, wet, pack }) => {
          for (let i = 0; i < h.length; i++) { h[i] = grade; bed[i] = -0.9; water[i] = 0; wet[i] = 0.1; pack[i] = 0; }
        });
        t.aim(1, -11, -7, 0); t.aim(2, 11, -7, 0); t.aim(3, 11, 7, 0);
      }
      t.pause(); t.start();

      // 1. Tracks: the dozer heads along +X with its blade clear of the ground.
      stage();
      t.select(0); t.aim(0, -9, 0, Math.PI / 2);
      let dozer = t.rigs[0];
      dozer.lift = 0.5;
      go(100, { drive: 1 });
      const stations = [-8, -7.4, -6.8, -6.2, -5.6],
        band = offset => mean(stations.flatMap(x => [rise(x, offset), rise(x, -offset)])),
        ruts = { track: band(0.68), shoulder: band(1.1), belly: rise(-6.8, 0), freeSpeed: dozer.speed };
      audit();
      go(110, { drive: -1 });
      go(110, { drive: 1 });
      ruts.secondPass = band(0.68);
      audit();

      // 2. Blade: lower it and push. Lateral axis is Z, travel is +X.
      stage();
      t.select(0); t.aim(0, -9, 0, Math.PI / 2);
      dozer = t.rigs[0];
      dozer.lift = 0.5;
      dozer.curl = 0.5;
      go(10);
      const start = dozer.x;
      // Just behind the edge and ahead of the tracks nothing may stand above the
      // edge. Once the cut is established the edge itself must hold its height.
      let leak = -1;
      const leaks = [];
      const edges = [], windrow = [], passed = [];
      for (let k = 0; k < 150; k++) {
        go(1, { drive: 1, lift: -1 });
        const [ex, ey] = t.tip(0, dozer);
        if (k < 50) continue;
        edges.push(ey - grade);
        passed.push([ex, ey]);
        for (let z = -0.8; z <= 0.8; z += 0.2) {
          const above = t.height(ex - 0.2, z) - ey;
          leak = Math.max(leak, above);
          leaks.push(above);
        }
      }
      // Between the tracks the finished floor is the surface the edge swept, plus
      // whatever the inner rut shoulders have squeezed back under the belly.
      const front = dozer.x + 1.2,
        swept = passed.filter(([x]) => x < front - 0.3).map(([x, y]) => t.height(x, 0) - y);
      // A held blade may ramp steadily into the ground. It must not wander about that ramp.
      const xs = passed.map(q => q[0]), mx = mean(xs), my = mean(edges),
        slope = xs.reduce((sum, x, i) => sum + (x - mx) * (edges[i] - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0),
        wander = edges.map((y, i) => y - my - slope * (xs[i] - mx));
      const edge = t.tip(0, dozer);
      for (let x = start + 4; x < edge[0] - 0.7; x += 0.25) for (const z of [-1.4, 1.4]) windrow.push(rise(x, z));
      let heapPeak = -1;
      for (let x = edge[0]; x < edge[0] + 1.2; x += 0.1) for (let z = -1; z <= 1; z += 0.2) heapPeak = Math.max(heapPeak, rise(x, z));
      const blade = {
        leak, leakMean: mean(leaks), floorOffset: mean(swept), floorWorst: Math.max(...swept.map(Math.abs)),
        edgeMean: mean(edges), edgeSlope: slope, edgeWander: Math.max(...wander) - Math.min(...wander),
        windrow: mean(windrow), heapPeak, heapLitres: dozer.heap,
        loadedSpeed: dozer.speed, samples: edges.length, travel: edge[0] - start,
      };
      audit();
      // Raise the blade and back away. The heap must stay where it was pushed.
      const heapAt = edge[0] + 0.45;
      go(45, { lift: 1 });
      go(60, { drive: -1 });
      go(40);
      blade.heapLeft = Math.max(...[-0.6, -0.3, 0, 0.3, 0.6].map(z => rise(heapAt, z)));
      blade.heapAfterRaise = dozer.heap;
      blade.grains = t.grains.length;
      audit();

      // 3. Bucket: a stationary loader bite, measured across and along the machine.
      stage();
      t.select(1); t.aim(1, 0, 0, Math.PI / 2);
      const loader = t.rigs[1];
      // Hold the bucket rolled forward so its lip stays in level ground.
      for (let k = 0; k < 45; k++) { loader.curl = 0.25; loader.lift = 0.025; go(1, { dig: 1 }); }
      go(40);
      const lip = t.point(1, loader);
      let across = 0, along = 0;
      for (let d = -1.6; d <= 1.6; d += 0.05) {
        if (rise(lip[0] - 0.2, lip[1] + d) < -0.02) across += 0.05;
        if (rise(lip[0] - 0.2 + d, lip[1]) < -0.02) along += 0.05;
      }
      const bucket = { across, along, payload: loader.payload };
      audit();
      return { ruts, blade, bucket, sandError, finite: t.state.finite };
    });
    console.log(JSON.stringify(report, null, 2));
    const { ruts, blade, bucket } = report;
    assert.ok(ruts.track < -0.015, "Tracks leave a depression in loose sand");
    assert.ok(ruts.shoulder > 0.004, "Displaced sand forms shoulders beside the ruts");
    assert.ok(Math.abs(ruts.belly) < 0.02, "Sand between the tracks is not hauled away");
    assert.ok(ruts.secondPass > ruts.track * 1.4, "Packed ruts resist further passes");
    assert.ok(blade.travel > 5 && blade.edgeMean < -0.01, "The edge runs below grade for a real distance");
    assert.ok(blade.leak < 0.015, "Nothing stands above the cutting edge under the blade");
    assert.ok(Math.abs(blade.floorOffset) < 0.03 && blade.floorWorst < 0.045, "The finished floor follows the surface the edge swept");
    assert.ok(Math.abs(blade.edgeSlope) < 0.03 && blade.edgeWander < 0.02, "The edge holds a steady line instead of porpoising");
    assert.ok(blade.heapPeak > 0.15 && blade.heapLitres > 0.15, "Cut sand rides ahead of the blade as a heap");
    assert.ok(blade.windrow > 0.004, "Sand spills past the blade ends into windrows");
    assert.ok(blade.loadedSpeed < 0.85 * ruts.freeSpeed, "A loaded blade slows the dozer");
    assert.ok(blade.heapLeft > 0.12 && blade.heapAfterRaise < 0.02 && blade.grains === 0, "A raised blade leaves its heap at rest");
    assert.ok(bucket.payload > 0.05 && bucket.across > 1.5 * bucket.along, "The loader cuts a bucket-wide slot");
    assert.ok(report.finite && report.sandError < 1e-8, "Sand volume is conserved throughout");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
