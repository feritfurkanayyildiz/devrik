import { createScene, PALETTE } from './scene.js';
import { createTimeline } from './timeline.js';
import { createSound } from './sound.js';
import { present, read } from './machine.js';
import { parse } from './logic.js';
import { drawing, shopping } from './plan.js';
import { D } from './physics.js';
import { TEXT } from './text.js';
import { startWorker } from './start.js';

const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
const canvas = $('#view'), calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOST = 45000;
const store = { get: (k) => { try { return localStorage.getItem('devrik.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('devrik.' + k, v); } catch { /* private mode */ } } };

let lang = store.get('lang') || ((navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en');
let T = TEXT[lang];
const num = (v, d = 0) => v.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });

const scene = createScene(canvas), sound = createSound(), worker = startWorker();
if (!scene) { document.body.innerHTML = `<p style="padding:40px;font-size:20px">${T.noGl}</p>`; throw new Error('no WebGL 2'); }

// ---------------------------------------------------------------- state
const START = { formula: 'a+b', maxA: 9, maxB: 9, a: 7, b: 5 };
const now = { ...START };
let machine = null, f = null, timeline = null;
let mode = 'laying', t = 0, rate = 1, lead = 0, laidAt = 0;
let events = [], removed = new Set(), tool = 'touch', jobs = 0, build = 0;
let hops = [], wavesAt = Infinity, sang = false;

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1)), int = (k, lo, hi, d) => { const v = parseInt(h.get(k), 10); return v >= lo && v <= hi ? v : d; };
  let formula = START.formula;
  if (h.get('f')) { try { parse(h.get('f')); formula = h.get('f').slice(0, 60); } catch { /* keep the default */ } }
  const maxA = int('maxa', 1, 63, 9), maxB = int('maxb', 1, 63, 9);
  return { formula, maxA, maxB, a: int('a', 0, maxA, Math.min(7, maxA)), b: int('b', 0, maxB, Math.min(5, maxB)) };
}
function writeHash() {
  history.replaceState(null, '', `#f=${encodeURIComponent(now.formula)}&maxa=${now.maxA}&maxb=${now.maxB}&a=${now.a}&b=${now.b}`);
}
const answer = () => { const v = f(now.a, now.b); return Number.isInteger(v) && v >= 0 ? v : null; };
const pretty = (s) => s.replace(/\s+/g, '').replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/([a-z0-9)])-/g, '$1 − ').replace(/\+/g, ' + ').replace(/([<>=]=?|!=)/g, ' $1 ').replace(/,/g, ', ').replace(/\^2/g, '²').replace(/\^3/g, '³');
const written = () => pretty(now.formula).replace(/\b([ab])\b/g, (_, v) => now[v]).replace(/([ab])(?=[²³])/g, (_, v) => now[v]);

// ---------------------------------------------------------------- the worker
worker.onmessage = ({ data }) => {
  if (data.type === 'machine' && data.id === build) arrive(data.machine);
  else if (data.type === 'error' && data.id === build) {
    const say = T.errors[data.code] || T.errors.internal;
    pending = null; $('#problem').textContent = say(data.code === 'huge' ? num(data.at) : data.at); $('#make').disabled = false;
    if (machine) writeHash(); else wish(START);
  } else if (data.type === 'frames' && data.id === jobs) {
    timeline.add(data.frames);
    if (wavesAt === Infinity) for (const q of data.frames) if (q.index.some((i) => machine.stones[i].role === 'signal')) { wavesAt = q.frame / 60; break; }
  } else if (data.type === 'done' && data.id === jobs) timeline.finish(data);
};

let pending = null;
/** Asks for another machine. The one on the table stays until the new one is ready. */
function wish(w) {
  pending = w; $('#problem').textContent = ''; $('#make').disabled = true;
  worker.postMessage({ type: 'build', id: ++build, formula: w.formula, maxA: w.maxA, maxB: w.maxB, most: MOST });
}

function arrive(m) {
  $('#make').disabled = false;
  Object.assign(now, pending); pending = null; now.a = Math.min(now.a, now.maxA); now.b = Math.min(now.b, now.maxB);
  if ($('#formula').open) $('#formula').close();
  machine = m; f = parse(now.formula);
  if (answer() === null) search: for (let a = now.maxA; a >= 0; a--) for (let b = Math.min(5, now.maxB); b >= 0; b--) { now.a = a; now.b = b; if (answer() !== null) break search; }
  scene.setMachine(m);
  removed.clear(); events = []; timeline = createTimeline(m); hops = [];
  mode = 'laying'; laidAt = performance.now(); t = 0; free = false;
  layInOrder();
  goal = whole(); cam = { ...goal, dist: goal.dist * (calmMotion ? 1 : 1.35), yaw: goal.yaw - (calmMotion ? 0 : 0.35) };
  writeHash(); refresh();
}

// ---------------------------------------------------------------- setting up
let delays = null;
function layInOrder() {
  const { y0, y1 } = machine.bounds;
  delays = machine.stones.map((s) => ((s.y - y0) / (y1 - y0)) * 1100 + Math.random() * 160);
  settle(); if (!calmMotion) machine.stones.forEach((_, i) => scene.hide(i));
}
const absent = () => { const s = present(machine, now.a, now.b); for (const i of removed) s.add(i); return s; };
/** Puts every domino where it belongs at the current moment. */
function settle() {
  const gone = absent();
  machine.stones.forEach((s, i) => { if (gone.has(i)) scene.hide(i); else if (timeline && t > 0) scene.setPose(i, timeline.poseAt(i, t), 0); else scene.reset(i, s); });
}
function lay(time) {
  const gone = absent(); let all = true;
  machine.stones.forEach((s, i) => {
    if (gone.has(i)) return;
    const k = (time - laidAt - delays[i]) / 240;
    if (k < 0) { all = false; return; }
    scene.reset(i, s);
    if (k < 1) { all = false; scene.pose[i * 7 + 2] += 16 * (1 - k * k); }
  });
  scene.touch();
  if (all) { mode = 'idle'; refresh(); }
}

// ---------------------------------------------------------------- running
function run(first) {
  sound.wakeUp();
  events = [first];
  simulate(); t = 0; mode = 'running'; lead = calmMotion ? 0.2 : 0.75; free = false; sang = false; following = true;
  settle(); refresh();
}
function simulate() {
  jobs++; timeline = createTimeline(machine); wavesAt = Infinity;
  worker.postMessage({ type: 'play', id: jobs, absent: [...absent()], events });
}
function rewind(then) {
  mode = 'rewinding'; after = then || null; rewindFrom = t; rewindStart = performance.now(); refresh();
}
let after = null, rewindFrom = 0, rewindStart = 0;

function moveTo(next) {
  const gone = absent();
  timeline.changed(t, next, (i) => { if (!gone.has(i)) scene.setPose(i, timeline.poseAt(i, next), 0); });
  t = next;
}
function change(of, v) {
  const go = () => {
    const before = present(machine, now.a, now.b);
    now[of] = v; writeHash();
    const gone = absent();
    for (const q of machine.inputs) {
      const from = q.at.find((i) => !before.has(i)), to = q.at.find((i) => !gone.has(i));
      if (from === to || to === undefined) continue;
      scene.hide(from); hops.push({ to, a: machine.stones[from], b: machine.stones[to], at: performance.now() });
    }
    refresh();
  };
  if (t > 0) { now[of] = v; const w = v; rewind(() => { now[of] = w; settle(); writeHash(); refresh(); }); } else go();
}

function end() {
  mode = 'ended';
  const fallen = new Set(timeline.done.fallen), got = read(machine, (i) => fallen.has(i)).trim(), want = String(answer());
  const el = $('#result');
  if (got === want) { el.innerHTML = T.result(`${written().replace(/</g, '&lt;')} ${/[<>=]/.test(now.formula) ? '→' : '='} ${want}`, num(fallen.size), num(timeline.done.time, 1)); el.className = 'on'; if (!sang) sound.chord(); sang = true; }
  else { el.innerHTML = `${!got ? T.silent(want) : got.includes('?') ? T.unreadable(want) : T.wrong(got, want)}<br>${T.wrongWhy}`; el.className = 'on bad'; }
  refresh();
}

// ---------------------------------------------------------------- camera
let cam = { target: [0, 0, 0], yaw: 0, pitch: 1, dist: 500 }, goal = cam, free = false, following = true, step = -1;
const mean = (v) => v.reduce((s, q) => s + q, 0) / v.length;
const fovFor = (aspect) => (aspect < 1 ? 2 * Math.atan(Math.tan(0.31) / Math.max(0.55, aspect)) : 0.62);

/** The view that shows one or more rectangles of the floor in the part of the window the controls leave free. */
function fit(b, yaw, pitch, room = {}) {
  const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, asp = w / h, small = w <= 900;
  const pad = { top: small ? 90 : 60, bottom: small ? 285 : 165, left: small ? 14 : 60, right: small ? 14 : 60, ...room };
  const ty = Math.tan(fovFor(asp) / 2), tx = ty * asp, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const corners = [b].flat().flatMap((q) => [[q.x0, q.y0], [q.x1, q.y0], [q.x0, q.y1], [q.x1, q.y1]]);
  const c = [mean(corners.map((q) => q[0])), mean(corners.map((q) => q[1])), 0];
  const x0 = -1 + (2 * pad.left) / w, x1 = 1 - (2 * pad.right) / w, y0 = -1 + (2 * pad.bottom) / h, y1 = 1 - (2 * pad.top) / h;
  let dist = 600;
  for (let it = 0; it < 40; it++) {
    const e = { x0: 9, x1: -9, y0: 9, y1: -9 };
    for (const [x, y] of corners) {
      const dx = x - c[0], dy = y - c[1], r = dx * cy - dy * sy, g = dx * sy + dy * cy, z = dist - g * cp, px = r / (z * tx), py = (-g * sp) / (z * ty);
      e.x0 = Math.min(e.x0, px); e.x1 = Math.max(e.x1, px); e.y0 = Math.min(e.y0, py); e.y1 = Math.max(e.y1, py);
    }
    const s = Math.max((e.x1 - e.x0) / (x1 - x0), (e.y1 - e.y0) / (y1 - y0));
    const mx = ((e.x0 + e.x1) / 2 - (x0 + x1) / 2) * dist * tx, my = ((e.y0 + e.y1) / 2 - (y0 + y1) / 2) * dist * ty / sp;
    c[0] += (mx * cy - my * sy) * 0.6; c[1] += (-mx * sy - my * cy) * 0.6;
    dist *= Math.pow(s, 0.6);
  }
  return { target: c, yaw, pitch, dist };
}
/** On a wide window the machine lies on its side: start on the left, display on the right. */
const whole = () => (canvas.clientWidth > canvas.clientHeight * 1.2 ? fit(machine.outline, -1.02, 0.82) : fit(machine.outline, -0.2, 1.15));
const display = () => { const d = machine.display.digits, y = machine.display; return fit({ x0: d[0].x0 - 30, x1: d[d.length - 1].x1 + 16, y0: y.mid - y.H - 34, y1: y.mid + y.H + 24 }, -0.05, 1.38, canvas.clientWidth > 900 ? { right: 330 } : {}); };
function director(dt) {
  if (step >= 0) { if (!shot) return; goal = shot.cam; }
  else if (mode === 'running' && following) {
    if (t > wavesAt - 0.25) goal = display();
    else {
      const q = timeline.focusAt(t + 0.2, 0.45) || machine.stones[events[0].i];
      goal = { target: [q.x, q.y + 8, 0], yaw: goal.yaw + (Math.sin(t * 0.35) * 0.4 - goal.yaw) * Math.min(1, dt), pitch: 0.74, dist: canvas.clientWidth < 900 ? 210 : 165 };
    }
  } else if (mode === 'idle' && !free) { goal = whole(); if (!calmMotion) goal.yaw += Math.sin(performance.now() / 5200) * 0.07; }
  if (free && step < 0) return;
  const k = 1 - Math.exp(-dt * (mode === 'running' ? (t > wavesAt - 0.25 ? 1.7 : 3.4) : 2.4));
  for (let i = 0; i < 3; i++) cam.target[i] += (goal.target[i] - cam.target[i]) * k;
  cam.yaw += (goal.yaw - cam.yaw) * k; cam.pitch += (goal.pitch - cam.pitch) * k;
  cam.dist *= Math.pow(goal.dist / cam.dist, k);
}

/**
 * What the tour shows: a view and the piece of the run that belongs to it, both found on the machine itself.
 * Until the run has been worked out there is only the view.
 */
function shots() {
  const m = machine, wide = canvas.clientWidth > 900, room = wide ? { right: 420, bottom: 60 } : { bottom: 290 };
  const at = (test) => { let first = Infinity, end = -Infinity; if (timeline.done) m.stones.forEach((s, i) => { if (test(s, i)) { const w = timeline.firstAt(i); if (w !== undefined) { first = Math.min(first, w); end = Math.max(end, w); } } }); return [first, end]; };
  const lv = m.levels[0], rom = m.rom, d = m.display, delay = m.stones.filter((s) => s.role === 'delay'), dx = delay.map((s) => s.x), dy = delay.map((s) => s.y);
  // The first level where the wave really has two ways to go.
  let gate = null;
  m.levels.forEach((l, k) => {
    const on = (s) => s.role === 'main' && s.level === k && Math.abs(s.y - (l.y1 - 2.3)) < 0.4, xs = m.stones.filter((s, i) => on(s) && (!timeline.done || timeline.firstAt(i) !== undefined)).map((s) => s.x);
    if (!gate && new Set(xs).size > 1) gate = { x0: Math.min(...xs), x1: Math.max(...xs), y1: l.y1, y0: l.y0, time: at((s) => on(s)) };
  });
  gate ??= { x0: m.roads.x0, x1: m.roads.x1, y1: lv.y1, y0: lv.y0, time: [Infinity, 0] };
  const first = m.inputs.find((q) => q.level === 0), turn = at((_, i) => first.at.includes(i)), root = at((s) => s.role === 'main' && s.level === 0);
  const roads = at((s) => s.role === 'main'), memory = at((s) => s.role === 'memory'), wires = at((s) => s.role === 'signal' && s.x > m.edge), strokes = at((s) => s.role === 'display');
  const column = rom.columns.find((c) => c.value === answer()) || rom.columns[0];
  return [
    { cam: fit({ x0: gate.x0 - 9, x1: gate.x1 + 9, y0: gate.y1 - 10, y1: gate.y0 + 8 }, 0.3, 0.66, room), from: gate.time[0] - 0.7, to: gate.time[1] + 1.1, rate: 0.35 },
    { cam: fit({ x0: m.spineX - 13, x1: m.spineX + 26, y0: lv.y1 - 12, y1: lv.y0 + 10 }, -0.3, 0.75, room), from: turn[0] - 0.45, to: turn[0] + 0.75, rate: 0.3 },
    { cam: fit({ x0: m.roads.x0, x1: m.roads.x1, y0: m.roads.y0 - 10, y1: m.roads.y1 }, 0.1, 1.0, room), from: root[0] - 0.2, to: roads[1] + 0.4, rate: 1.3 },
    { cam: fit({ x0: column.x - 12, x1: Math.min(column.x + 60, m.edge), y0: rom.y0 - 14, y1: rom.y0 + 44 }, -0.3, 0.72, room), from: memory[0] - 0.2, to: memory[1] + 0.5, rate: 0.4 },
    { cam: fit({ x0: d.digits[0].x0 - 20, x1: d.digits.at(-1).x1 + 14, y0: d.mid - d.H - 20, y1: d.mid + d.H + 12 }, -0.05, 1.36, room), from: wires[0], to: strokes[1] + 1, rate: 1 },
    { cam: fit({ x0: Math.min(...dx), x1: Math.max(...dx), y0: Math.min(...dy) - 4, y1: Math.min(...dy) + 40 }, 0.2, 0.8, room), from: 0, to: root[0] + 0.3, rate: 1 },
    { cam: { ...whole(), ...(wide ? fit(m.outline, -0.6, 0.9, room) : {}) }, from: 0, to: 0, rate: 1 },
  ];
}
let shot = null, hold = 0, back = false;
/** Plays the piece of the run that belongs to a tour step, again and again. */
function show(dt) {
  if (!shot || (!shot.ready && timeline.done)) { shot = { ...shots()[step], ready: !!timeline.done }; if (shot.ready) { back = false; hold = 0.5; moveTo(Math.max(0, Math.min(shot.from, timeline.length))); } }
  if (!shot.ready || !(shot.to > shot.from)) return;
  if (hold > 0) { hold -= dt; return; }
  const from = Math.max(0, shot.from), to = Math.min(shot.to, timeline.length);
  if (back) { moveTo(Math.max(from, t - dt * (to - from) / 0.6)); if (t <= from) { back = false; hold = 0.6; } }
  else { play(Math.min(to, t + dt * shot.rate), shot.rate); if (t >= to) { back = true; hold = 1.1; } }
}

// ---------------------------------------------------------------- every frame
/** Moves on to a later moment and lets every collision on the way be heard. */
function play(next, speed) {
  if (next <= t) return;
  const right = [Math.cos(cam.yaw), -Math.sin(cam.yaw)];
  let budget = 16;
  timeline.hits(t, next, (at, x, y, v, i) => {
    if (budget-- <= 0) return;
    const dx = x - cam.target[0], dy = y - cam.target[1], far = Math.hypot(dx, dy) / cam.dist;
    sound.hit((at - t) / speed, v, 1 / (1 + far * far * 5), Math.max(-1, Math.min(1, ((dx * right[0] + dy * right[1]) / cam.dist) * 1.6)), machine.stones[i].role === 'display');
  });
  moveTo(next);
}
let clock = performance.now();
function tick(time) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (time - clock) / 1000); clock = time;
  if (machine) frame(dt);
}
function frame(dt) {
  if (mode === 'laying') lay(performance.now());
  else if (mode === 'running') {
    if (lead > 0) lead -= dt;
    else {
      play(Math.min(t + dt * rate, timeline.length), rate);
      if (timeline.done && t >= timeline.length - 1e-6) end();
    }
  } else if (mode === 'showing') show(dt);
  else if (mode === 'rewinding') {
    const k = Math.min(1, (performance.now() - rewindStart) / (calmMotion ? 1 : Math.min(2200, 500 + rewindFrom * 110)));
    moveTo(rewindFrom * (1 - k * k * (3 - 2 * k)));
    if (k === 1) { t = 0; mode = 'idle'; events = []; settle(); const g = after; after = null; g?.(); refresh(); }
  }
  hops = hops.filter((q) => {
    const k = Math.min(1, (performance.now() - q.at) / 380), e = k * k * (3 - 2 * k), p = scene.pose, o = q.to * 7;
    scene.reset(q.to, q.b); p[o] = q.a.x + (q.b.x - q.a.x) * e; p[o + 1] = q.a.y + (q.b.y - q.a.y) * e; p[o + 2] += Math.sin(k * Math.PI) * 7;
    return k < 1;
  });
  director(dt);
  if (!scrubbing) $('#scrub').value = timeline?.length ? (t / timeline.length) * 1000 : 0;
  scene.draw(cam);
}

// ---------------------------------------------------------------- pointing at things
const fingers = new Map(); let moved = 0, hover = -1, pinch = 0;
function pick(px, py) {
  const { o, d } = scene.ray(px, py), p = scene.pose; let best = -1, near = Infinity;
  for (let i = 0; i < machine.stones.length; i++) {
    const z = p[i * 7 + 2]; if (z < -100) continue;
    const x = p[i * 7] - o[0], y = p[i * 7 + 1] - o[1], w = z - o[2], s = x * d[0] + y * d[1] + w * d[2];
    if (s < 0) continue;
    const e = Math.hypot(x - s * d[0], y - s * d[1], w - s * d[2]);
    if (e < Math.max(1.7, s * 0.006) && s + e * 6 < near) { near = s + e * 6; best = i; }
  }
  return best;
}
const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const mark = (i) => { if (i === hover) return; if (hover >= 0) scene.glow(hover, 0); hover = i; if (i >= 0) scene.glow(i, 0.45); canvas.classList.toggle('over', i >= 0); };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, spot(e)); moved = fingers.size > 1 ? 99 : 0; pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  if (!machine) return;
  const p = spot(e), q = fingers.get(e.pointerId);
  if (!q) { if (e.pointerType === 'mouse' && step < 0 && mode !== 'laying') mark(pick(...p)); return; }
  const dx = p[0] - q[0], dy = p[1] - q[1]; moved += Math.abs(dx) + Math.abs(dy);
  if (moved < 6) return;
  release(); mark(-1); canvas.classList.add('drag'); fingers.set(e.pointerId, p);
  const unit = (cam.dist * 2 * Math.tan(fovFor(canvas.clientWidth / canvas.clientHeight) / 2)) / canvas.clientHeight;
  const pan = (x, y) => { const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), v = y / Math.max(0.35, Math.sin(cam.pitch)); cam.target[0] -= (x * c + v * s) * unit; cam.target[1] -= (-x * s + v * c) * unit; };
  if (fingers.size > 1) {
    const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom(pinch / gap); pinch = gap; pan(dx / 2, dy / 2);
  } else if (e.buttons & 2 || e.shiftKey) pan(dx, dy);
  else { cam.yaw -= dx * 0.005; cam.pitch = Math.max(0.12, Math.min(1.5, cam.pitch + dy * 0.004)); }
});
const lift = (e) => {
  if (!fingers.delete(e.pointerId)) return;
  canvas.classList.remove('drag'); pinch = 0;
  if (moved < 6 && e.type === 'pointerup' && machine && e.button === 0) use(pick(...spot(e)));
};
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('pointerleave', () => mark(-1));
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (machine) { release(); zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0014)); } }, { passive: false });
const zoom = (k) => { cam.dist = Math.max(18, Math.min(3000, cam.dist * k)); };
/** From here on the camera belongs to the visitor. */
function release() { if (!free || following) { free = true; following = false; cam.target = [...cam.target]; if (step < 0) refresh(); } }

function use(i) {
  if (i < 0 || step >= 0 || mode === 'laying' || mode === 'rewinding') return;
  if (tool === 'take') {
    if (i === machine.start) return;
    const go = () => { removed.add(i); mark(-1); scene.hide(i); refresh(); };
    if (t > 0) rewind(go); else go();
  } else if (t === 0 && mode === 'idle') run({ t: 0, i });
  else { // the same run once more, with one more push in it
    sound.wakeUp(); events.push({ t: t + 0.02, i });
    simulate(); mode = 'running'; $('#result').className = ''; refresh();
  }
}

// ---------------------------------------------------------------- controls
let scrubbing = false;
$('#go').onclick = () => {
  if (mode === 'idle') run({ t: 0, i: machine.start });
  else if (mode === 'running') { mode = 'paused'; refresh(); }
  else if (mode === 'paused') { mode = 'running'; sound.wakeUp(); refresh(); }
  else if (mode === 'ended') { free = false; rewind(); }
};
$('#scrub').addEventListener('input', (e) => {
  if (!timeline?.length || mode === 'laying' || mode === 'rewinding') return;
  scrubbing = true; lead = 0; if (mode !== 'paused') mode = 'paused';
  moveTo((e.target.value / 1000) * timeline.length); $('#result').className = ''; refresh();
});
$('#scrub').addEventListener('change', () => { scrubbing = false; if (t === 0 && mode === 'paused') { mode = 'idle'; refresh(); } });
$('#speeds').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; rate = +b.dataset.rate; $$('#speeds button').forEach((q) => q.setAttribute('aria-pressed', q === b)); };
$$('.number').forEach((box) => { box.onclick = (e) => { const b = e.target.closest('.step'), of = box.dataset.of; if (b && machine && mode !== 'laying' && mode !== 'rewinding') change(of, Math.max(0, Math.min(of === 'a' ? now.maxA : now.maxB, now[of] + +b.dataset.step))); }; });
$('#touch').onclick = () => { tool = 'touch'; refresh(); };
$('#take').onclick = () => { tool = 'take'; refresh(); };
$('#putback').onclick = () => { const go = () => { removed.clear(); settle(); refresh(); }; if (t > 0) rewind(go); else go(); };
$('#camera').onclick = () => { free = false; following = true; if (mode === 'ended' || mode === 'paused') goal = t > wavesAt ? display() : whole(); refresh(); };
$('#sound').onclick = () => { sound.enabled = !sound.enabled; store.set('sound', sound.enabled ? 1 : 0); sound.wakeUp(); refresh(); };
$('#language').onclick = () => { lang = lang === 'tr' ? 'en' : 'tr'; store.set('lang', lang); T = TEXT[lang]; if (mode === 'ended') end(); words(); refresh(); };
addEventListener('keydown', (e) => {
  if (step >= 0) { if (e.key === 'Escape') tour(-1); else if (e.key === 'ArrowRight') tour(step + 1); else if (e.key === 'ArrowLeft' && step > 0) tour(step - 1); return; }
  if (e.code === 'Space' && !e.target.closest('button, input, dialog') && !$('#go').disabled) { e.preventDefault(); $('#go').click(); }
});
addEventListener('resize', () => { if (shot) shot = null; });
addEventListener('hashchange', () => { const w = readHash(); if (Object.keys(w).some((k) => w[k] !== now[k])) { if (step >= 0) tour(-1); wish(w); } });

// the tour
function tour(n) {
  if (n >= T.tour.length) n = -1;
  const was = step, open = () => {
    if (n >= 0 && was < 0) { // a clean run of what the visitor has set up
      sound.wakeUp(); removed.clear(); events = [{ t: 0, i: machine.start }]; settle(); simulate(); mode = 'showing';
    }
    step = n; shot = null; free = false; document.body.classList.toggle('touring', n >= 0); $('#tour').hidden = n < 0; words(); refresh();
    if (n >= 0) $('#tour .next').focus({ preventScroll: true }); else if (was >= 0) { if (t > 0) rewind(); else { mode = 'idle'; events = []; settle(); refresh(); } }
  };
  if (n >= 0 && was < 0 && t > 0) rewind(open); else open();
}
$('#how').onclick = () => { if (machine && mode !== 'laying' && mode !== 'rewinding') tour(0); };
$('#tour .next').onclick = () => tour(step + 1);
$('#tour .close').onclick = () => tour(-1);

// other formulas
$('#op').onclick = () => { $('#expr').value = now.formula; $('#maxA').value = now.maxA; $('#maxB').value = now.maxB; $('#problem').textContent = ''; presets(); $('#formula').showModal(); };
function presets() {
  const typed = $('#expr').value.replace(/\s/g, '');
  $('#presets').innerHTML = Object.entries(T.presets).map(([k, v]) => `<button type="button" data-f="${k.replace(/>/g, '&gt;')}" aria-pressed="${k === typed}">${v}</button>`).join('');
}
$('#presets').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $('#expr').value = b.dataset.f; $('#problem').textContent = ''; presets(); };
$('#expr').oninput = () => { $('#problem').textContent = ''; presets(); };
$('#formula form').onsubmit = (e) => {
  e.preventDefault();
  const lim = (q) => { const v = Math.max(1, Math.min(63, Math.round(+$(q).value) || 9)); $(q).value = v; return v; };
  wish({ formula: $('#expr').value.trim(), maxA: lim('#maxA'), maxB: lim('#maxB') });
};

// building it for real
$('#real').onclick = () => {
  if (!machine) return;
  const s = shopping(machine), el = $('#sheet');
  el.querySelector('.intro').textContent = T.buildIntro(num(s.dominoes), num(s.width / 100, 1), num(s.height / 100, 1));
  const order3 = ['railA', 'railB', 'main', 'memory', 'signal', 'display', 'spine', 'input'], c = { ...s.colors };
  c.spine += (c.start || 0) + (c.delay || 0);
  $('#parts').innerHTML = order3.filter((k) => c[k]).map((k) => `<li><i style="--c:rgb(${PALETTE[k].map((v) => Math.round(v * 255))})"></i>${num(c[k])} ${T.parts[k]}</li>`).join('');
  el.querySelector('.planks').textContent = T.planks(s.planks.length, num(s.planks[0].length), num(s.thickness * 10), num(s.gap * 10));
  el.querySelector('.small').hidden = now.maxA <= 3 && now.maxB <= 3;
  el.showModal();
};
$('#sheet .small').onclick = () => { $('#sheet').close(); wish({ formula: 'a+b', maxA: 3, maxB: 3 }); };
$('#sheet .plan').onclick = () => {
  const url = URL.createObjectURL(new Blob([drawing(machine, `Devrik ${now.formula}`)], { type: 'image/svg+xml' })), a = document.createElement('a');
  a.href = url; a.download = `devrik-${now.formula.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${now.maxA}-${now.maxB}.svg`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$$('dialog .close').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

// ---------------------------------------------------------------- words and buttons
function words() {
  document.documentElement.lang = lang;
  const set = (q, v) => { $(q).textContent = v; };
  set('#tagline', T.tagline); set('#how', T.how); set('#real', T.build); set('#sound', T.sound); set('#language', T.language); set('#touch', T.touch); set('#take', T.take);
  set('#formula h2', T.formulaTitle); set('#formula .label', T.formulaLabel); set('#formula .help', T.formulaHelp); set('#make', T.make);
  set('[data-max=a]', T.upTo('a')); set('[data-max=b]', T.upTo('b')); $$('.close').forEach((b) => { b.textContent = T.close; });
  set('#sheet h2', T.buildTitle); set('#sheet .warn', T.buildWarn); set('#sheet .small', T.buildSmall); set('#sheet .plan', T.plan); set('#sheet .domino', T.domino);
  $('#op').setAttribute('aria-label', T.more); $('#op').title = T.more; $('#scrub').setAttribute('aria-label', T.time); $('#speeds').setAttribute('aria-label', T.speed);
  $$('#speeds button').forEach((b) => { b.textContent = `${num(+b.dataset.rate, b.dataset.rate.includes('.') ? 1 : 0)}×`; });
  for (const of of ['a', 'b']) { const [m, p] = $$(`.number[data-of=${of}] .step`); m.setAttribute('aria-label', T.less(of)); p.setAttribute('aria-label', T.plus(of)); }
  if (step >= 0) { const [h, b] = T.tour[step]; set('#tour .count', `${step + 1} / ${T.tour.length}`); set('#tour h2', h); set('#tour .body', b); set('#tour .next', step === T.tour.length - 1 ? T.done : T.next); }
}
function refresh() {
  if (!machine) return;
  const w = machine.bounds.x1 - machine.bounds.x0, h = machine.bounds.y1 - machine.bounds.y0;
  $('#facts').textContent = `${T.stones(num(machine.stones.length))}, ${T.size(num(w / 100, 1), num(h / 100, 1))}`;
  for (const of of ['a', 'b']) {
    const box = $(`.number[data-of=${of}]`), max = of === 'a' ? now.maxA : now.maxB, v = now[of], n = machine.inputs.filter((q) => q.of === of).length;
    box.querySelector('output').textContent = v;
    const [m, p] = box.querySelectorAll('.step'); m.disabled = v <= 0; p.disabled = v >= max;
    const bits = box.querySelector('.bits'); if (bits.childElementCount !== n) bits.innerHTML = '<s></s>'.repeat(n);
    [...bits.children].forEach((s, i) => s.classList.toggle('on', !!((v >> (n - 1 - i)) & 1)));
  }
  const simple = { 'a+b': '+', 'a*b': '×', 'a-b': '−', 'a>b': '>', 'a<b': '<', 'a/b': '÷', 'a%b': 'mod', 'a=b': '=' }[now.formula.replace(/\s/g, '')], op = $('#op');
  op.textContent = simple || pretty(now.formula); op.classList.toggle('long', !simple || simple.length > 1);
  const go = $('#go'), none = answer() === null, idle = mode === 'idle';
  go.textContent = { laying: T.laying, idle: T.push, running: T.pause, paused: T.resume, ended: T.again, rewinding: T.again, showing: T.push }[mode];
  go.disabled = mode === 'laying' || mode === 'rewinding' || (idle && none); go.classList.toggle('calm', !idle && mode !== 'laying');
  document.body.classList.toggle('busy', !idle && mode !== 'laying');
  $('.time').style.visibility = idle || mode === 'laying' ? 'hidden' : '';
  if (idle && none) { $('#result').textContent = T.none; $('#result').className = 'on'; } else if (mode !== 'ended') $('#result').className = '';
  $('#touch').setAttribute('aria-pressed', tool === 'touch'); $('#take').setAttribute('aria-pressed', tool === 'take');
  $('#putback').hidden = !removed.size; $('#putback').textContent = T.back(num(removed.size));
  $('#camera').hidden = !free; $('#camera').textContent = idle ? T.whole : T.follow;
  $('#sound').setAttribute('aria-pressed', sound.enabled);
}

sound.enabled = store.get('sound') !== '0';
words(); wish(readHash()); requestAnimationFrame(tick);
// A handle for tests and for taking pictures.
window.devrik = { now, get mode() { return mode; }, get t() { return t; }, get machine() { return machine; }, get timeline() { return timeline; }, get camera() { return cam; }, view(c) { free = true; following = false; Object.assign(cam, c); }, seek(v) { if (mode !== 'laying') { mode = 'paused'; lead = 0; moveTo(Math.min(v, timeline.length)); refresh(); } }, draw: () => scene.draw(cam), frame, fit, scene };
