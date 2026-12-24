// Runs in a worker: lays out machines and plays them ahead of the picture.
import { parse, build } from './logic.js';
import { layout } from './machine.js';
import { createWorld } from './physics.js';

const FPS = 60;
let machine = null, job = 0;

const send = (m, transfer) => self.postMessage(m, transfer);
const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

self.onmessage = async ({ data }) => {
  if (data.type === 'build') {
    try { // if this fails, the machine before it keeps running
      const next = layout(build(parse(data.formula), data.maxA, data.maxB));
      if (next.stones.length > data.most) throw Object.assign(new Error('too many dominoes'), { code: 'huge', at: next.stones.length });
      machine = next; job++;
      send({ type: 'machine', id: data.id, machine });
    } catch (e) { send({ type: 'error', id: data.id, code: e.code || 'internal', at: e.at, message: String(e.message || e) }); }
  } else if (data.type === 'play') play(data);
};

/**
 * Plays from the first domino. `events` are pushes: { t, i }. The engine is deterministic, so a push
 * in the middle of a run only means playing it again: everything before that moment stays the same.
 */
async function play({ id, absent, events }) {
  const mine = ++job, gone = new Set(absent);
  const live = machine.stones.map((_, i) => i).filter((i) => !gone.has(i));
  const world = createWorld(live.map((i) => machine.stones[i]), machine.planks);
  const at = new Map(live.map((s, i) => [s, i]));
  const todo = events.filter((e) => at.has(e.i)).sort((a, b) => a.t - b.t);
  const every = Math.round(480 / FPS), limit = 120;
  const rested = [];
  world.onSleep = (i) => rested.push(i);
  let frames = [], began = performance.now();

  for (let frame = 0; frame / FPS < limit; frame++) {
    if (!world.awake.length && !todo.length) break;
    if (!world.awake.length && todo[0].t > world.time + 0.5) { // nothing moves until the next push
      while (world.time < todo[0].t - 0.02) world.step();
      frame = Math.round(world.time * FPS);
    }
    rested.length = 0;
    for (let k = 0; k < every; k++) {
      while (todo.length && todo[0].t <= world.time) world.flick(at.get(todo.shift().i));
      world.step();
    }
    const moving = [...new Set([...world.awake, ...rested])];
    const index = new Int32Array(moving.length), pose = new Float32Array(moving.length * 7);
    moving.forEach((i, k) => {
      index[k] = live[i];
      pose.set([world.pos[i * 3], world.pos[i * 3 + 1], world.pos[i * 3 + 2], world.quat[i * 4], world.quat[i * 4 + 1], world.quat[i * 4 + 2], world.quat[i * 4 + 3]], k * 7);
    });
    const hits = Float32Array.from(world.hits.flatMap((q) => [q.t, q.x, q.y, q.v, live[q.i]]));
    world.hits.length = 0;
    frames.push({ frame: frame + 1, index, pose, hits });
    if (performance.now() - began > 24) {
      send({ type: 'frames', id, frames }, frames.flatMap((f) => [f.index.buffer, f.pose.buffer, f.hits.buffer]));
      frames = [];
      await pause();
      if (mine !== job) return;
      began = performance.now();
    }
  }
  const fallen = live.filter((s, i) => world.upright(i) < 0.75);
  send({ type: 'frames', id, frames });
  send({ type: 'done', id, time: world.time, fallen });
}
