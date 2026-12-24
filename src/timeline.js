// Everything that moved, frame by frame, as it arrives from the worker. Time can run either way.
import { D } from './physics.js';

export const FPS = 60;
const FOCUS = { main: 3, memory: 3, signal: 1.6, display: 2.4, delay: 0.7, rail: 0.05, spine: 0.05, input: 0.05, start: 1 };

export function createTimeline(machine) {
  const frames = []; // sparse: frame number -> { index, pose, hits }
  const when = new Map(), where = new Map(); // domino -> frame numbers, and [pose array, offset] for each
  const focus = []; // where a viewer would look, per frame
  const start = (s) => [s.x, s.y, s.z + D.h / 2, 0, 0, Math.sin(s.a / 2), Math.cos(s.a / 2)];
  const out = new Float32Array(7);
  let last = 0, done = null, fallenSoFar = 0;
  const falls = []; // running count of dominoes that have started to move, per frame

  function add(list) {
    for (const f of list) {
      frames[f.frame] = f;
      let w = 0, x = 0, y = 0;
      f.index.forEach((i, k) => {
        let t = when.get(i);
        if (!t) {
          when.set(i, t = []); where.set(i, []);
          const s = machine.stones[i], q = FOCUS[s.role] ?? 1;
          w += q; x += q * s.x; y += q * s.y; fallenSoFar++;
        }
        t.push(f.frame); where.get(i).push([f.pose, k * 7]);
      });
      if (w) focus[f.frame] = { w, x: x / w, y: y / w };
      last = Math.max(last, f.frame);
      falls[f.frame] = fallenSoFar;
    }
  }

  function poseAt(i, t) {
    const list = when.get(i), F = t * FPS;
    if (!list || F < list[0] - 1) { out.set(start(machine.stones[i])); return out; }
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] <= F) lo = m + 1; else hi = m; }
    const refs = where.get(i), k = lo - 1;
    const b = refs[Math.min(lo, refs.length - 1)];
    const from = k < 0 ? [start(machine.stones[i]), 0] : refs[k], f0 = k < 0 ? list[0] - 1 : list[k];
    const f = lo < list.length && list[lo] - f0 === 1 ? F - f0 : 0;
    for (let q = 0; q < 7; q++) out[q] = from[0][from[1] + q] * (1 - f) + b[0][b[1] + q] * f;
    return out;
  }

  return {
    add, poseAt,
    /** Calls back for every domino whose pose may differ between two moments. */
    changed(t0, t1, visit) {
      const a = Math.max(0, Math.floor(Math.min(t0, t1) * FPS) - 1), b = Math.min(last, Math.ceil(Math.max(t0, t1) * FPS) + 1), seen = new Set();
      for (let f = a; f <= b; f++) if (frames[f]) for (const i of frames[f].index) if (!seen.has(i)) { seen.add(i); visit(i); }
    },
    hits(t0, t1, visit) {
      for (let f = Math.max(0, Math.floor(t0 * FPS)); f <= Math.min(last, Math.ceil(t1 * FPS) + 1); f++) {
        const h = frames[f]?.hits; if (!h) continue;
        for (let k = 0; k < h.length; k += 5) if (h[k] >= t0 && h[k] < t1) visit(h[k], h[k + 1], h[k + 2], h[k + 3], h[k + 4]);
      }
    },
    /** The moment a domino first moved, if it did. */
    firstAt: (i) => (when.has(i) ? when.get(i)[0] / FPS : undefined),
    focusAt(t, span = 0.5) {
      let w = 0, x = 0, y = 0;
      for (let f = Math.max(0, Math.round((t - span) * FPS)); f <= Math.min(last, (t + span) * FPS); f++) { const q = focus[f]; if (q) { w += q.w; x += q.w * q.x; y += q.w * q.y; } }
      return w ? { x: x / w, y: y / w } : null;
    },
    movedBy: (t) => { for (let f = Math.min(last, Math.round(t * FPS)); f > 0; f--) if (falls[f] !== undefined) return falls[f]; return 0; },
    finish(d) { done = d; },
    get length() { return last / FPS; },
    get done() { return done; },
  };
}
