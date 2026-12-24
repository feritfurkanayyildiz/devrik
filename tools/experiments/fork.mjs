import { play, plates } from './common.mjs';
import { stone, between, K, DOWN } from '../../src/kit.js';
export const cases = [];
for (const fork of [1.36]) for (const turn of [0.36]) for (const apart of [2, 3, 4, 5]) cases.push({ fork, turn, apart });
export function trial({ fork, turn, apart }, rnd) {
  // fork
  const d = [];
  for (let k = 5; k >= 0; k--) d.push(stone(0, -k * K.pitch, DOWN));
  const ends = [];
  for (const s of [-1, 1]) {
    const a = stone(s * fork, K.pitch, DOWN - s * turn), b = stone(s * apart, K.pitch + 8, DOWN);
    d.push(a, ...between(a, b), b); ends.push(d.length - 1);
  }
  const f = play(d, plates(), [[0, 0]], { rnd });
  // merge, entered from one side only
  const m = [], start = [], other = [];
  for (const s of [-1, 1]) {
    const a = stone(s * apart, -K.pitch - 8, DOWN), b = stone(s * fork, -K.pitch, DOWN + s * turn);
    start.push(m.length); m.push(a, ...between(a, b), b); other.push(m.length - 1);
  }
  const first = m.length;
  for (let k = 0; k < 6; k++) m.push(stone(0, k * K.pitch, DOWN));
  const r = {};
  for (const s of [0, 1]) {
    const g = play(m, plates(), [[start[s], 0]], { rnd });
    r['merge' + s] = g.fell(m.length - 1) && !g.fell(other[1 - s]) && g.fell(first);
  }
  return { fork: ends.every(f.fell), ...r };
}
