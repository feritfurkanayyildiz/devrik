// How fast is a wave? The layout needs to know, for it lets two waves race.
//   node tools/bench.mjs                    a straight row at different distances
//   node tools/bench.mjs "a+b" 9 9 7 5      every part of a whole machine, measured and as planned
import { createWorld, TRENCH } from '../src/physics.js';
import { parse, build } from '../src/logic.js';
import { layout } from '../src/machine.js';
import { playMachine } from './verify.mjs';

const [formula, A, B, a, b] = process.argv.slice(2);
if (!formula) {
  console.log('distance  fell   cm/s');
  for (const pitch of [1.4, 1.8, 2.0, 2.2, 2.4, 2.6, 3.0, 3.6, 4.0]) {
    const w = createWorld(Array.from({ length: 60 }, (_, k) => ({ x: k * pitch, y: 0, z: -TRENCH, a: 0 })), []);
    w.flick(0);
    while (w.awake.length && w.time < 8) w.step();
    const fell = Array.from({ length: 60 }, (_, i) => w.upright(i) < 0.75).filter(Boolean).length;
    console.log(`${pitch.toFixed(1).padStart(8)}  ${fell}/60  ${((20 * pitch) / (w.wokenAt[50] - w.wokenAt[30])).toFixed(0).padStart(4)}`);
  }
} else {
  const m = layout(build(parse(formula), +A, +B)), { world, live } = playMachine(m, +a, +b), at = new Map(live.map((s, i) => [s, i])), bins = new Map();
  for (let i = 1; i < m.stones.length; i++) {
    const p = m.stones[i - 1], s = m.stones[i], gap = Math.hypot(s.x - p.x, s.y - p.y);
    if (!at.has(i) || !at.has(i - 1) || p.role !== s.role || !(s.t > p.t) || gap > 5.5) continue;
    const t0 = world.wokenAt[at.get(i - 1)], t1 = world.wokenAt[at.get(i)];
    if (t0 < 0 || t1 <= t0) continue;
    const key = `${s.role.padEnd(8)} ${Math.abs(s.a - p.a) > 0.02 ? 'bend    ' : 'straight'} ${gap.toFixed(1)}`, q = bins.get(key) || [0, 0, 0];
    bins.set(key, [q[0] + 1, q[1] + t1 - t0, q[2] + s.t - p.t]);
  }
  console.log('part     shape    gap  count  measured  planned (ms)');
  for (const [k, [n, t, e]] of [...bins].sort()) if (n > 15) console.log(`${k}  ${String(n).padStart(5)}  ${((t / n) * 1000).toFixed(1).padStart(8)}  ${((e / n) * 1000).toFixed(1).padStart(7)}`);
}
