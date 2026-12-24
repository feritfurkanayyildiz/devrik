// One trench, one rail, one main line. A crossing and a gate differ only in where two dominoes stand.
import { play, plates } from './common.mjs';
import { stone, K, DOWN, BEFORE, AFTER, GATE, CROSS } from '../../src/kit.js';
import { TRENCH } from '../../src/physics.js';
export const cases = [];
for (const jitter of [0.06, 0.12]) for (const gate of [false, true]) cases.push({ gate, jitter });
export function trial({ gate, jitter }, rnd) {
  const d = [];
  for (let k = 11; k >= 0; k--) d.push(stone(0, BEFORE - k * K.pitch, DOWN));
  for (let k = 0; k < 8; k++) d.push(stone(0, AFTER + k * K.pitch, DOWN));
  const rail = d.length, xs = gate ? GATE : CROSS;
  for (let k = 6; k > 0; k--) d.push(stone(xs[0] - k * K.rail, 0, 0, -TRENCH));
  for (const x of xs) d.push(stone(x, 0, 0, -TRENCH));
  for (let k = 1; k < 7; k++) d.push(stone(xs[1] + k * K.rail, 0, 0, -TRENCH));
  const go = (railAt, mainAt) => {
    const f = [];
    if (mainAt !== null) f.push([0, mainAt]);
    if (railAt !== null) f.push([rail, railAt]);
    const p = play(d, plates(0), f, { rnd, jitter });
    return [p.fell(19), p.fell(d.length - 1)];
  };
  const both = go(0, 1.2), main = go(null, 0), only = go(0, null);
  return { road: both[0] && both[1], main: main[0] === !gate && !main[1], rail: !only[0] && only[1] };
}
