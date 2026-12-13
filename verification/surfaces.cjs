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
    // Isolate the GPU velocity and sediment channels at identical view,
    // time and shoreline. Restore the real texture before driving.
    const current = field ? detailTex : flowPixels;
    function upload(samples) {
      gl.activeTexture(field ? gl.TEXTURE1 : gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, field ? detailT : flowTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ, gl.RGBA, gl.FLOAT, samples);
    }
    const redirected = current.slice(), muddy = current.slice();
    for (let i = 0; i < current.length; i += 4) {
      redirected[i] = 2;
      redirected[i+1] = -.75;
      muddy[i+3] = 1;
    }
    upload(redirected);
    const shifted = pixels();
    upload(muddy);
    const silted = pixels();
    upload(current);
    const restored = pixels();
    let blue = 0, moving = 0, stable = 0, flicker = 0, flow = 0, silt = 0;
    for (let i = 0; i < first.length; i += 4) {
      const delta = other => Math.abs(first[i] - other[i]) + Math.abs(first[i+1] - other[i+1])
        + Math.abs(first[i+2] - other[i+2]);
      if (delta(repeat) || delta(restored)) flicker++;
      if (first[i+1] > first[i]+28 && first[i+2] > first[i]+24) {
        blue++;
        if (delta(later) > 15) moving++;
        if (delta(shifted) > 15) flow++;
        if (silted[i] - first[i] > 12 && first[i+2] - silted[i+2] > 8) silt++;
      }
      if (first[i] > first[i+2]+60 && !delta(later)) stable++;
    }
    return {blue, moving, stable, flicker, flow, silt, triangles: waterCount/3, error: gl.getError()};
  }, field);
  assert.equal(motion.error, 0);
  assert.equal(motion.flicker, 0, 'Redrawing an unchanged scene should be stable');
  assert(motion.moving > 500 && motion.moving / motion.blue > .1, JSON.stringify(motion));
  assert(motion.flow > 200, 'Reflections respond to the direction of flow');
  assert(motion.silt > 200, 'Suspended silt warms the channel color');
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
      // Inspect pad-level detail at a driving distance. The wide overview
      // deliberately fades sub-pixel edges into the physical rut.
      if (field) {
        qa.view(2);
        qa.draw(90);
      } else {
        qa.camera(unit ? .2 : 1.4, 3.65);
        qa.view(1);
        qa.render(0);
      }
      const read = () => [0, 1, 2].map(lane =>
        points.filter(p => treadMarks.sample(...p[lane]) !== 128).length);
      const lanes = read();
      const {drawingBufferWidth: pw, drawingBufferHeight: ph} = gl;
      function readGround() {
        const bytes = new Uint8Array(pw*ph*4);
        render(0);
        gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        return bytes;
      }
      // Clearing the detail map alone must change the rendered ground, even
      // when the broad physical rut and compaction are still present.
      const marked = readGround();
      treadMarks.clear();
      treadMarks.update(field ? w : water);
      const plain = readGround();
      let visible = 0;
      for (let i = 0; i < plain.length; i += 4)
        if (Math.abs(marked[i] - plain[i]) > 9) visible++;
      qa.step(5); // Leave fresh marks for the reset check.
      const s = Math.sin(rig.yaw), c = Math.cos(rig.yaw);
      points.push([-width, 0, width].map(offset =>
        [rig.x - s*tail + c*offset, rig.z - c*tail - s*offset]));
      const stamped = read()[0] > 0;
      if (field) qa.scenario(0);
      else qa.reset(0);
      return {lanes, visible, stamped, afterReset: read(), error: gl.getError()};
    }, {field, unit});
    await page.keyboard.up('w');
    await page.keyboard.up('i');
    assert.equal(result.error, 0);
    assert(result.visible > 20, JSON.stringify({field, unit, result}));
    assert(result.stamped, 'Check reset with a fresh imprint');
    assert.deepEqual(result.afterReset, [0, 0, 0]);
    const [left, center, right] = result.lanes;
    assert(left > 20 && right > 20 && center === 0, JSON.stringify({field, unit, result}));
    tracks.push({lanes:result.lanes, visible:result.visible});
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
  let landscape;
  if (field) {
    // Recreate a short phone viewport. Catch clipped text and the Basin B
    // marker covering the parked dump truck before the player starts driving.
    await page.setViewportSize({ width: 844, height: 390 });
    landscape = await page.evaluate(() => {
      sandpitQA.scenario(0);
      sandpitQA.view(1);
      sandpitQA.draw(90);
      const canvas = document.getElementById('markers');
      const ctx = canvas.getContext('2d');
      const {width, height} = canvas.getBoundingClientRect();
      const boxes = [];
      const fill = ctx.fillRect.bind(ctx);
      ctx.fillRect = (x,y,w,h) => {
        if (w > 12 && h === 16) boxes.push([x,y,x+w,y+h]);
        fill(x,y,w,h);
      };
      markDraw();
      ctx.fillRect = fill;
      const cabs = vehicles.map(rig => {
        const [u,v] = project(rig.x,rig.y+1.1,rig.z);
        return [(u*.5+.5)*width, (.5-v*.5)*height];
      });
      return {
        labels: boxes.length,
        clipped: boxes.filter(([l,t,r,b]) => l<0 || t<0 || r>width || b>height).length,
        covered: boxes.filter(([l,t,r,b]) =>
          cabs.some(([x,y]) => x>l && y>t && x<r && y<b)).length,
      };
    });
    assert.deepEqual(landscape, {labels:4, clipped:0, covered:0});
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(JSON.stringify({game: field ? 'field' : 'earthworks', motion, tracks, lifecycle, landscape}));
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
