import { createWorld } from '../../src/physics.js';
import { K } from '../../src/kit.js';
/** Play a set of dominoes. `flicks` is [index, time]. Placement errors: `jitter` cm, and as much in radians / 2. */
export function play(dominoes, plates, flicks, { rnd = null, jitter = 0.05, seconds = 6, world = {} } = {}) {
  const j = () => (rnd ? (rnd() - 0.5) * 2 * jitter : 0);
  const d = dominoes.map((s) => ({ x: s.x + j(), y: s.y + j(), z: s.z, a: s.a + j() / 2 }));
  const w = createWorld(d, plates, world), todo = flicks.slice().sort((a, b) => a[1] - b[1]);
  while (w.time < seconds) {
    while (todo.length && todo[0][1] <= w.time) w.flick(todo.shift()[0]);
    if (!w.awake.length && !todo.length) break;
    w.step();
  }
  return { w, fell: (i) => w.upright(i) < 0.75 };
}
export const plates = (...trenches) => { // trenches: middles, in order
  const out = []; let y = -200;
  for (const t of trenches) { out.push({ y0: y, y1: t - K.half, x0: -200, x1: 200 }); y = t + K.half; }
  out.push({ y0: y, y1: 200, x0: -200, x1: 200 });
  return out;
};
