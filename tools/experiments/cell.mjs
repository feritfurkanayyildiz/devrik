// A memory cell exactly as machines use it: the first of four columns tips the rail, the others wait.
import { play, plates } from './common.mjs';
import { stone, sideLine, K, DOWN, BEFORE, AFTER, GAP, ROW, CROSS, TIP } from '../../src/kit.js';
import { TRENCH } from '../../src/physics.js';
import { COLUMN } from '../../src/machine.js';
export const cases = [];
for (const jitter of [0.05, 0.1]) for (const column of [COLUMN, COLUMN + 1.2, COLUMN + 3]) cases.push({ jitter, column });
export function trial({ jitter, column }, rnd) {
  const d = [];
  for (let k = 5; k > 0; k--) d.push(stone(0, BEFORE - GAP - k * K.pitch, DOWN));
  const idle = [];
  let mainEnd;
  for (let c = 0; c < 4; c++) {
    const from = d.length;
    d.push(stone(c * column, BEFORE - GAP, DOWN));
    for (const y of [0, ROW]) d.push(...sideLine(c * column, y), stone(c * column, y + BEFORE, DOWN), stone(c * column, y + AFTER, DOWN));
    if (c) for (let i = from; i < d.length; i++) idle.push(i); else mainEnd = d.length - 1;
  }
  const rail = d.length;
  const xs = [...[4, 3, 2, 1].map((k) => CROSS[0] - k * K.rail), CROSS[0]];
  for (let c = 0; c < 4; c++) {
    xs.push(c * column + CROSS[1], c * column + TIP);
    const rest = column + CROSS[0] - TIP, parts = Math.ceil(rest / 3 - 0.01);
    for (let k = 1; k <= parts; k++) xs.push(c * column + TIP + (rest * k) / parts);
  }
  for (const x of xs) d.push(stone(x, 0, 0, -TRENCH));
  const end = d.length - 1;
  for (const x of xs) d.push(stone(x, ROW, 0, -TRENCH));
  const p = play(d, plates(0, ROW), [[0, 0]], { rnd, jitter }), q = play(d, plates(0, ROW), [[rail, 0]], { rnd, jitter });
  return {
    main: p.fell(mainEnd), tip: p.fell(end) && p.fell(d.length - 1), back: !p.fell(rail),
    quiet: idle.every((i) => p.w.upright(i) > 0.98), // waiting columns are not touched
    pass: q.fell(end) && !q.fell(0) && idle.every((i) => q.w.upright(i) > 0.98),
  };
}
