"use strict";
// Gates J1-J5 from PROTOCOL.md: scripted players on the five Earthworks jobs, stick and button inputs only.
// usage: node jobs.cjs [path to an Earthworks html file] [--out results.json]
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const args = process.argv.slice(2), at = args.indexOf("--out"), out = at < 0 ? null : args.splice(at, 2)[1];
const file = path.resolve(args[0] || path.join(__dirname, "../../index.html"));
const order = [3, 4, 5, 1, 2];

const clumsy = seed => ({ lag: 8, coarse: true, sway: Math.PI / 9, limit: 180, seed });
const runs = [
  ...order.map(mode => ["clean", mode, { limit: 420 }]),
  ...order.map(mode => ["idle", mode, { limit: 300, idle: true }]),
  ...Array.from({ length: 10 }, (_, i) => ["clumsy", 3, clumsy(i + 1)]),
  ["dam", 1, { limit: 420, plan: "dam" }],
];

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.SANDPIT_CHROMIUM || process.env.CHROME_BIN,
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  // Longest first, so the last player is not left running alone.
  const results = [], errors = [], queue = [...runs].sort((a, b) => b[2].limit * (b[0] !== "clean") - a[2].limit * (a[0] !== "clean"));
  const player = async () => {
    // One context each, so earned bottle caps and page state cannot leak between players.
    while (queue.length) {
      const [kind, mode, options] = queue.shift(), context = await browser.newContext(), page = await context.newPage();
      page.on("pageerror", e => errors.push(`${kind} ${mode}: ${e.message}`));
      await page.goto(pathToFileURL(file).href + "?qa");
      await page.waitForFunction(() => window.sandpitTest);
      await page.evaluate(() => window.sandpitTest.pause());
      await page.addScriptTag({ path: path.join(__dirname, "driver.js") });
      results.push({ kind, seed: options.seed, ...await page.evaluate(([m, o]) => window.playJob(m, o), [mode, options]) });
      await context.close();
    }
  };
  try {
    const crew = Math.min(4, os.availableParallelism());
    await Promise.all(Array.from({ length: crew }, player));
  } finally { await browser.close(); }

  const of = kind => order.map(m => results.find(r => r.kind === kind && r.mode === m));
  const clean = of("clean"), idle = of("idle"), hands = results.filter(r => r.kind === "clumsy").sort((a, b) => a.seed - b.seed),
    dam = results.find(r => r.kind === "dam"), creek = clean[3], times = clean.map(r => r.won ? r.seconds : null);
  const gates = {
    J1: { pass: clean.every(r => r.won), seconds: times },
    J2: { pass: hands.filter(r => r.won).length >= 9, won: hands.filter(r => r.won).length, seconds: hands.map(r => r.won ? r.seconds : null) },
    J3: { pass: idle.every(r => !r.won && !r.peakStep && r.peakPart <= 0.25), peak: idle.map(r => r.won ? "won" : r.peakStep ? "step" : r.peakPart) },
    J4: { pass: times[0] < 60 && times.every(Boolean) && times[4] > times[0], everyStepRises: times.every((v, i) => !i || v > times[i - 1]), seconds: times },
    J5: { pass: creek.won && (!dam.won || creek.seconds < dam.seconds), card: creek.won ? creek.seconds : null, dam: dam.won ? dam.seconds : `no win in ${dam.seconds}` },
    books: { pass: results.every(r => r.sandError < 1e-8), sand: Math.max(...results.map(r => r.sandError)), water: Math.max(...results.map(r => r.waterError)) },
    page: { pass: !errors.length, errors },
  };
  for (const [name, gate] of Object.entries(gates)) console.log(name, JSON.stringify(gate));
  if (out) fs.writeFileSync(out, JSON.stringify({ gates, runs: results }, null, 2) + "\n");
  const missed = Object.keys(gates).filter(k => !gates[k].pass);
  if (missed.length) throw new Error("Missed: " + missed.join(", "));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
