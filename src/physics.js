// A small rigid body engine for one job: thousands of identical dominoes, of which only a few
// dozen move at any moment. Units are centimetres, seconds, and domino masses.
//
// Nothing in here knows about logic. A domino falls because something pushed it.

export const D = { t: 0.75, w: 2.4, h: 4.8 }; // thickness, width, height of a domino
export const TRENCH = 2.4; // trenches are exactly half a domino deep

const HX = D.t / 2, HY = D.w / 2, HZ = D.h / 2;
const INV_I = [3 / (HY * HY + HZ * HZ), 3 / (HX * HX + HZ * HZ), 3 / (HX * HX + HY * HY)];
const RADIUS = Math.hypot(HX, HY, HZ);
const G = 981;

const ASLEEP = 0, AWAKE = 1;
const MAX_POINTS = 4;
const SLOP = 0.004, MARGIN = 0.03;

export const DEFAULTS = {
  hz: 480,
  iterations: 4,
  friction: 0.28, // domino on domino
  floorFriction: 0.55, // domino on board
  restitution: 0.08,
  sleepSpeed: 2, // cm/s; slower than this for sleepTime and a domino is at rest
  sleepTime: 0.15,
  creep: 10, // how fast fallen dominoes stop sliding, per second. Never applied to one that still stands
};

/**
 * @param {{x:number,y:number,z:number,a:number}[]} dominoes centre of the base and heading in radians
 * @param {{y0:number,y1:number,x0:number,x1:number}[]} plates raised parts of the board, top at z = 0;
 *        everywhere else the floor is at z = -TRENCH. Must be sorted by y0 and must not overlap.
 */
export function createWorld(dominoes, plates, options = {}) {
  const opt = { ...DEFAULTS, ...options };
  const n = dominoes.length;
  const h = 1 / opt.hz;

  const pos = new Float64Array(n * 3), quat = new Float64Array(n * 4);
  const vel = new Float64Array(n * 3), ang = new Float64Array(n * 3);
  const rot = new Float64Array(n * 9), inertia = new Float64Array(n * 6);
  const state = new Uint8Array(n), still = new Float64Array(n);
  const wokenAt = new Float64Array(n).fill(-1);
  const awake = [];

  // Plates become boxes: centre, half extents.
  const plateBoxes = plates.map((p) => ({
    cx: (p.x0 + p.x1) / 2, cy: (p.y0 + p.y1) / 2, cz: -TRENCH / 2,
    ex: (p.x1 - p.x0) / 2, ey: (p.y1 - p.y0) / 2, ez: TRENCH / 2, y0: p.y0, y1: p.y1, x0: p.x0, x1: p.x1,
  }));

  for (let i = 0; i < n; i++) {
    const d = dominoes[i];
    pos[i * 3] = d.x; pos[i * 3 + 1] = d.y; pos[i * 3 + 2] = d.z + HZ;
    quat[i * 4 + 2] = Math.sin(d.a / 2); quat[i * 4 + 3] = Math.cos(d.a / 2);
    refresh(i);
  }

  // Uniform grid over the plane. A domino is listed in the cell of its centre.
  const CELL = 6.2;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, pos[i * 3]); maxX = Math.max(maxX, pos[i * 3]);
    minY = Math.min(minY, pos[i * 3 + 1]); maxY = Math.max(maxY, pos[i * 3 + 1]);
  }
  minX -= 40; minY -= 40; maxX += 40; maxY += 40;
  const cols = Math.ceil((maxX - minX) / CELL) + 1, rows = Math.ceil((maxY - minY) / CELL) + 1;
  const head = new Int32Array(cols * rows).fill(-1), next = new Int32Array(n), prev = new Int32Array(n);
  const cellOf = new Int32Array(n);
  const cellAt = (x, y) => {
    const c = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / CELL)));
    const r = Math.min(rows - 1, Math.max(0, Math.floor((y - minY) / CELL)));
    return r * cols + c;
  };
  const link = (i, c) => {
    cellOf[i] = c; prev[i] = -1; next[i] = head[c];
    if (head[c] >= 0) prev[head[c]] = i;
    head[c] = i;
  };
  const unlink = (i) => {
    if (prev[i] >= 0) next[prev[i]] = next[i]; else head[cellOf[i]] = next[i];
    if (next[i] >= 0) prev[next[i]] = prev[i];
  };
  for (let i = 0; i < n; i++) link(i, cellAt(pos[i * 3], pos[i * 3 + 1]));

  let contacts = new Map(); // key -> manifold
  let spare = new Map();
  let time = 0;
  const hits = []; // impacts since the last drain, for sound
  let onWake = null, onSleep = null;

  function refresh(i) {
    const x = quat[i * 4], y = quat[i * 4 + 1], z = quat[i * 4 + 2], w = quat[i * 4 + 3];
    const o = i * 9;
    const r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y - w * z), r2 = 2 * (x * z + w * y);
    const r3 = 2 * (x * y + w * z), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z - w * x);
    const r6 = 2 * (x * z - w * y), r7 = 2 * (y * z + w * x), r8 = 1 - 2 * (x * x + y * y);
    rot[o] = r0; rot[o + 1] = r1; rot[o + 2] = r2;
    rot[o + 3] = r3; rot[o + 4] = r4; rot[o + 5] = r5;
    rot[o + 6] = r6; rot[o + 7] = r7; rot[o + 8] = r8;
    // World inverse inertia, symmetric: xx xy xz yy yz zz.
    const a = INV_I[0], b = INV_I[1], c = INV_I[2], q = i * 6;
    inertia[q] = a * r0 * r0 + b * r1 * r1 + c * r2 * r2;
    inertia[q + 1] = a * r0 * r3 + b * r1 * r4 + c * r2 * r5;
    inertia[q + 2] = a * r0 * r6 + b * r1 * r7 + c * r2 * r8;
    inertia[q + 3] = a * r3 * r3 + b * r4 * r4 + c * r5 * r5;
    inertia[q + 4] = a * r3 * r6 + b * r4 * r7 + c * r5 * r8;
    inertia[q + 5] = a * r6 * r6 + b * r7 * r7 + c * r8 * r8;
  }

  function wake(i) {
    if (state[i] === AWAKE) return;
    state[i] = AWAKE; still[i] = 0;
    awake.push(i);
    if (wokenAt[i] < 0) wokenAt[i] = time;
    if (onWake) onWake(i);
  }

  const speed2 = (i) => {
    const a = i * 3;
    return vel[a] * vel[a] + vel[a + 1] * vel[a + 1] + vel[a + 2] * vel[a + 2] +
      4 * (ang[a] * ang[a] + ang[a + 1] * ang[a + 1] + ang[a + 2] * ang[a + 2]);
  };

  function keep(key, a, b, count) {
    // Warm start: carry impulses over from the points that were closest a step ago.
    let m = contacts.get(key);
    const old = m ? m.pts : null, oldCount = m ? m.count : 0;
    const pts = [];
    for (let k = 0; k < count; k++) {
      const p = { x: OUT[k * 4], y: OUT[k * 4 + 1], z: OUT[k * 4 + 2], sep: OUT[k * 4 + 3], jn: 0, jt: 0, js: 0,
        ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, mn: 0, mt: 0, ms: 0, vn0: 0, bias: 0, bounce: 0 };
      if (old) {
        let best = 0.16, from = null; // 4 mm
        for (let q = 0; q < oldCount; q++) {
          const o = old[q], dx = o.x - p.x, dy = o.y - p.y, dz = o.z - p.z, dd = dx * dx + dy * dy + dz * dz;
          if (dd < best) { best = dd; from = o; }
        }
        if (from) { p.jn = from.jn; p.jt = from.jt; p.js = from.js; }
      }
      pts.push(p);
    }
    if (!m) m = { a, b, nx: 0, ny: 0, nz: 0, tx: 0, ty: 0, tz: 0, sx: 0, sy: 0, sz: 0, ma: 0, mb: 0, mu: 0, count: 0, pts: null, fresh: true };
    else m.fresh = false;
    m.nx = NORMAL[0]; m.ny = NORMAL[1]; m.nz = NORMAL[2];
    m.count = count; m.pts = pts;
    spare.set(key, m);
  }

  function findContacts() {
    spare.clear();
    const wakeSpeed = 16;
    // The list grows while it is walked: a domino woken by a contact is handled in the same step.
    for (let w = 0; w < awake.length; w++) {
      const i = awake[w], ix = pos[i * 3], iy = pos[i * 3 + 1], iz = pos[i * 3 + 2];
      // floor below everything
      if (iz - RADIUS < -TRENCH + MARGIN) {
        const c = boxFloor(pos, rot, i, -TRENCH);
        if (c) keep(-1 - i * 64, i, -1, c);
      }
      // raised plates
      for (let k = firstPlate(iy - RADIUS); k < plateBoxes.length && plateBoxes[k].y0 < iy + RADIUS; k++) {
        const p = plateBoxes[k];
        if (iz - RADIUS > MARGIN || ix + RADIUS < p.x0 || ix - RADIUS > p.x1) continue;
        const c = boxPlate(pos, rot, i, p);
        if (c) keep(-2 - i * 64 - (k % 61), i, -1, c);
      }
      // other dominoes
      const c0 = Math.floor((ix - minX) / CELL), r0 = Math.floor((iy - minY) / CELL);
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r++) {
        for (let c = Math.max(0, c0 - 1); c <= Math.min(cols - 1, c0 + 1); c++) {
          for (let j = head[r * cols + c]; j >= 0; j = next[j]) {
            if (j === i || (state[j] === AWAKE && j < i)) continue;
            const dx = pos[j * 3] - ix, dy = pos[j * 3 + 1] - iy, dz = pos[j * 3 + 2] - iz;
            if (dx * dx + dy * dy + dz * dz > 4 * RADIUS * RADIUS) continue;
            const lo = Math.min(i, j), hi = Math.max(i, j);
            const count = boxBox(pos, rot, lo, hi);
            if (!count) continue;
            keep(lo * n + hi, lo, hi, count);
            if (state[j] === ASLEEP && speed2(i) > wakeSpeed) wake(j);
          }
        }
      }
    }
    const t = contacts; contacts = spare; spare = t;
  }

  function firstPlate(y) {
    let lo = 0, hi = plateBoxes.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (plateBoxes[m].y1 < y) lo = m + 1; else hi = m; }
    return lo;
  }

  function prepare(m) {
    const { a, b, nx, ny, nz } = m;
    // Any tangent basis that depends only on the normal keeps the stored impulses meaningful.
    let tx, ty, tz;
    if (Math.abs(nz) < 0.7) { const l = 1 / Math.hypot(nx, ny); tx = -ny * l; ty = nx * l; tz = 0; }
    else { const l = 1 / Math.hypot(ny, nz); tx = 0; ty = nz * l; tz = -ny * l; }
    m.tx = tx; m.ty = ty; m.tz = tz;
    m.sx = ny * tz - nz * ty; m.sy = nz * tx - nx * tz; m.sz = nx * ty - ny * tx;
    m.ma = state[a] === AWAKE ? 1 : 0;
    m.mb = b >= 0 && state[b] === AWAKE ? 1 : 0;
    m.mu = b >= 0 || Math.abs(nz) < 0.7 ? opt.friction : opt.floorFriction; // the sides of a trench are smooth
    for (let k = 0; k < m.count; k++) {
      const p = m.pts[k];
      p.ax = p.x - pos[a * 3]; p.ay = p.y - pos[a * 3 + 1]; p.az = p.z - pos[a * 3 + 2];
      if (b >= 0) { p.bx = p.x - pos[b * 3]; p.by = p.y - pos[b * 3 + 1]; p.bz = p.z - pos[b * 3 + 2]; }
      p.mn = 1 / effective(m, p, nx, ny, nz);
      p.mt = 1 / effective(m, p, tx, ty, tz);
      p.ms = 1 / effective(m, p, m.sx, m.sy, m.sz);
      const vn = relative(m, p, nx, ny, nz);
      p.vn0 = vn;
      p.bias = p.sep > 0 ? p.sep / h : Math.max(-60, 0.18 * Math.min(0, p.sep + SLOP) / h);
      p.bounce = vn < -8 ? -opt.restitution * vn : 0;
      push(m, p, nx * p.jn + tx * p.jt + m.sx * p.js, ny * p.jn + ty * p.jt + m.sy * p.js, nz * p.jn + tz * p.jt + m.sz * p.js);
    }
  }

  function effective(m, p, x, y, z) {
    let k = 0;
    if (m.ma) k += 1 + angular(m.a, p.ay * z - p.az * y, p.az * x - p.ax * z, p.ax * y - p.ay * x);
    if (m.mb) k += 1 + angular(m.b, p.by * z - p.bz * y, p.bz * x - p.bx * z, p.bx * y - p.by * x);
    return k || 1;
  }
  function angular(i, x, y, z) {
    const q = i * 6;
    return x * (inertia[q] * x + inertia[q + 1] * y + inertia[q + 2] * z) +
      y * (inertia[q + 1] * x + inertia[q + 3] * y + inertia[q + 4] * z) +
      z * (inertia[q + 2] * x + inertia[q + 4] * y + inertia[q + 5] * z);
  }
  function relative(m, p, x, y, z) { // velocity of b against a along a direction
    const a = m.a * 3, b = m.b * 3;
    let vx = -(vel[a] + ang[a + 1] * p.az - ang[a + 2] * p.ay);
    let vy = -(vel[a + 1] + ang[a + 2] * p.ax - ang[a] * p.az);
    let vz = -(vel[a + 2] + ang[a] * p.ay - ang[a + 1] * p.ax);
    if (m.b >= 0) {
      vx += vel[b] + ang[b + 1] * p.bz - ang[b + 2] * p.by;
      vy += vel[b + 1] + ang[b + 2] * p.bx - ang[b] * p.bz;
      vz += vel[b + 2] + ang[b] * p.by - ang[b + 1] * p.bx;
    }
    return vx * x + vy * y + vz * z;
  }
  function push(m, p, jx, jy, jz) {
    if (m.ma) spin(m.a, -jx, -jy, -jz, p.ax, p.ay, p.az);
    if (m.mb) spin(m.b, jx, jy, jz, p.bx, p.by, p.bz);
  }
  function spin(i, jx, jy, jz, rx, ry, rz) {
    const a = i * 3, q = i * 6;
    vel[a] += jx; vel[a + 1] += jy; vel[a + 2] += jz;
    const x = ry * jz - rz * jy, y = rz * jx - rx * jz, z = rx * jy - ry * jx;
    ang[a] += inertia[q] * x + inertia[q + 1] * y + inertia[q + 2] * z;
    ang[a + 1] += inertia[q + 1] * x + inertia[q + 3] * y + inertia[q + 4] * z;
    ang[a + 2] += inertia[q + 2] * x + inertia[q + 4] * y + inertia[q + 5] * z;
  }

  // The hot loop. Velocities of both bodies are kept in locals while the points are worked through.
  function solve(m, useBias) {
    const { ma, mb, nx, ny, nz, tx, ty, tz, sx, sy, sz, mu, pts, count } = m;
    const a = m.a * 3, b = m.b * 3, qa = m.a * 6, qb = m.b * 6;
    let avx = 0, avy = 0, avz = 0, awx = 0, awy = 0, awz = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0;
    let bvx = 0, bvy = 0, bvz = 0, bwx = 0, bwy = 0, bwz = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;
    if (ma) {
      avx = vel[a]; avy = vel[a + 1]; avz = vel[a + 2]; awx = ang[a]; awy = ang[a + 1]; awz = ang[a + 2];
      a0 = inertia[qa]; a1 = inertia[qa + 1]; a2 = inertia[qa + 2]; a3 = inertia[qa + 3]; a4 = inertia[qa + 4]; a5 = inertia[qa + 5];
    }
    if (mb) {
      bvx = vel[b]; bvy = vel[b + 1]; bvz = vel[b + 2]; bwx = ang[b]; bwy = ang[b + 1]; bwz = ang[b + 2];
      b0 = inertia[qb]; b1 = inertia[qb + 1]; b2 = inertia[qb + 2]; b3 = inertia[qb + 3]; b4 = inertia[qb + 4]; b5 = inertia[qb + 5];
    }
    for (let k = 0; k < count; k++) {
      const p = pts[k], { ax, ay, az, bx, by, bz } = p;
      // friction first, so that the normal constraint has the last word
      let rx = bvx + bwy * bz - bwz * by - avx - awy * az + awz * ay;
      let ry = bvy + bwz * bx - bwx * bz - avy - awz * ax + awx * az;
      let rz = bvz + bwx * by - bwy * bx - avz - awx * ay + awy * ax;
      const limit = mu * p.jn;
      let old = p.jt, d = old - (rx * tx + ry * ty + rz * tz) * p.mt;
      p.jt = d = d > limit ? limit : d < -limit ? -limit : d;
      const dt = d - old;
      old = p.js; d = old - (rx * sx + ry * sy + rz * sz) * p.ms;
      p.js = d = d > limit ? limit : d < -limit ? -limit : d;
      const ds = d - old;
      let jx = tx * dt + sx * ds, jy = ty * dt + sy * ds, jz = tz * dt + sz * ds;
      for (let pass = 0; ; pass++) {
        if (ma) {
          avx -= jx; avy -= jy; avz -= jz;
          const x = ay * jz - az * jy, y = az * jx - ax * jz, z = ax * jy - ay * jx;
          awx -= a0 * x + a1 * y + a2 * z; awy -= a1 * x + a3 * y + a4 * z; awz -= a2 * x + a4 * y + a5 * z;
        }
        if (mb) {
          bvx += jx; bvy += jy; bvz += jz;
          const x = by * jz - bz * jy, y = bz * jx - bx * jz, z = bx * jy - by * jx;
          bwx += b0 * x + b1 * y + b2 * z; bwy += b1 * x + b3 * y + b4 * z; bwz += b2 * x + b4 * y + b5 * z;
        }
        if (pass) break;
        rx = bvx + bwy * bz - bwz * by - avx - awy * az + awz * ay;
        ry = bvy + bwz * bx - bwx * bz - avy - awz * ax + awx * az;
        rz = bvz + bwx * by - bwy * bx - avz - awx * ay + awy * ax;
        const bias = p.sep > 0 || useBias ? p.bias : 0;
        old = p.jn;
        d = old - (rx * nx + ry * ny + rz * nz + bias - p.bounce) * p.mn;
        p.jn = d = d > 0 ? d : 0;
        d -= old; jx = nx * d; jy = ny * d; jz = nz * d;
      }
    }
    if (ma) { vel[a] = avx; vel[a + 1] = avy; vel[a + 2] = avz; ang[a] = awx; ang[a + 1] = awy; ang[a + 2] = awz; }
    if (mb) { vel[b] = bvx; vel[b + 1] = bvy; vel[b + 2] = bvz; ang[b] = bwx; ang[b + 1] = bwy; ang[b + 2] = bwz; }
  }

  function step() {
    for (const i of awake) vel[i * 3 + 2] -= G * h;
    findContacts();
    for (const m of contacts.values()) prepare(m);
    for (let it = 0; it < opt.iterations; it++) for (const m of contacts.values()) solve(m, true);

    for (const i of awake) {
      const a = i * 3, q = i * 4;
      pos[a] += vel[a] * h; pos[a + 1] += vel[a + 1] * h; pos[a + 2] += vel[a + 2] * h;
      const x = quat[q], y = quat[q + 1], z = quat[q + 2], w = quat[q + 3], s = h / 2;
      const wx = ang[a] * s, wy = ang[a + 1] * s, wz = ang[a + 2] * s;
      let nx = x + wx * w + wy * z - wz * y, ny = y + wy * w + wz * x - wx * z;
      let nz = z + wz * w + wx * y - wy * x, nw = w - wx * x - wy * y - wz * z;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
      quat[q] = nx * l; quat[q + 1] = ny * l; quat[q + 2] = nz * l; quat[q + 3] = nw * l;
      refresh(i);
      const c = cellAt(pos[a], pos[a + 1]);
      if (c !== cellOf[i]) { unlink(i); link(i, c); }
    }

    // One pass without the push-out term takes back the speed it added.
    for (const m of contacts.values()) {
      solve(m, false);
      if (m.b >= 0 && m.fresh) {
        let v = 0, at = null;
        for (let k = 0; k < m.count; k++) if (m.pts[k].jn > 0 && -m.pts[k].vn0 > v) { v = -m.pts[k].vn0; at = m.pts[k]; }
        if (v > 6) hits.push({ t: time, x: at.x, y: at.y, v, i: m.b });
      }
      // A resting neighbour loses its support when this one moves away.
      if (m.b >= 0) {
        if (m.ma && !m.mb && speed2(m.a) > 25) wake(m.b);
        else if (m.mb && !m.ma && speed2(m.b) > 25) wake(m.a);
      }
    }

    time += h;
    let k = 0;
    for (let w = 0; w < awake.length; w++) {
      const i = awake[w];
      const s = speed2(i), age = time - wokenAt[i], fallen = rot[i * 9 + 8] < 0.6;
      if (s < 100 && fallen && age > 0.35) {
        const f = 1 - opt.creep * h;
        for (let q = i * 3; q < i * 3 + 3; q++) { vel[q] *= f; ang[q] *= f; }
      }
      // Wedged between neighbours, a fallen domino can tremble for ever. It gets less patience with age.
      const quiet = opt.sleepSpeed * (fallen ? 1 + 2 * age : 1);
      still[i] = s < quiet * quiet ? still[i] + h : 0;
      if (still[i] > opt.sleepTime) {
        state[i] = ASLEEP;
        vel.fill(0, i * 3, i * 3 + 3); ang.fill(0, i * 3, i * 3 + 3);
        if (onSleep) onSleep(i);
      } else awake[k++] = i;
    }
    awake.length = k;
  }

  /** The finger: gives the top of one domino a push along its heading. */
  function flick(i, speed = 14) {
    wake(i);
    const o = i * 9, a = i * 3;
    const fx = rot[o], fy = rot[o + 3];
    vel[a] += fx * speed; vel[a + 1] += fy * speed;
    const w = speed / HZ;
    ang[a] += -fy * w; ang[a + 1] += fx * w;
  }

  return {
    n, pos, quat, rot, state, wokenAt, awake, hits, step, flick, wake,
    get time() { return time; },
    set onWake(f) { onWake = f; }, set onSleep(f) { onSleep = f; },
    /** Up component of the domino's long axis: 1 standing, 0 lying. */
    upright: (i) => rot[i * 9 + 8],
    contacts: () => contacts,
  };
}

// ---------------------------------------------------------------- collision

const OUT = new Float64Array(16 * 4); // x y z separation
const NORMAL = new Float64Array(3);
const EXT = [HX, HY, HZ];

function boxFloor(pos, rot, i, level) {
  const o = i * 9, px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
  const ax = rot[o] * HX, ay = rot[o + 3] * HX, az = rot[o + 6] * HX;
  const bx = rot[o + 1] * HY, by = rot[o + 4] * HY, bz = rot[o + 7] * HY;
  const cx = rot[o + 2] * HZ, cy = rot[o + 5] * HZ, cz = rot[o + 8] * HZ;
  let c = 0;
  for (let k = 0; k < 8; k++) {
    const s = k & 1 ? 1 : -1, t = k & 2 ? 1 : -1, u = k & 4 ? 1 : -1;
    const z = pz + s * az + t * bz + u * cz;
    if (z < level + MARGIN) {
      OUT[c * 4] = px + s * ax + t * bx + u * cx; OUT[c * 4 + 1] = py + s * ay + t * by + u * cy;
      OUT[c * 4 + 2] = z; OUT[c * 4 + 3] = z - level; c++;
    }
  }
  NORMAL[0] = 0; NORMAL[1] = 0; NORMAL[2] = -1; // from the domino towards the floor
  return c > MAX_POINTS ? reduce(c) : c;
}

const PLATE_POS = new Float64Array(6), PLATE_ROT = new Float64Array(18), PLATE_EXT = [0, 0, 0];
PLATE_ROT[9] = PLATE_ROT[13] = PLATE_ROT[17] = 1;

function boxPlate(pos, rot, i, p) {
  for (let k = 0; k < 3; k++) PLATE_POS[k] = pos[i * 3 + k];
  for (let k = 0; k < 9; k++) PLATE_ROT[k] = rot[i * 9 + k];
  // Slide the plate's centre along x to the domino: plates are long and the ends rarely matter.
  let ex = p.ex, cx = p.cx;
  if (ex > 20) {
    ex = 20;
    cx = Math.min(p.x1 - ex, Math.max(p.x0 + ex, pos[i * 3]));
  }
  PLATE_POS[3] = cx; PLATE_POS[4] = p.cy; PLATE_POS[5] = p.cz;
  PLATE_EXT[0] = ex; PLATE_EXT[1] = p.ey; PLATE_EXT[2] = p.ez;
  return boxBox(PLATE_POS, PLATE_ROT, 0, 1, PLATE_EXT);
}

const poly = new Float64Array(64), poly2 = new Float64Array(64);
const R = new Float64Array(9), AR = new Float64Array(9), T = new Float64Array(3);

/** Separating axis test and contact points for two boxes. Normal points from a to b. */
function boxBox(pos, rot, a, b, extB = EXT) {
  const A = a * 9, B = b * 9;
  const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2];
  for (let i = 0; i < 3; i++) {
    T[i] = dx * rot[A + i] + dy * rot[A + 3 + i] + dz * rot[A + 6 + i];
    for (let j = 0; j < 3; j++) {
      const v = rot[A + i] * rot[B + j] + rot[A + 3 + i] * rot[B + 3 + j] + rot[A + 6 + i] * rot[B + 6 + j];
      R[i * 3 + j] = v; AR[i * 3 + j] = Math.abs(v) + 1e-9;
    }
  }
  let best = -Infinity, kind = -1, sign = 1;
  for (let i = 0; i < 3; i++) { // faces of a
    const r = EXT[i] + extB[0] * AR[i * 3] + extB[1] * AR[i * 3 + 1] + extB[2] * AR[i * 3 + 2];
    const s = Math.abs(T[i]) - r;
    if (s > MARGIN) return 0;
    if (s > best) { best = s; kind = i; sign = T[i] < 0 ? -1 : 1; }
  }
  for (let j = 0; j < 3; j++) { // faces of b
    const t = T[0] * R[j] + T[1] * R[3 + j] + T[2] * R[6 + j];
    const r = extB[j] + EXT[0] * AR[j] + EXT[1] * AR[3 + j] + EXT[2] * AR[6 + j];
    const s = Math.abs(t) - r;
    if (s > MARGIN) return 0;
    if (s > best + 1e-4) { best = s; kind = 3 + j; sign = t < 0 ? -1 : 1; }
  }
  let edgeBest = -Infinity, ei = 0, ej = 0, es = 1;
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const l2 = 1 - R[i * 3 + j] * R[i * 3 + j];
      if (l2 < 1e-3) continue;
      const j1 = (j + 1) % 3, j2 = (j + 2) % 3, il = 1 / Math.sqrt(l2);
      const t = (T[i2] * R[i1 * 3 + j] - T[i1] * R[i2 * 3 + j]) * il;
      const r = (EXT[i1] * AR[i2 * 3 + j] + EXT[i2] * AR[i1 * 3 + j] + extB[j1] * AR[i * 3 + j2] + extB[j2] * AR[i * 3 + j1]) * il;
      const s = Math.abs(t) - r;
      if (s > MARGIN) return 0;
      if (s > edgeBest) { edgeBest = s; ei = i; ej = j; es = t < 0 ? -1 : 1; }
    }
  }

  if (edgeBest > best * 0.95 + 0.012) return edgeContact(pos, rot, a, b, extB, ei, ej, es, edgeBest);

  // Face contact: clip the most opposed face of the other box against the reference face.
  const refA = kind < 3, axis = refA ? kind : kind - 3;
  const P = refA ? A : B, Q = refA ? B : A;
  const pe = refA ? EXT : extB, qe = refA ? extB : EXT;
  const pc = (refA ? a : b) * 3, qc = (refA ? b : a) * 3;
  const s = refA ? sign : -sign; // reference normal points towards the other box
  const nx = rot[P + axis] * s, ny = rot[P + 3 + axis] * s, nz = rot[P + 6 + axis] * s;
  let inc = 0, most = 0;
  for (let j = 0; j < 3; j++) {
    const d = nx * rot[Q + j] + ny * rot[Q + 3 + j] + nz * rot[Q + 6 + j];
    if (Math.abs(d) > Math.abs(most)) { most = d; inc = j; }
  }
  const is = most > 0 ? -1 : 1, u = (inc + 1) % 3, v = (inc + 2) % 3;
  const fx = pos[qc] + rot[Q + inc] * is * qe[inc], fy = pos[qc + 1] + rot[Q + 3 + inc] * is * qe[inc], fz = pos[qc + 2] + rot[Q + 6 + inc] * is * qe[inc];
  let count = 0;
  for (let k = 0; k < 4; k++) {
    const su = (k === 0 || k === 3 ? -1 : 1) * qe[u], sv = (k < 2 ? -1 : 1) * qe[v];
    poly[count * 3] = fx + rot[Q + u] * su + rot[Q + v] * sv;
    poly[count * 3 + 1] = fy + rot[Q + 3 + u] * su + rot[Q + 3 + v] * sv;
    poly[count * 3 + 2] = fz + rot[Q + 6 + u] * su + rot[Q + 6 + v] * sv;
    count++;
  }
  let src = poly, dst = poly2;
  for (let k = 0; k < 4 && count; k++) {
    const e = (axis + 1 + (k >> 1)) % 3, side = k & 1 ? 1 : -1;
    const ex = rot[P + e] * side, ey = rot[P + 3 + e] * side, ez = rot[P + 6 + e] * side;
    const lim = pe[e] + ex * pos[pc] + ey * pos[pc + 1] + ez * pos[pc + 2];
    let m = 0;
    for (let q = 0; q < count; q++) {
      const w = (q + 1) % count;
      const x0 = src[q * 3], y0 = src[q * 3 + 1], z0 = src[q * 3 + 2], x1 = src[w * 3], y1 = src[w * 3 + 1], z1 = src[w * 3 + 2];
      const d0 = ex * x0 + ey * y0 + ez * z0 - lim, d1 = ex * x1 + ey * y1 + ez * z1 - lim;
      if (d0 <= 0) { dst[m * 3] = x0; dst[m * 3 + 1] = y0; dst[m * 3 + 2] = z0; m++; }
      if (d0 * d1 < 0) {
        const f = d0 / (d0 - d1);
        dst[m * 3] = x0 + (x1 - x0) * f; dst[m * 3 + 1] = y0 + (y1 - y0) * f; dst[m * 3 + 2] = z0 + (z1 - z0) * f; m++;
      }
    }
    const t = src; src = dst; dst = t; count = m;
  }
  const face = pe[axis] + nx * pos[pc] + ny * pos[pc + 1] + nz * pos[pc + 2];
  let c = 0;
  for (let q = 0; q < count; q++) {
    const x = src[q * 3], y = src[q * 3 + 1], z = src[q * 3 + 2], sep = nx * x + ny * y + nz * z - face;
    if (sep < MARGIN) { OUT[c * 4] = x; OUT[c * 4 + 1] = y; OUT[c * 4 + 2] = z; OUT[c * 4 + 3] = sep; c++; }
  }
  const f = refA ? 1 : -1;
  NORMAL[0] = nx * f; NORMAL[1] = ny * f; NORMAL[2] = nz * f;
  return c > MAX_POINTS ? reduce(c) : c;
}

function edgeContact(pos, rot, a, b, extB, ei, ej, es, sep) {
  const A = a * 9, B = b * 9;
  const ux = rot[A + ei], uy = rot[A + 3 + ei], uz = rot[A + 6 + ei];
  const vx = rot[B + ej], vy = rot[B + 3 + ej], vz = rot[B + 6 + ej];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = es / Math.hypot(nx, ny, nz);
  nx *= l; ny *= l; nz *= l;
  if (nx * (pos[b * 3] - pos[a * 3]) + ny * (pos[b * 3 + 1] - pos[a * 3 + 1]) + nz * (pos[b * 3 + 2] - pos[a * 3 + 2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
  let px = pos[a * 3], py = pos[a * 3 + 1], pz = pos[a * 3 + 2], qx = pos[b * 3], qy = pos[b * 3 + 1], qz = pos[b * 3 + 2];
  for (let k = 0; k < 3; k++) {
    if (k !== ei) {
      const s = (nx * rot[A + k] + ny * rot[A + 3 + k] + nz * rot[A + 6 + k] > 0 ? 1 : -1) * EXT[k];
      px += rot[A + k] * s; py += rot[A + 3 + k] * s; pz += rot[A + 6 + k] * s;
    }
    if (k !== ej) {
      const s = (nx * rot[B + k] + ny * rot[B + 3 + k] + nz * rot[B + 6 + k] > 0 ? -1 : 1) * extB[k];
      qx += rot[B + k] * s; qy += rot[B + 3 + k] * s; qz += rot[B + 6 + k] * s;
    }
  }
  const wx = px - qx, wy = py - qy, wz = pz - qz;
  const uv = ux * vx + uy * vy + uz * vz, uw = ux * wx + uy * wy + uz * wz, vw = vx * wx + vy * wy + vz * wz;
  const den = 1 - uv * uv, s = (uv * vw - uw) / den, t = (vw - uv * uw) / den;
  OUT[0] = (px + ux * s + qx + vx * t) / 2; OUT[1] = (py + uy * s + qy + vy * t) / 2; OUT[2] = (pz + uz * s + qz + vz * t) / 2; OUT[3] = sep;
  NORMAL[0] = nx; NORMAL[1] = ny; NORMAL[2] = nz;
  return 1;
}

/** Keep four points: the deepest, the farthest from it, and one to each side of that line. */
function reduce(c) {
  let i0 = 0;
  for (let k = 1; k < c; k++) if (OUT[k * 4 + 3] < OUT[i0 * 4 + 3]) i0 = k;
  const d2 = (p, q) => (OUT[p * 4] - OUT[q * 4]) ** 2 + (OUT[p * 4 + 1] - OUT[q * 4 + 1]) ** 2 + (OUT[p * 4 + 2] - OUT[q * 4 + 2]) ** 2;
  let i1 = i0 === 0 ? 1 : 0;
  for (let k = 0; k < c; k++) if (k !== i0 && d2(k, i0) > d2(i1, i0)) i1 = k;
  let lo = 0, hi = 0, i2 = -1, i3 = -1;
  const ex = OUT[i1 * 4] - OUT[i0 * 4], ey = OUT[i1 * 4 + 1] - OUT[i0 * 4 + 1], ez = OUT[i1 * 4 + 2] - OUT[i0 * 4 + 2];
  for (let k = 0; k < c; k++) {
    if (k === i0 || k === i1) continue;
    const wx = OUT[k * 4] - OUT[i0 * 4], wy = OUT[k * 4 + 1] - OUT[i0 * 4 + 1], wz = OUT[k * 4 + 2] - OUT[i0 * 4 + 2];
    const s = (ey * wz - ez * wy) * NORMAL[0] + (ez * wx - ex * wz) * NORMAL[1] + (ex * wy - ey * wx) * NORMAL[2];
    if (s > hi) { hi = s; i2 = k; } else if (s < lo) { lo = s; i3 = k; }
  }
  const pick = [i0, i1, i2, i3].filter((k) => k >= 0), tmp = [];
  for (const k of pick) tmp.push(OUT[k * 4], OUT[k * 4 + 1], OUT[k * 4 + 2], OUT[k * 4 + 3]);
  for (let k = 0; k < tmp.length; k++) OUT[k] = tmp[k];
  return pick.length;
}
