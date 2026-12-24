import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parse, build } from '../src/logic.js';
import { layout, present } from '../src/machine.js';
import { createWorld, D } from '../src/physics.js';
import { playMachine } from '../tools/verify.mjs';

const make = (text, A, B) => layout(build(parse(text), A, B));

/** Do two standing dominoes stand in each other's way? Separating axes, seen from above. */
function clash(p, q) {
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const a of [p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2]) {
    const reach = (s) => (Math.abs(Math.cos(s.a - a)) * D.t + Math.abs(Math.sin(s.a - a)) * D.w) / 2;
    if (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) >= reach(p) + reach(q)) return false;
  }
  return true;
}

test('no domino stands inside another one', () => {
  for (const [text, A, B] of [['a+b', 3, 3], ['a+b', 9, 9], ['a*b', 9, 9], ['a>b', 9, 9], ['gcd(a,b)', 9, 9]]) {
    const m = make(text, A, B), cells = new Map(), bad = [];
    for (const s of m.stones) {
      const cx = Math.floor(s.x / 3), cy = Math.floor(s.y / 3), key = `${cx},${cy}`;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const o of cells.get(`${cx + u},${cy + v}`) || []) if (clash(o, s)) bad.push([o, s]);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(s);
    }
    assert.equal(bad.length, 0, `${text}: ${bad.length}, first ${JSON.stringify(bad[0])}`);
  }
});

test('every input has a head start over the wave it must let through', () => {
  for (const [text, A, B] of [['a+b', 9, 9], ['a*b', 9, 9], ['max(a,b)', 9, 9], ['a+b', 31, 31]]) assert.ok(make(text, A, B).margin > 0.3, text);
});

test('changing the numbers moves nothing but the input pieces', () => {
  const m = make('a+b', 9, 9);
  for (const [a, b] of [[3, 8], [9, 0]]) {
    const gone = present(m, a, b);
    assert.equal(gone.size, 8);
    for (const i of gone) assert.equal(m.stones[i].role, 'input');
  }
});

test('a run is the same every time', () => {
  const m = make('a+b', 1, 1), r = playMachine(m, 1, 1), s = playMachine(m, 1, 1);
  assert.equal(r.time, s.time);
  assert.deepEqual(r.world.pos, s.world.pos);
});

test('a small adder adds, in the simulation, for every input, even when it is set up carelessly', async () => {
  const verify = fileURLToPath(new URL('../tools/verify.mjs', import.meta.url)); // plays on all cores
  for (const error of ['0', '0.1']) {
    const { stdout } = await promisify(execFile)(process.execPath, [verify, 'a+b', '3', '3', error]);
    assert.match(stdout, /16\/16 right/);
  }
});

test('nothing falls until somebody pushes', () => {
  const m = make('a+b', 1, 1), w = createWorld(m.stones, m.planks);
  for (let k = 0; k < 200; k++) w.step();
  assert.equal(w.awake.length, 0);
  assert.ok(m.stones.every((_, i) => w.upright(i) > 0.999));
});
