// What it takes to build a machine for real: a drawing at full size and a shopping list.
import { D, TRENCH } from './physics.js';
import { K } from './kit.js';

const INK = { start: '#111', spine: '#8a8378', delay: '#8a8378', input: '#d89600', railA: '#e23b36', railB: '#1f6fe0', main: '#d89600', memory: '#0a9468', signal: '#8350d6', display: '#1f2c52' };
const kind = (s) => (s.role === 'rail' ? (s.of === 'a' ? 'railA' : 'railB') : s.role);

export function shopping(m) {
  const colors = {};
  for (const s of m.stones) colors[kind(s)] = (colors[kind(s)] || 0) + 1;
  const w = m.bounds.x1 - m.bounds.x0, h = m.bounds.y1 - m.bounds.y0;
  return { colors, dominoes: m.stones.length, planks: m.planks.map((p) => ({ length: p.x1 - p.x0, width: p.y1 - p.y0 })), width: w, height: h, thickness: TRENCH, gap: K.half * 2 };
}

/** Plan view in millimetres, one to one. */
export function drawing(m, title) {
  const { x0, y0, x1, y1 } = m.bounds, w = (x1 - x0) * 10, h = (y1 - y0) * 10, f = (v) => v.toFixed(1);
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${f(w)} ${f(h)}"><title>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>`];
  for (const p of m.planks) out.push(`<rect x="${f((p.x0 - x0) * 10)}" y="${f((p.y0 - y0) * 10)}" width="${f((p.x1 - p.x0) * 10)}" height="${f((p.y1 - p.y0) * 10)}" fill="#f4ead8" stroke="#a98d62" stroke-width=".4"/>`);
  for (const s of m.stones) out.push(`<rect x="${-D.t * 5}" y="${-D.w * 5}" width="${D.t * 10}" height="${D.w * 10}" transform="translate(${f((s.x - x0) * 10)} ${f((s.y - y0) * 10)}) rotate(${f((s.a * 180) / Math.PI)})" fill="${INK[kind(s)]}"/>`);
  out.push('</svg>');
  return out.join('\n');
}
