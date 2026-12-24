// Plan view of a machine as SVG: node tools/draw.mjs "a+b" 9 9 out.svg [a b]
// With inputs, the machine is played first and every domino is drawn the way it ended up.
import { writeFileSync } from 'node:fs';
import { parse, build } from '../src/logic.js';
import { layout, present, read } from '../src/machine.js';
import { createWorld, D } from '../src/physics.js';

const [, , formula, A, B, out, a, b] = process.argv;
const m = layout(build(parse(formula), +A, +B));
const COLOR = { spine: '#888', input: '#e0a100', rail: '#e4572e', main: '#2a7de1', memory: '#2aa876', signal: '#b07cc6', display: '#d81b60', delay: '#555', start: '#000' };
const { x0, y0, x1, y1 } = m.bounds;
const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${(x1 - x0) * 5}" height="${(y1 - y0) * 5}"><rect x="${x0}" y="${y0}" width="100%" height="100%" fill="#fff"/>`];
for (const p of m.planks) parts.push(`<rect x="${p.x0}" y="${p.y0}" width="${p.x1 - p.x0}" height="${p.y1 - p.y0}" fill="#f1e8d8"/>`);
let line = `${formula} ${A} ${B}: ${m.stones.length} dominoes, ${(x1 - x0).toFixed(0)} x ${(y1 - y0).toFixed(0)} cm, margin ${m.margin.toFixed(2)} s`;
if (a !== undefined) {
  const absent = present(m, +a, +b), live = m.stones.map((_, i) => i).filter((i) => !absent.has(i));
  const w = createWorld(live.map((i) => m.stones[i]), m.planks);
  const index = new Map(live.map((s, i) => [s, i]));
  const t0 = performance.now(); let peak = 0;
  w.flick(index.get(m.start));
  while (w.awake.length && w.time < 60) { w.step(); peak = Math.max(peak, w.awake.length); }
  const fell = (s) => index.has(s) && w.upright(index.get(s)) < 0.75;
  live.forEach((s, i) => {
    const u = w.upright(i), q = m.stones[s], down = u < 0.75, o = i * 9;
    if (!down) { parts.push(box(q.x, q.y, q.a, D.t, D.w, COLOR[q.role], 0.45)); return; }
    const hx = w.rot[o + 2], hy = w.rot[o + 5], l = Math.hypot(hx, hy);
    parts.push(box(w.pos[i * 3], w.pos[i * 3 + 1], Math.atan2(hy, hx), D.h * l, D.w, COLOR[q.role], 1));
  });
  line += ` | ${a},${b} -> "${read(m, fell)}" in ${w.time.toFixed(1)} s, computed in ${((performance.now() - t0) / 1000).toFixed(1)} s, up to ${peak} moving`;
} else for (const q of m.stones) parts.push(box(q.x, q.y, q.a, D.t, D.w, COLOR[q.role], 1));
function box(x, y, ang, l, w, c, o) { return `<rect x="${-l / 2}" y="${-w / 2}" width="${l}" height="${w}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((ang * 180) / Math.PI).toFixed(1)})" fill="${c}" opacity="${o}"/>`; }
parts.push('</svg>');
writeFileSync(out, parts.join('\n'));
console.log(line);
