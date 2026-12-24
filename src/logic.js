// From a formula to a planar decision diagram: which way to go for every bit, with no two roads crossing.

const FUNCTIONS = {
  max: [2, Math.max], min: [2, Math.min], abs: [1, Math.abs],
  gcd: [2, (x, y) => { x = Math.abs(x); y = Math.abs(y); while (y) [x, y] = [y, x % y]; return x; }],
  sqrt: [1, (x) => Math.floor(Math.sqrt(x) + 1e-9)],
  prime: [1, (x) => { if (x < 2) return 0; for (let d = 2; d * d <= x; d++) if (x % d === 0) return 0; return 1; }],
};
const LEVELS = [['<', '>', '<=', '>=', '=', '!='], ['+', '-'], ['*', '/', '%']];
const APPLY = {
  '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y,
  '/': (x, y) => (y === 0 ? NaN : Math.floor(x / y)), '%': (x, y) => (y === 0 ? NaN : ((x % y) + y) % y),
  '<': (x, y) => +(x < y), '>': (x, y) => +(x > y), '<=': (x, y) => +(x <= y), '>=': (x, y) => +(x >= y),
  '=': (x, y) => +(x === y), '!=': (x, y) => +(x !== y), '^': (x, y) => x ** y,
};

export class FormulaError extends Error {
  constructor(code, at) { super(code); this.code = code; this.at = at; }
}

/** Parses a formula in a and b. Returns a function (a, b) => number, NaN where it has no value. */
export function parse(text) {
  const src = text.toLowerCase().replace(/×|·/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=').replace(/==/g, '=');
  const tokens = [];
  const re = /\s*(?:(\d+)|([a-z]+)|(<=|>=|!=|[-+*/%^()<>=,]))/y;
  let end = 0;
  while (re.lastIndex < src.trimEnd().length) {
    end = re.lastIndex;
    const m = re.exec(src);
    if (!m) throw new FormulaError('character', end);
    tokens.push({ num: m[1], name: m[2], op: m[3], at: end });
  }
  let p = 0;
  const peek = (op) => tokens[p] && tokens[p].op === op;
  const need = (op) => { if (!peek(op)) throw new FormulaError('expected', op); p++; };

  function level(k) {
    if (k === LEVELS.length) return unary();
    let left = level(k + 1);
    while (tokens[p] && LEVELS[k].includes(tokens[p].op)) {
      const f = APPLY[tokens[p++].op], l = left, r = level(k + 1);
      left = (a, b) => f(l(a, b), r(a, b));
    }
    return left;
  }
  function unary() {
    if (peek('-')) { p++; const x = unary(); return (a, b) => -x(a, b); }
    const base = atom();
    if (peek('^')) { p++; const e = unary(); return (a, b) => base(a, b) ** e(a, b); }
    return base;
  }
  function atom() {
    const t = tokens[p++];
    if (!t) throw new FormulaError('end');
    if (t.num) { const v = +t.num; return () => v; }
    if (t.op === '(') { const x = level(0); need(')'); return x; }
    if (t.name === 'a') return (a) => a;
    if (t.name === 'b') return (_, b) => b;
    if (t.name && FUNCTIONS[t.name]) {
      const [arity, f] = FUNCTIONS[t.name], args = [];
      need('(');
      for (let i = 0; i < arity; i++) { if (i) need(','); args.push(level(0)); }
      need(')');
      return (a, b) => f(...args.map((x) => x(a, b)));
    }
    throw new FormulaError(t.name ? 'name' : 'unexpected', t.name || t.op);
  }
  if (!tokens.length) throw new FormulaError('end');
  const f = level(0);
  if (p < tokens.length) throw new FormulaError('unexpected', tokens[p].name || tokens[p].num || tokens[p].op);
  return f;
}

const bitsFor = (max) => Math.max(1, Math.ceil(Math.log2(max + 1)));

/** All ways to interleave the bits of a and b, each from its highest bit to its lowest. */
function interleavings(na, nb) {
  const out = [];
  const go = (i, j, acc) => {
    if (i === na && j === nb) { out.push(acc); return; }
    if (i < na) go(i + 1, j, [...acc, { of: 'a', bit: na - 1 - i }]);
    if (j < nb) go(i, j + 1, [...acc, { of: 'b', bit: nb - 1 - j }]);
  };
  go(0, 0, []);
  return out;
}

/**
 * Builds the diagram level by level. A node stands for everything that can still happen; neighbours
 * with nothing to tell them apart become one. Only neighbours may join, so the roads never cross.
 * -1 in a table marks an input that cannot occur or has no answer.
 */
function diagram(table, order, na, nb, flip) {
  const n = na + nb;
  let nodes = [{ table, from: [] }];
  const levels = [];
  for (let k = 0; k < n; k++) {
    const { of } = order[k];
    const next = [], half = nodes[0].table.length / 2;
    // The table is indexed by the remaining bits in order, highest first, so a cofactor is a half.
    const out = [];
    nodes.forEach((node) => {
      const parts = [node.table.subarray(0, half), node.table.subarray(half)];
      const kids = [];
      for (const v of flip[of] ? [1, 0] : [0, 1]) {
        const t = parts[v];
        let any = false;
        for (let i = 0; i < half; i++) if (t[i] >= 0) { any = true; break; }
        if (!any) continue;
        const last = next[next.length - 1];
        let same = !!last;
        if (same) for (let i = 0; i < half; i++) if (t[i] >= 0 && last.table[i] >= 0 && t[i] !== last.table[i]) { same = false; break; }
        if (same) {
          const merged = Int32Array.from(last.table);
          for (let i = 0; i < half; i++) if (merged[i] < 0) merged[i] = t[i];
          last.table = merged;
        } else next.push({ table: t });
        kids.push({ value: v, to: next.length - 1 });
      }
      out.push(kids);
    });
    levels.push({ variable: order[k], nodes: out });
    nodes = next;
  }
  return { levels, leaves: nodes.map((x) => x.table[0]) };
}

const roads = (d) => d.levels.reduce((s, l) => s + l.nodes.reduce((q, k) => q + (k.length === 2 && k[0].to !== k[1].to ? 2 : 1), 0), 0);

/** The smallest planar diagram for f over 0..maxA, 0..maxB. */
export function build(f, maxA, maxB) {
  const na = bitsFor(maxA), nb = bitsFor(maxB), n = na + nb;
  let top = 0, holes = 0;
  const value = (a, b) => {
    if (a > maxA || b > maxB) return -1;
    const v = f(a, b);
    if (!Number.isFinite(v) || v < 0 || v !== Math.floor(v)) { holes++; return -1; }
    top = Math.max(top, v);
    return v;
  };
  const plain = new Int32Array(1 << n);
  for (let a = 0; a < 1 << na; a++) for (let b = 0; b < 1 << nb; b++) plain[(a << nb) | b] = value(a, b);
  if (plain.every((v) => v < 0)) throw new FormulaError('empty');
  if (top > 999) throw new FormulaError('large', top);

  let best = null;
  for (const order of interleavings(na, nb)) {
    const table = new Int32Array(1 << n);
    for (let i = 0; i < 1 << n; i++) {
      let a = 0, b = 0;
      order.forEach((o, k) => { if ((i >> (n - 1 - k)) & 1) { if (o.of === 'a') a |= 1 << o.bit; else b |= 1 << o.bit; } });
      table[i] = plain[(a << nb) | b];
    }
    for (const flip of [{ a: 0, b: 0 }, { a: 0, b: 1 }]) {
      const d = diagram(table, order, na, nb, flip), cost = roads(d) + 2.5 * d.leaves.length;
      if (!best || cost < best.cost) best = { ...d, cost, order };
    }
  }
  return { ...best, na, nb, maxA, maxB, top, holes, digits: String(top).length };
}
