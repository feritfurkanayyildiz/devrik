// Turns a decision diagram into dominoes: where every one of them stands, and why.
import { D, TRENCH } from './physics.js';
import { K, DOWN, BEFORE, AFTER, GATE, CROSS, TIP, ROW, GAP, stone, between, sideLine } from './kit.js';

export const COLUMN = TIP - CROSS[0]; // closest two main lines may come at the trenches
const STRAIGHTEN = 3; // dominoes after the last merge, where a wave that came in from one side evens out
const OPEN = K.fork, TURN = K.forkTurn;
const SLOPE = 1.35; // height a line needs for every centimetre it moves sideways

/** Seconds a wave needs to cross a gap. Measured in tools/bench.mjs. */
const pass = (g) => g / (90 - 3.2 * Math.min(g, 4.5));

/** Gates and crossings put the dominoes of a rail at uneven distances. That costs the wave this much time. */
const UNEVEN = 1.09;

// Segments in the order their rails leave the memory. Any other order would make lines cross.
const SEGMENTS = 'bafgedc';
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

export function layout(diagram) {
  const stones = [];
  const add = (s, role, extra) => { stones.push(Object.assign(s, { role }, extra)); return stones.length - 1; };
  /** Adds a run of dominoes; returns the arrival time at its end. */
  const run = (list, from, t, role, extra, slower = 1) => {
    let p = from;
    for (const s of list) { t += pass(Math.hypot(s.x - p.x, s.y - p.y)) * slower; s.t = t; add(s, role, extra); p = s; }
    return t;
  };

  const { levels, leaves } = diagram;
  const L = levels.length;

  // ---- 1. Lines between levels, and where they go sideways.
  const lines = levels.map((lv, k) => {
    const out = [];
    lv.nodes.forEach((kids, n) => {
      const two = kids.length === 2 && kids[0].to !== kids[1].to;
      if (two) kids.forEach((c, i) => out.push({ level: k, node: n, to: c.to, side: i ? 1 : -1, gate: c.value }));
      else out.push({ level: k, node: n, to: kids[0].to, side: 0, gate: null });
    });
    return out;
  });
  const counts = [...levels.map((l) => l.nodes.length), leaves.length];
  const x = counts.map((c) => Array.from({ length: c }, (_, i) => (i - (c - 1) / 2) * COLUMN));
  const lx = lines.map((ls) => ls.map((_, i) => (i - (ls.length - 1) / 2) * COLUMN));
  for (let sweep = 0; sweep < 60; sweep++) {
    for (let k = L - 1; k >= 0; k--) {
      const into = group(lines[k], 'to'), of = group(lines[k], 'node');
      const want = lines[k].map((l, i) => {
        const g = into.get(l.to), below = x[k + 1][l.to] + (g.indexOf(i) - (g.length - 1) / 2) * COLUMN;
        return 0.7 * below + 0.3 * (x[k][l.node] + l.side * COLUMN / 2);
      });
      lx[k] = spread(want, COLUMN);
      const nodeWant = x[k].map((_, n) => mean(of.get(n).map((i) => lx[k][i])));
      if (k > 0) {
        const up = group(lines[k - 1], 'to');
        x[k] = spread(nodeWant.map((v, n) => 0.75 * v + 0.25 * mean(up.get(n).map((i) => lx[k - 1][i]))), COLUMN);
      } else x[k] = nodeWant;
    }
    const last = group(lines[L - 1], 'to');
    x[L] = spread(x[L].map((_, n) => mean(last.get(n).map((i) => lx[L - 1][i]))), COLUMN);
  }
  // A column only slightly wider than the closest would put two rail dominoes next to each other.
  for (let n = 1, shift = 0; n < leaves.length; n++) {
    const gap = x[L][n] + shift - x[L][n - 1];
    if (gap < COLUMN + 0.3) shift += COLUMN - gap; else if (gap < COLUMN + 1.2) shift += COLUMN + 1.2 - gap;
    x[L][n] += shift;
  }

  // ---- 2. How tall each part has to be.
  let y = 0;
  const nodeY = [], trench = [];
  const plan = levels.map((_, k) => {
    const heads = lines[k].map((l) => x[k][l.node] + l.side * OPEN);
    const lateral = Math.max(...lines[k].map((l, i) => Math.abs(lx[k][i] - heads[i])));
    const into = group(lines[k], 'to');
    const rounds = Math.max(...[...into.values()].map((g) => Math.max(0, Math.ceil(Math.log2(g.length)))));
    // Lines that meet are joined in rounds, two by two.
    let drop = 0;
    const goal = (l, i) => { const g = into.get(l.to); return g.length === 1 ? 0 : OPEN; };
    lines[k].forEach((l, i) => { drop = Math.max(drop, Math.abs(lx[k][i] - x[k + 1][l.to]) - goal(l, i)); });
    nodeY[k] = y;
    const y1 = y + K.pitch + Math.max(K.pitch * 2, lateral * SLOPE + K.pitch) - BEFORE;
    trench.push({ y: y1, level: k, value: 1 }, { y: y1 + ROW, level: k, value: 0 });
    const spaceBelow = K.pitch + Math.max(K.pitch * 2, drop * SLOPE + K.pitch) * Math.max(1, rounds);
    y = y1 + ROW + AFTER + spaceBelow;
    return { rounds };
  });
  nodeY[L] = y;
  const digits = diagram.digits, romRows = [];
  // Rails of the leftmost digit leave in the middle, every further digit wraps around it.
  let order = [...SEGMENTS].map((s) => ({ digit: 0, segment: s }));
  for (let d = 1; d < digits; d++) {
    order = [...[...'bafg'].map((s) => ({ digit: d, segment: s })), ...order, ...[...'edc'].map((s) => ({ digit: d, segment: s }))];
  }
  order.forEach((o, i) => { const ty = y + STRAIGHTEN * K.pitch + GAP - BEFORE + i * ROW; romRows.push({ y: ty, ...o }); trench.push({ y: ty, rom: i }); });

  const left = Math.min(...lx.flat(), ...x[L]), right = Math.max(...lx.flat(), ...x[L]);
  const spineX = left - COLUMN - 4;
  const edge = right + 11; // where the planks end and the rails run out onto the table

  // ---- 3. Rails and the spine that starts them.
  const spineTop = -9;
  const inputs = [];
  const railTime = new Map();
  let spineAt = stone(spineX, spineTop, DOWN), spineT = 0;
  spineAt.t = 0;
  add(spineAt, 'spine');
  for (const tr of trench.filter((r) => r.rom === undefined)) {
    // Below a pair of trenches the last domino of the one above already stands where this one starts.
    const m = stone(spineX, tr.y + BEFORE - GAP, DOWN), there = Math.hypot(spineAt.x - m.x, spineAt.y - m.y) < 0.01;
    if (!there) spineT = run([...evenly(spineAt, m, K.pitch), m], spineAt, spineT, 'spine');
    const side = sideLine(spineX, tr.y);
    const v = levels[tr.level].variable;
    const [first, ...rest] = side;
    first.t = spineT + 0.03;
    const at = add(first, 'input', { of: v.of, bit: v.bit, value: tr.value });
    let slot = inputs.find((q) => q.of === v.of && q.bit === v.bit);
    if (!slot) inputs.push(slot = { of: v.of, bit: v.bit, level: tr.level, at: [] });
    slot.at[tr.value] = at;
    let t = run(rest, first, first.t, 'spine');
    // the rail itself
    const head = stone(spineX + TIP, tr.y, 0, -TRENCH);
    head.t = t += 0.05;
    const xs = [head.x];
    lines[tr.level].forEach((l, i) => {
      const c = l.gate === tr.value ? GATE : CROSS;
      fill(xs, lx[tr.level][i] + c[0]);
      xs.push(lx[tr.level][i] + c[1]);
    });
    const tail = xs[xs.length - 1] + K.rail; xs.push(tail);
    const rail = xs.map((v) => stone(v, tr.y, 0, -TRENCH));
    rail[0].t = t;
    add(rail[0], 'rail', { of: v.of, bit: v.bit, value: tr.value });
    run(rail.slice(1), rail[0], t, 'rail', { of: v.of, bit: v.bit, value: tr.value }, UNEVEN);
    railTime.set(`${tr.level}:${tr.value}`, rail);
    const b = stone(spineX, tr.y + BEFORE, DOWN), a = stone(spineX, tr.y + AFTER, DOWN);
    spineT = run([b, a], m, spineT, 'spine');
    spineAt = a;
  }

  // ---- 4. The roads. `slack` is how much later than its rail a main wave reaches each trench.
  let slack = Infinity;
  const arrive = counts.map((c) => Array(c).fill(Infinity));
  const root = stone(x[0][0], nodeY[0], DOWN);
  root.t = 0;
  const nodeStone = counts.map(() => []);
  nodeStone[0][0] = root;
  add(root, 'main', { level: 0 });
  for (let k = 0; k < L; k++) {
    const tr = trench.filter((r) => r.level === k);
    const ends = [];
    lines[k].forEach((l, i) => {
      const from = nodeStone[k][l.node], X = lx[k][i], info = { level: k };
      let p = from, t = from.t;
      if (l.side) {
        const f = stone(from.x + l.side * OPEN, from.y + K.pitch, DOWN - l.side * TURN);
        t = run([f], p, t, 'main', info); p = f;
      }
      const b1 = stone(X, tr[0].y + BEFORE, DOWN), a1 = stone(X, tr[0].y + AFTER, DOWN);
      const b2 = stone(X, tr[1].y + BEFORE, DOWN), a2 = stone(X, tr[1].y + AFTER, DOWN);
      t = run([...between(p, b1), b1], p, t, 'main', info);
      slack = Math.min(slack, t - reach(railTime.get(`${k}:1`), X));
      t = run([a1, b2], b1, t, 'main', info);
      slack = Math.min(slack, t - reach(railTime.get(`${k}:0`), X));
      run([a2], b2, t, 'main', info);
      ends.push({ s: a2, to: l.to });
    });
    // join and arrive at the next node
    const yNext = nodeY[k + 1];
    for (let n = 0; n < counts[k + 1]; n++) {
      let open = ends.filter((e) => e.to === n).map((e) => e.s);
      const info = { level: k };
      const y0 = open[0].y;
      const rounds = plan[k].rounds, h = (yNext - y0) / Math.max(1, rounds);
      for (let r = 1; r <= Math.max(1, rounds); r++) {
        const yy = y0 + h * r, nextOpen = [], final = r === Math.max(1, rounds);
        // Keep the count such that the last round always joins at most two.
        for (let i = 0; i < open.length;) {
          const pairUp = i + 1 < open.length && open.length > 2 ** (Math.max(1, rounds) - r);
          const group2 = pairUp ? [open[i], open[i + 1]] : [open[i]];
          i += group2.length;
          const xx = final ? x[k + 1][n] : mean(group2.map((s) => s.x));
          const node = stone(xx, yy, DOWN);
          let tMin = Infinity;
          group2.forEach((s, q) => {
            if (group2.length === 2) {
              const m = stone(xx + (q ? OPEN : -OPEN), yy - K.pitch, DOWN + (q ? TURN : -TURN));
              tMin = Math.min(tMin, run([...between(s, m), m], s, s.t, 'main', info) + pass(K.pitch));
            } else tMin = Math.min(tMin, run(between(s, node), s, s.t, 'main', info) + pass(K.pitch));
          });
          node.t = tMin;
          add(node, 'main', { level: final ? k + 1 : k });
          nextOpen.push(node);
        }
        open = nextOpen;
      }
      nodeStone[k + 1][n] = open[0];
    }
  }

  // ---- 5. The memory: one column for every answer, one trench for every segment.
  const romRails = romRows.map((r) => ({ ...r, xs: null, t: Infinity }));
  const lit = leaves.map((v) => {
    const text = String(v).padStart(digits, ' ');
    return new Set([...text].flatMap((ch, d) => (ch === ' ' ? [] : [...DIGITS[+ch]].map((s) => d + s))));
  });
  leaves.forEach((v, n) => {
    const X = x[L][n];
    let p = nodeStone[L][n], t = p.t;
    const even = Array.from({ length: STRAIGHTEN }, (_, k) => stone(X, p.y + (k + 1) * K.pitch, DOWN));
    t = run(even, p, t, 'memory', { value: v }); p = even[STRAIGHTEN - 1];
    romRails.forEach((r, i) => {
      const on = lit[n].has(r.digit + r.segment);
      if (on) {
        const side = sideLine(X, r.y);
        run(side, p, t, 'memory', { value: v });
      }
      if (on && !r.xs) r.xs = [X + TIP];
      else if (r.xs) {
        fill(r.xs, X + CROSS[0]);
        r.xs.push(X + CROSS[1]);
        if (on) r.xs.push(X + TIP);
      }
      const b = stone(X, r.y + BEFORE, DOWN), a = stone(X, r.y + AFTER, DOWN);
      t = run([b, a], p, t, 'memory', { value: v }); p = a;
    });
  });
  const used = romRails.filter((r) => r.xs);
  for (const r of used) {
    fill(r.xs, edge - 1);
    r.stones = r.xs.map((v) => stone(v, r.y, 0, -TRENCH));
    r.stones[0].t = 0;
    add(r.stones[0], 'signal', { digit: r.digit, segment: r.segment });
    run(r.stones.slice(1), r.stones[0], 0, 'signal', { digit: r.digit, segment: r.segment });
  }

  // ---- 6. The start. One push feeds the spine and, after a detour, the root.
  const MARGIN = 0.4;
  const origin = stone(spineX - 9, spineTop - 11, 0);
  const lead = [stone(origin.x - 4.4, origin.y, 0), stone(origin.x - 2.2, origin.y, 0), origin];
  const start = add(lead[0], 'start'); add(lead[1], 'start'); add(lead[2], 'start');
  const toSpine = stone(origin.x + K.pitch, origin.y + OPEN, TURN), toRoot = stone(origin.x + K.pitch, origin.y - OPEN, -TURN);
  add(toSpine, 'spine');
  const spineHead = stones.find((s) => s.role === 'spine' && s.x === spineX && s.y === spineTop);
  const spineDelay = run(between(toSpine, spineHead, K.pitch, 0.5), toSpine, 0, 'spine') + pass(K.pitch);
  // slack was computed as if spine and root started together
  const feedY = origin.y - 5;
  const shortest = (root.x - toRoot.x) + (root.y - feedY); // roughly, for the bends come later
  const need = Math.max(0, MARGIN - slack + spineDelay) * 83;
  const feed = meander(toRoot, root, feedY, Math.max(0, need - shortest));
  add(toRoot, 'delay');
  const feedDelay = run(feed, toRoot, 0, 'delay') + pass(K.pitch);
  const margin = slack + feedDelay - spineDelay;

  // ---- 7. The display.
  const display = drawDigits(add, run, romRails, edge, digits);

  // ---- 8. Planks: everything between two trenches.
  const x0 = Math.min(spineX - 6, origin.x - 9), x1 = edge;
  const topY = bounds(stones).y0 - 6;
  const planks = [];
  let from = topY;
  for (const tr of trench) { planks.push({ x0, x1, y0: from, y1: tr.y - K.half }); from = tr.y + K.half; }
  planks.push({ x0, x1, y0: from, y1: from + 7 });

  const all = bounds(stones);
  return {
    stones, planks, trench, inputs, start, display, margin, digits,
    levels: levels.map((l, k) => ({ ...l.variable, y: nodeY[k], y1: trench[2 * k].y, y0: trench[2 * k + 1].y })),
    rom: { y0: romRows[0].y, y1: romRows[romRows.length - 1].y, x0: x[L][0], x1: x[L][leaves.length - 1], columns: x[L].map((v, i) => ({ x: v, value: leaves[i] })), rows: romRows },
    roads: { x0: left, x1: right, y0: nodeY[0], y1: nodeY[L] },
    spineX, edge,
    outline: [{ x0: x0 - 3, x1: x1 + 3, y0: topY - 3, y1: from + 10 }, bounds(stones.filter((s) => s.x > edge))],
    bounds: { x0: Math.min(all.x0, x0) - 4, x1: Math.max(all.x1, x1) + 6, y0: Math.min(all.y0, topY) - 4, y1: Math.max(all.y1, from + 7) + 4 },
  };
}

/** The dominoes that really stand on the board for one pair of inputs. */
export function present(machine, a, b) {
  const absent = new Set();
  for (const q of machine.inputs) absent.add(q.at[1 - (((q.of === 'a' ? a : b) >> q.bit) & 1)]);
  return absent;
}

/** Reads the display the way an eye does: which segments have fallen. */
export function read(machine, fell) {
  let text = '';
  for (let d = 0; d < machine.digits; d++) {
    const on = [...'abcdefg'].filter((s) => {
      const seg = machine.display.segments.find((q) => q.digit === d && q.segment === s);
      if (!seg) return false;
      const down = seg.stones.filter(fell).length;
      if (down && down < seg.stones.length) return '?';
      return down > 0;
    }).join('');
    const partial = machine.display.segments.some((q) => q.digit === d && (() => { const c = q.stones.filter(fell).length; return c && c < q.stones.length; })());
    if (partial) { text += '?'; continue; }
    if (!on) { text += ' '; continue; }
    const v = DIGITS.findIndex((s) => [...s].sort().join('') === on);
    text += v < 0 ? '?' : v;
  }
  return text;
}

// ---------------------------------------------------------------- helpers

const mean = (v) => v.reduce((s, q) => s + q, 0) / v.length;
function group(list, key) {
  const m = new Map();
  list.forEach((l, i) => { if (!m.has(l[key])) m.set(l[key], []); m.get(l[key]).push(i); });
  return m;
}

/** Positions closest to the wanted ones that keep their order and a minimum distance. */
function spread(want, gap) {
  const blocks = [];
  want.forEach((w, i) => {
    blocks.push({ sum: w - i * gap, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
      if (a.sum / a.n <= b.sum / b.n) break;
      a.sum += b.sum; a.n += b.n; blocks.pop();
    }
  });
  const out = [];
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.sum / b.n + out.length * gap);
  return out;
}

/** Extends a row of rail positions up to and including x, evenly spaced. */
function fill(xs, x) {
  const last = xs[xs.length - 1], gap = x - last;
  if (gap < 0.9) { if (gap > 0.05) xs[xs.length - 1] = x; return; }
  const parts = Math.max(1, Math.round(gap / (gap > 3.6 ? K.rail : 3.6)));
  for (let k = 1; k <= parts; k++) xs.push(last + (gap * k) / parts);
}

function evenly(p, q, pitch) {
  const d = Math.hypot(q.x - p.x, q.y - p.y), parts = Math.max(1, Math.round(d / pitch)), out = [];
  for (let k = 1; k < parts; k++) out.push(stone(p.x + ((q.x - p.x) * k) / parts, p.y + ((q.y - p.y) * k) / parts, p.a, p.z));
  return out;
}

/** When the wave on a rail has passed x. */
function reach(rail, x) {
  const s = rail.find((q) => q.x >= x) || rail[rail.length - 1];
  return s.t + 0.1;
}

/** A line through corner points with rounded bends. Ends are not included. */
export function polyline(points, radius, z = 0, pitch = K.pitch) {
  const path = [];
  const put = (x, y) => { const l = path[path.length - 1]; if (!l || Math.hypot(x - l.x, y - l.y) > 1e-6) path.push({ x, y }); };
  put(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1], q = points[i], r = points[i + 1];
    const l1 = Math.hypot(q.x - p.x, q.y - p.y), l2 = Math.hypot(r.x - q.x, r.y - q.y);
    const u = { x: (q.x - p.x) / l1, y: (q.y - p.y) / l1 }, v = { x: (r.x - q.x) / l2, y: (r.y - q.y) / l2 };
    const turn = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    if (turn < 0.02) { put(q.x, q.y); continue; }
    const cut = Math.min(radius * Math.tan(turn / 2), l1 / 2, l2 / 2), rad = cut / Math.tan(turn / 2);
    const s = Math.sign(u.x * v.y - u.y * v.x);
    const cx = q.x - u.x * cut - s * u.y * rad, cy = q.y - u.y * cut + s * u.x * rad;
    const b0 = Math.atan2(q.y - u.y * cut - cy, q.x - u.x * cut - cx);
    for (let k = 0; k <= 16; k++) put(cx + Math.cos(b0 + (s * turn * k) / 16) * rad, cy + Math.sin(b0 + (s * turn * k) / 16) * rad);
  }
  put(points[points.length - 1].x, points[points.length - 1].y);
  const len = [0];
  for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const total = len[len.length - 1], parts = Math.max(1, Math.round(total / pitch)), out = [];
  const at = (want) => {
    let i = 0;
    while (i < len.length - 2 && len[i + 1] < want) i++;
    const f = (want - len[i]) / (len[i + 1] - len[i]);
    return { x: path[i].x + f * (path[i + 1].x - path[i].x), y: path[i].y + f * (path[i + 1].y - path[i].y) };
  };
  for (let k = 1; k < parts; k++) {
    const w = (total * k) / parts, p = at(w), q = at(Math.max(0, w - 0.4)), r = at(Math.min(total, w + 0.4));
    out.push(stone(p.x, p.y, Math.atan2(r.y - q.y, r.x - q.x), z));
  }
  return out;
}

/** The way from the start to the root, made longer by going up and down on the way. */
function meander(from, root, y, extra) {
  const x0 = from.x + 12, x1 = root.x - 10, w = 9.5;
  const pts = [{ x: from.x, y: from.y }, { x: from.x + 5, y }];
  if (extra > 6) {
    const turns = Math.max(1, Math.min(Math.floor((x1 - x0) / (2 * w)), Math.max(1, Math.ceil(extra / 60))));
    const h = Math.max(9.5, extra / (2 * turns) + 3.8), step = Math.min(w * 1.6, Math.max(w, (x1 - x0) / (2 * turns)));
    const first = Math.max(x0, (x0 + x1) / 2 - step * turns + step / 2);
    for (let k = 0; k < turns; k++) {
      const a = first + 2 * k * step, b = a + step;
      pts.push({ x: a, y }, { x: a, y: y - h }, { x: b, y: y - h }, { x: b, y });
    }
  }
  pts.push({ x: root.x, y }, { x: root.x, y: root.y });
  return polyline(pts, 4.6);
}

/**
 * Seven strokes per digit and the wires that feed them, all on one level without a crossing.
 * The leftmost digit is fed straight from the memory; wires for the next one pass around it.
 */
function drawDigits(add, run, rails, edge, digits) {
  const W = 42, H = 44; // width of a digit, height of half a digit
  const STEP = 6; // distance between parallel wires. In a bend dominoes fall outwards, up to 4 cm
  const WIDE = 4; // dominoes side by side in a stroke
  const OUTER = 8; // wires of b and c keep this distance from a and d
  const z = -TRENCH, segments = [];
  const mid = mean(rails.filter((r) => r.digit === 0).map((r) => r.y)), top = mid - H, bottom = mid + H;
  const lead = 14 + STEP * (rails.length / 2), digitX = (d) => edge + lead + d * (W + 38);

  // A stroke has pointed ends: one wave becomes four, side by side, and four become one.
  const stroke = (r, x, y, a, length) => {
    const ux = Math.cos(a), uy = Math.sin(a), rows = Math.round(length / 2.3);
    const seg = { digit: r.digit, segment: r.segment, stones: [], x0: x, y0: y, x1: x + ux * length, y1: y + uy * length };
    let t = r.end + 0.03;
    for (let k = 0; k <= rows; k++) {
      const n = Math.min(k + 1, WIDE, rows - k + 1), s = (length * k) / rows;
      for (let q = 0; q < n; q++) {
        const o = (q - (n - 1) / 2) * 2.62;
        seg.stones.push(add(stone(x + ux * s - uy * o, y + uy * s + ux * o, a, z), 'display', { digit: r.digit, segment: r.segment, t }));
      }
      t += pass(length / rows);
    }
    segments.push(seg);
  };

  for (const r of rails) {
    if (!r.stones) continue;
    const { digit: d, segment: s } = r, X = digitX(d), R = X + W, up = 'bafg'.includes(s);
    const from = r.stones[r.stones.length - 1];
    const entry = { b: top - OUTER, a: top, f: top + 5.6, g: mid, e: bottom - 5.6, d: bottom, c: bottom + OUTER }[s];
    const i = rails.indexOf(r), turn = edge + 4 + STEP * Math.min(i, rails.length - 1 - i); // outer wires turn first
    let pts, y = entry;
    if (d === 0) pts = Math.abs(entry - from.y) < 0.5 ? [] : [{ x: turn, y: from.y }, { x: turn, y: entry }];
    else {
      const lane = { g: 0, f: 1, a: 2, b: 3, e: 0, d: 1, c: 2 }[s];
      const over = up ? top - OUTER - STEP * (1 + lane + 4 * (d - 1)) : bottom + OUTER + STEP * (1 + lane + 3 * (d - 1));
      pts = [{ x: turn, y: from.y }, { x: turn, y: over }];
      if (s === 'b' || s === 'c') y = over;
      else { const v = X - 11 - (up ? 2 - lane : 1 - lane) * STEP; pts.push({ x: v, y: over }, { x: v, y: entry }); }
    }
    let at; // where the stroke starts, its heading, and its length
    if (s === 'a' || s === 'g' || s === 'd') at = [X + 4, y, 0, W - 14]; // the last domino slides a little; leave it room
    else {
      const x = s === 'f' || s === 'e' ? X : R, dir = up ? 1 : -1;
      const start = s === 'f' || s === 'e' ? entry + dir * 6 : (up ? top : bottom) + dir * 4.5;
      const stop = mid - dir * (x === X ? 9.5 : 7.5);
      pts.push({ x, y });
      at = [x, start, dir * DOWN, Math.abs(stop - start)];
    }
    const head = stone(at[0], at[1], at[2]);
    const wire = polyline([from, ...pts, head], 5, z);
    r.end = run(wire, from, from.t, 'signal', { digit: d, segment: s });
    stroke(r, ...at);
  }
  return { segments, mid, H, W, digits: Array.from({ length: digits }, (_, d) => ({ x0: digitX(d), x1: digitX(d) + W })) };
}

function bounds(stones) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const s of stones) { b.x0 = Math.min(b.x0, s.x); b.x1 = Math.max(b.x1, s.x); b.y0 = Math.min(b.y0, s.y); b.y1 = Math.max(b.y1, s.y); }
  return b;
}
