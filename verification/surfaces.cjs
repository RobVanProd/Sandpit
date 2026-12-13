'use strict';

// Browser regression for the two standalone surface renderers. No edited HTML,
// additional game hooks or fixed machine poses are needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

async function exercise(browser, field) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({contentType:'text/css', body:''}));
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    window.sandpitQA?.pause();
    window.sandpitTest?.pause();
  }));
  const file = path.resolve(__dirname, '..', field ? 'field/index.html' : 'index.html');
  await page.goto(pathToFileURL(file).href + '?qa');
  assert.deepEqual(errors, []);
  if (field) await page.keyboard.press('1');
  else await page.click('#start');

  const motion = await page.evaluate(field => {
    const qa = field ? sandpitQA : sandpitTest;
    qa.step(24);
    qa.view(1);
    if (field) qa.draw(90);
    else qa.render(0);
    const {drawingBufferWidth: width, drawingBufferHeight: height} = gl;
    function pixels() {
      const data = new Uint8Array(width * height * 4);
      render(0);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    }
    // Change the water clock alone. The camera, terrain, other animations and
    // simulation are frozen, so a screen-space shimmer cannot pass this test.
    const first = pixels();
    const repeat = pixels();
    const uniform = gl.uniform1f.bind(gl);
    gl.uniform1f = (location, t) => uniform(location, location === waterU.time ? t + .42 : t);
    const later = pixels();
    gl.uniform1f = uniform;
    let blue = 0, moving = 0, stable = 0, flicker = 0;
    for (let i = 0; i < first.length; i += 4) {
      const delta = other => Math.abs(first[i] - other[i]) + Math.abs(first[i+1] - other[i+1])
        + Math.abs(first[i+2] - other[i+2]);
      if (delta(repeat)) flicker++;
      if (first[i+1] > first[i]+28 && first[i+2] > first[i]+24) {
        blue++;
        if (delta(later) > 15) moving++;
      }
      if (first[i] > first[i+2]+60 && !delta(later)) stable++;
    }
    return {blue, moving, stable, flicker, triangles: waterCount/3, error: gl.getError()};
  }, field);
  assert.equal(motion.error, 0);
  assert.equal(motion.flicker, 0, 'Redrawing an unchanged scene should be stable');
  assert(motion.moving > 500 && motion.moving / motion.blue > .1, JSON.stringify(motion));
  assert(motion.stable > 10000, 'Dry ground stays still when the creek animates');

  const tracks = [];
  for (const unit of [0, 2]) {
    await page.evaluate(field => field ? sandpitQA.scenario(0) : sandpitTest.reset(0), field);
    await page.keyboard.press(String(unit + 1));
    await page.keyboard.down('i');
    await page.keyboard.down('w');
    const result = await page.evaluate(({field, unit}) => {
      const qa = field ? sandpitQA : sandpitTest;
      const rig = (field ? vehicles : rigs)[unit];
      const width = field ? (unit ? .96 : .82) : (unit ? .76 : .68);
      const tail = field ? (unit ? 1.24 : .73) : (unit ? .91 : .48);
      const points = [];
      for (let j = 0; j < 43; j++) {
        qa.step(1);
        const s = Math.sin(rig.yaw), c = Math.cos(rig.yaw);
        const x = rig.x - s * tail, z = rig.z - c * tail;
        points.push([-width, 0, width].map(offset => [x + c * offset, z - s * offset]));
      }
      if (field) qa.draw();
      else qa.render(0);
      const read = () => [0, 1, 2].map(lane =>
        points.filter(p => treadMarks.sample(...p[lane]) !== 128).length);
      const lanes = read();
      if (field) qa.scenario(0);
      else qa.reset(0);
      return {lanes, afterReset: read(), error: gl.getError()};
    }, {field, unit});
    await page.keyboard.up('w');
    await page.keyboard.up('i');
    assert.equal(result.error, 0);
    assert.deepEqual(result.afterReset, [0, 0, 0]);
    const [left, center, right] = result.lanes;
    assert(left > 20 && right > 20 && center === 0, JSON.stringify({field, unit, result}));
    tracks.push(result.lanes);
  }

  const lifecycle = await page.evaluate(field => {
    // Isolated patches in the disposable test page, after the real driving run.
    const depth = new Float32Array(h.length);
    const packed = new Float32Array(h.length * 4);
    prepareWater(depth, packed);
    const dry = waterCount;
    const center = Math.floor(NZ/2) * NX + Math.floor(NX/2);
    const old = h[center];
    depth[center] = packed[center*4+1] = .2;
    h[center] = h[center+1] - 1;
    prepareWater(depth, packed);
    const single = waterCount;
    const bank = packed[4*(center+1)+1];
    h[center] = old;
    depth.fill(0);
    const marks = treadMarks;
    const read = () => [-3, 0, 3].map(x => marks.sample(x, 0) !== 128);
    function place() {
      // A recovery must not stamp a line through the middle.
      for (const x of [-3, 3]) marks.stamp(0, x, 0, 0, 1, .22, true);
      marks.update(depth);
    }
    place();
    const fresh = read();
    depth.fill(.1);
    marks.update(depth);
    const flooded = read();
    depth.fill(0);
    place();
    for (let i = 0; i < h.length; i++) h[i] += i % NX < NX/2 ? .3 : -.3;
    marks.update(depth);
    return {dry, single, bank, fresh, flooded, regraded:read(), error: gl.getError()};
  }, field);
  assert.equal(lifecycle.error, 0);
  assert.equal(lifecycle.dry, 0);
  assert.equal(lifecycle.single, 18, 'Six triangles should touch one wet vertex');
  assert(lifecycle.bank < -.79 && lifecycle.bank > -.81, 'Clip below the dry bank');
  assert.deepEqual(lifecycle.fresh, [true, false, true]);
  assert.deepEqual(lifecycle.flooded, [false, false, false]);
  assert.deepEqual(lifecycle.regraded, [false, false, false]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(JSON.stringify({game: field ? 'field' : 'earthworks', motion, tracks, lifecycle}));
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  try {
    for (const field of [false, true]) await exercise(browser, field);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
