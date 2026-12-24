// Plays a machine for every pair of inputs and compares the display with the answer.
//   node tools/verify.mjs "a+b" 9 9 [placement error in cm] [how many pairs]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { parse, build } from '../src/logic.js';
import { layout, present, read } from '../src/machine.js';
import { createWorld } from '../src/physics.js';
import { rng } from './rng.mjs';

export function playMachine(m, a, b, { jitter = 0, seed = 1, limit = 90 } = {}) {
  const absent = present(m, a, b), live = m.stones.map((_, i) => i).filter((i) => !absent.has(i));
  const rnd = rng(seed), j = () => (rnd() - 0.5) * 2 * jitter;
  const w = createWorld(live.map((i) => { const s = m.stones[i]; return { x: s.x + j(), y: s.y + j(), z: s.z, a: s.a + j() / 2 }; }), m.planks);
  const index = new Map(live.map((s, i) => [s, i]));
  w.flick(index.get(m.start));
  while (w.awake.length && w.time < limit) w.step();
  const fell = (s) => index.has(s) && w.upright(index.get(s)) < 0.75;
  return { text: read(m, fell), time: w.time, call: closestCall(m, w, index), fallen: live.filter((s) => fell(s)).length, world: w, live };
}

/** The smallest time by which a rail was down before a main wave reached it. Below zero is a race lost. */
function closestCall(m, w, index) {
  let least = Infinity;
  const woke = (s) => { const i = index.get(s); return i === undefined ? -1 : w.wokenAt[i]; };
  const rails = m.trench.filter((t) => t.rom === undefined).map((t) => ({ y: t.y, input: m.inputs.find((q) => q.level === t.level).at[t.value], list: [] }));
  m.stones.forEach((s, i) => { if (s.role === 'rail') rails.find((r) => Math.abs(r.y - s.y) < 0.1).list.push(i); });
  for (const r of rails) {
    if (!index.has(r.input)) continue; // this rail was told to stay up
    m.stones.forEach((s, i) => {
      if (s.role !== 'main' || woke(i) < 0 || Math.abs(s.y - (r.y - 2.3)) > 0.4) return;
      const passed = r.list.find((q) => m.stones[q].x >= s.x);
      if (passed !== undefined && woke(passed) >= 0) least = Math.min(least, woke(i) - woke(passed));
    });
  }
  return least;
}

if (isMainThread && process.argv[1]?.endsWith('verify.mjs')) {
  const [formula, A, B, jitter = 0, limit = 1e9] = process.argv.slice(2);
  const f = parse(formula), jobs = [], t0 = performance.now();
  for (let a = 0; a <= +A; a++) for (let b = 0; b <= +B; b++) if (f(a, b) >= 0 && Number.isInteger(f(a, b))) jobs.push([a, b]);
  if (jobs.length > +limit) { const r = rng(7); jobs.sort(() => r() - 0.5); jobs.length = +limit; }
  const total = jobs.length, wrong = [], times = [], calls = [];
  await Promise.all(Array.from({ length: Math.min(total, Math.max(1, +process.env.CORES || availableParallelism() - 2)) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { formula, A: +A, B: +B, jitter: +jitter } });
    const feed = () => { const j = jobs.pop(); if (j) w.postMessage(j); else { w.terminate(); done(); } };
    w.on('message', (r) => { times.push(r.time); calls.push(r.call); if (r.text.trim() !== String(f(r.a, r.b))) wrong.push(r); feed(); });
    w.on('error', fail); feed();
  })));
  const m = layout(build(f, +A, +B));
  console.log(`${formula} (${A}, ${B})  ${m.stones.length} dominoes  ${total - wrong.length}/${total} right  closest call ${Math.min(...calls).toFixed(2)} s (planned ${m.margin.toFixed(2)})  longest ${Math.max(...times).toFixed(1)} s  [${((performance.now() - t0) / 1000).toFixed(0)} s]`);
  for (const r of wrong.slice(0, 6)) console.log(`   ${r.a}, ${r.b}: read "${r.text}", expected ${f(r.a, r.b)}`);
  process.exitCode = wrong.length ? 1 : 0;
} else if (!isMainThread && workerData?.formula) {
  const { formula, A, B, jitter } = workerData, m = layout(build(parse(formula), A, B));
  parentPort.on('message', ([a, b]) => { const { text, time, call } = playMachine(m, a, b, { jitter, seed: a * 100 + b + 1 }); parentPort.postMessage({ a, b, text, time, call }); });
}
