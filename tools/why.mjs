// Finds out where a wave died or jumped: node tools/why.mjs "max(a,b)" 9 9 1 9
import { parse, build } from '../src/logic.js';
import { layout } from '../src/machine.js';
import { playMachine } from './verify.mjs';

const [, , formula, A, B, a, b, jitter = 0] = process.argv;
const f = parse(formula), m = layout(build(f, +A, +B));
const r = playMachine(m, +a, +b, { jitter: +jitter, seed: a * 100 + +b + 1 }), w = r.world;
const at = new Map(r.live.map((s, i) => [s, i]));
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
const text = String(f(+a, +b)).padStart(m.digits, ' ');
console.log(`read "${r.text}", expected "${text}"`);
const near = (s0, d = 6) => r.live.forEach((s, i) => {
  const q = m.stones[s];
  if (Math.hypot(q.x - s0.x, q.y - s0.y) < d) console.log('     ', q.role.padEnd(8), (q.x - s0.x).toFixed(2).padStart(6), (q.y - s0.y).toFixed(2).padStart(6), 'turn', String(Math.round(q.a * 57.3)).padStart(4), 'z', q.z, 't', w.wokenAt[i].toFixed(3), 'up', w.upright(i).toFixed(2));
});
for (let d = 0; d < m.digits; d++) for (const s of 'abcdefg') {
  const want = text[d] !== ' ' && DIGITS[+text[d]].includes(s);
  const wire = m.stones.map((q, i) => [q, i]).filter(([q]) => (q.role === 'signal' || q.role === 'display') && q.digit === d && q.segment === s);
  if (!wire.length) continue;
  const down = wire.map(([, i]) => w.upright(at.get(i)) < 0.75);
  const any = down.some(Boolean), last = down[down.length - 1];
  if (want === last && want === any) continue;
  const k = want ? down.lastIndexOf(true) : down.indexOf(true);
  console.log(`digit ${d} ${s}: wanted ${want}, ${want ? 'stopped after' : 'started at'} ${k < 0 ? 'nothing' : `${wire[k][0].role} x ${wire[k][0].x.toFixed(1)} y ${wire[k][0].y.toFixed(1)}`} (${k + 1} of ${wire.length})`);
  if (k >= 0) near(wire[k][0]);
  else { // the memory should have tipped it here
    const c = m.rom.columns.find((q) => q.value === f(+a, +b)), row = m.rom.rows.find((q) => q.digit === d && q.segment === s);
    near({ x: c.x, y: row.y }, 9);
  }
}
