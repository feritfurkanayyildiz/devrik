// The building blocks. Everything a machine is made of is one of these arrangements.
// Main lines flow towards +y on the raised board, rails flow towards +x inside trenches.
import { D, TRENCH } from './physics.js';

export const DOWN = Math.PI / 2;
export const K = {
  half: 1.42, // half width of a trench
  near: 0.2, // gap between the edge of a trench and the domino before it
  far: 0.7, // and the domino after it
  pitch: 2.2, // spacing on main lines
  rail: 2.4, // spacing on rails
  fork: 1.36, // sideways offset of the two dominoes after a fork, before a merge
  forkTurn: 0.36, // and how far they turn outwards
};
/** Centre of the last domino before a trench and the first one after it, relative to its middle. */
export const BEFORE = -(K.half + K.near + D.t / 2);
export const AFTER = K.half + K.far + D.t / 2;

export const stone = (x, y, a, z = 0) => ({ x, y, z, a });

/** Points on a smooth curve from one pose to another, spaced evenly. Both ends are left out. */
export function between(p, q, pitch = K.pitch, tension = 0.42) {
  const dist = Math.hypot(q.x - p.x, q.y - p.y);
  const k = dist * tension;
  const c1 = { x: p.x + Math.cos(p.a) * k, y: p.y + Math.sin(p.a) * k };
  const c2 = { x: q.x - Math.cos(q.a) * k, y: q.y - Math.sin(q.a) * k };
  const N = 160, xs = [], ys = [], len = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    xs.push(u * u * u * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * q.x);
    ys.push(u * u * u * p.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * q.y);
    if (i) len.push(len[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
  }
  const total = len[N], parts = Math.max(1, Math.round(total / pitch)), out = [];
  for (let s = 1, i = 0; s < parts; s++) {
    const want = (total * s) / parts;
    while (len[i + 1] < want) i++;
    const f = (want - len[i]) / (len[i + 1] - len[i]);
    out.push(stone(xs[i] + f * (xs[i + 1] - xs[i]), ys[i] + f * (ys[i + 1] - ys[i]), Math.atan2(ys[i + 1] - ys[i], xs[i + 1] - xs[i]), p.z));
  }
  return out;
}

/** The two dominoes that split one wave into two: [left, right] as seen from above, +x is right. */
export const fork = (x, y) => [
  stone(x - K.fork, y + K.pitch, DOWN + K.forkTurn),
  stone(x + K.fork, y + K.pitch, DOWN - K.forkTurn),
];
/** The last dominoes of two lines that end in the same one at (x, y). */
export const merge = (x, y) => [
  stone(x - K.fork, y - K.pitch, DOWN - K.forkTurn),
  stone(x + K.fork, y - K.pitch, DOWN + K.forkTurn),
];

/** Where the rail dominoes stand around a main line at x. A gate and a crossing differ only here. */
export const GATE = [-1.2, 1.2];
export const CROSS = [-2.1, 2.1];

/**
 * The side line that leaves the main line at x and falls into the trench whose middle is at y, where
 * it tips the rail domino at x + TIP. Measured with tools/experiments/cell.mjs: a flatter angle hits
 * the next column, a steeper one twists the rail domino until it jams between the walls.
 */
export const TIP = 5.4;
export const ROW = 7.7; // from one trench to the next where side lines are needed
export const GAP = ROW - AFTER + BEFORE; // the widened gap on the main line that makes room for one
export const sideLine = (x, y) => {
  const a = 0.873, clear = K.half + 0.2 + (D.w / 2) * Math.cos(a) + (D.t / 2) * Math.sin(a);
  return [stone(x + 1.7, y + BEFORE - GAP + 1.2, DOWN / 2), stone(x + 3, y - clear, a)];
};
