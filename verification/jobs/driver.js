// Runs in the page. Plays a job from its real spawn with stick and button inputs only.
// It reads what a player can see (machine poses, the card, the strings) and never writes state.
window.playJob = function playJob(mode, { lag = 0, coarse = false, sway = 0, seed = 1, limit = 600, idle = false, plan = mode } = {}) {
  const t = window.sandpitTest, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clip = v => Math.max(-1, Math.min(1, v));
  const queue = [];
  let ticks = 0, drift = 0, random = seed * 7919 + 13, peakPart = 0, peakStep = 0;
  const rand = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 4294967296;
  class Over extends Error {}
  t.reset(mode); t.start();
  const act = (c = {}) => {
    const wanted = { drive: 0, turn: 0, lift: 0, side: 0, dig: 0, dump: 0, feather: 0, ...c };
    if (coarse) for (const k of ["drive", "turn", "lift", "side"]) wanted[k] = Math.abs(wanted[k]) < 0.35 ? 0 : Math.sign(wanted[k]);
    queue.push(wanted);
    const now = queue.length > lag ? queue.shift() : { ...wanted, drive: 0, turn: 0, lift: 0, side: 0, dig: 0, dump: 0 };
    if (sway && ticks % 45 === 0) drift = (rand() * 2 - 1) * sway;
    t.step(1, now);
    ticks++;
    if (idle && ticks % 30 === 0) {
      const { part, step } = t.job;
      peakPart = Math.max(peakPart, part);
      peakStep = Math.max(peakStep, step);
    }
    if (t.won || ticks > limit * 30) throw new Over();
  };
  const wait = (n, c) => { for (let i = 0; i < n; i++) act(c); };
  const pick = n => { t.select(n); wait(2); };
  // Lift holds a height when given a number, or a stick position when given { stick }.
  const raise = (r, lift) => lift == null ? 0 : typeof lift === "object" ? lift.stick : clip((lift - r.lift) * 8);
  const face = (n, yaw, more = {}) => {
    const r = t.rigs[n];
    for (let i = 0; i < 260 && Math.abs(wrap(yaw - r.yaw)) > 0.05 + sway * 0.4; i++) act({ turn: clip(-wrap(yaw - r.yaw) * 2.5), lift: raise(r, more.lift) });
  };
  const go = (n, x, z, { back = false, lift, near = 0.3, until = 700, stop, pace = 1 } = {}) => {
    const r = t.rigs[n], tracked = n === 0 || n === 3;
    let still = 0;
    for (let i = 0; i < until; i++) {
      const gx = x - r.x, gz = z - r.z, dist = Math.hypot(gx, gz);
      if (dist < near || stop?.()) return true;
      const off = wrap(Math.atan2(gx, gz) + (back ? Math.PI : 0) + drift - r.yaw), before = [r.x, r.z];
      // Tracks pivot on the spot. Wheels only steer while rolling.
      const swing = tracked && Math.abs(off) > 0.6, dir = back ? -1 : 1;
      act({ drive: swing ? 0 : dir * pace, turn: clip(-off * 2.5) * (tracked ? 1 : dir), lift: raise(r, lift) });
      still = !swing && Math.hypot(r.x - before[0], r.z - before[1]) < 0.004 ? still + 1 : 0;
      if (still > 40) return false;
    }
    return false;
  };
  // One dozer pass along a line: blade down at `from`, lift past `to`, back up to `from`.
  const pass = (from, to, { hold = { stick: -1 }, up = 0.5, set = false } = {}) => {
    go(0, ...from, { lift: up, near: 0.4 });
    face(0, Math.atan2(to[0] - from[0], to[1] - from[1]), { lift: up });
    // `set` puts the edge on the sand before rolling, as the first card asks.
    for (let i = 0; set && i < 60 && t.rigs[0].lift > 0.06; i++) act({ lift: -1 });
    go(0, ...to, { lift: hold, near: 0.35, until: 420 });
    wait(14, { lift: 1 });
    go(0, ...from, { back: true, lift: up, near: 0.5 });
  };
  const plans = {
    3() {
      const { hole } = t.targets;
      for (;;) {
        // The arrow marks the emptiest lane.
        const z = t.job.step < 4 ? hole[1] : t.job.at[1];
        pass([-3.6, z], [hole[0] + 0.7, z], { set: true });
      }
    },
    4() {
      while (t.job.step < 3) pass([-8.2, 3.7], [-3.5, 3.7]);
      go(0, -10.6, 3.7, { back: true, lift: 0.5 });
      for (;;) act();
    },
    5() {
      const { stock, castle } = t.targets, loader = t.rigs[1], truck = t.rigs[2], home = [5.6, -3.5];
      pick(1);
      for (let load = 0; load < 8 && t.job.step < 3; load++) {
        // Bucket flat and low, drive in, curl, back straight out while lifting.
        for (let i = 0; i < 60 && loader.curl > 0.36; i++) act({ side: -1, lift: raise(loader, 0.02) });
        go(1, stock[0] + 0.6, stock[1] + [0, 0.5, -0.4][load % 3], { lift: 0.02, until: 200, stop: () => loader.payload > 0.6 });
        for (let i = 0; i < 34; i++) act({ side: 1, dig: 1 });
        go(1, ...home, { back: true, lift: 0.95, near: 0.6 });
        const [bx, bz] = t.bed();
        go(1, bx, bz, { lift: 0.95, until: 260, stop: () => Math.hypot(t.point(1, loader)[0] - bx, t.point(1, loader)[1] - bz) < 0.3 || t.point(1, loader)[0] > bx + 0.1 });
        wait(8);
        for (let i = 0; i < 70 && loader.payload > 0.01; i++) act({ side: -1, dump: 1, lift: raise(loader, 0.95) });
        go(1, ...home, { back: true, lift: 0.6, near: 0.6 });
      }
      pick(2);
      // Drive past the flag so the tailgate ends up over the plot.
      go(2, castle[0], castle[1] + 1.7, { near: 0.35, until: 500 });
      wait(10);
      for (;;) act({ lift: 1 });
    },
    1() {
      while (t.job.step === 0) pass([3.5, 1.2], [3.5, 3.9]);
      go(0, 7.0, 1.2, { lift: 0.5 });
      go(0, 7.6, -1.8, { lift: 0.5 });
      while (t.job.step === 1) pass([6.4, -1.8], [1.6, -1.8]);
      go(0, 1.6, 0.6, { lift: 0.5 });
      go(0, -4.6, 0.8, { lift: 0.5 });
      go(0, -9.4, 1.4, { lift: 0.5 });
      while (t.job.step === 2) pass([-8.4, 3.7], [-3.5, 3.7]);
      go(0, -10.6, 3.7, { back: true, lift: 0.5 });
      for (;;) act();
    },
    // Not on the card: shove the west bank into the creek until the dammed water finds the ponds.
    dam() {
      for (;;) {
        go(0, -7.6, 3.7, { lift: 0.6, near: 0.35, until: 400 });
        go(0, -2.2, 3.7, { lift: 0, near: 0.35, until: 400 });
        go(0, -7.6, 3.7, { back: true, lift: 0.6, near: 0.35, until: 400 });
      }
    },
    2() {
      const { spill, levee } = t.targets, digger = t.rigs[3], truck = t.rigs[2];
      const swing = (a, more = {}) => {
        for (let i = 0; i < 120 && Math.abs(wrap(a - digger.house)) > 0.05; i++) act({ side: clip(wrap(a - digger.house) * 4), ...more });
      };
      // Bearing of a point from the digger's slew ring, relative to its tracks.
      const toward = (x, z) => wrap(Math.atan2(x - digger.x, z - digger.z) - digger.yaw);
      const lateral = Math.asin(0.29 / 2.8);
      pick(3);
      while (t.job.step < 2 || truck.payload < 0.9) {
        const [mx, mz] = t.job.step ? spill : t.job.at;
        swing(toward(mx, mz) - lateral, { dump: digger.curl > 0.3 ? 1 : 0 });
        for (let i = 0; i < 40 && digger.lift > 0.1; i++) act({ lift: -1 });
        for (let i = 0; i < 46; i++) act({ dig: 1 });
        for (let i = 0; i < 50 && digger.lift < 0.85; i++) act({ lift: 1 });
        const [bx, bz] = t.bed();
        swing(toward(bx, bz) - lateral, { lift: 1 });
        for (let i = 0; i < 50 && digger.payload > 0.01; i++) act({ dump: 1 });
        wait(6);
      }
      pick(2);
      go(2, 3.2, 0.9, { near: 0.6 });
      go(2, 1.2, levee[1], { near: 0.6 });
      go(2, levee[0] - 1.45, levee[1], { near: 0.3 });
      wait(110, { lift: 1 });
      go(2, -7, levee[1], { near: 0.5, lift: 0 });
      for (;;) act();
    },
  };
  try { if (idle) for (;;) act(); else plans[plan](); } catch (e) { if (!(e instanceof Over)) throw e; }
  const j = t.job, s = t.state;
  return { mode, title: j.title, won: j.won, seconds: +(ticks / 30).toFixed(1), step: `${j.step + 1}/${j.steps}`, say: j.say, part: +j.part.toFixed(2), bonus: j.bonus,
    holeFill: +j.holeFill.toFixed(2), pushes: j.pushes, ponds: j.ponds.map(v => +v.toFixed(2)), camp: +j.camp.toFixed(3), campPeak: +j.campPeak.toFixed(3),
    received: +j.received.toFixed(2), delivered: +j.delivered.toFixed(2), scooped: +j.scooped.toFixed(2),
    strings: j.strings.map(l => `${l.name} ${l.part.toFixed(2)}`), sandError: Math.abs(s.mass - s.initial), waterError: Math.abs(s.waterError), peakPart: +peakPart.toFixed(3), peakStep, at: t.rigs.map(r => [+r.x.toFixed(1), +r.z.toFixed(1)]) };
};
