import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, build, FormulaError } from '../src/logic.js';

const value = (text, a, b) => parse(text)(a, b);

test('formulas follow the usual rules of precedence', () => {
  assert.equal(value('a+b*2', 3, 4), 11);
  assert.equal(value('(a+b)*2', 3, 4), 14);
  assert.equal(value('a-b-1', 9, 3), 5);
  assert.equal(value('2^a^b', 3, 2), 512);
  assert.equal(value('a%4', 7, 0), 3);
  assert.equal(value('a>b', 3, 2), 1);
  assert.equal(value('a>b', 2, 3), 0);
  assert.equal(value('gcd(a,b)', 12, 18), 6);
  assert.equal(value('max(a,b)-min(a,b)', 2, 9), 7);
  assert.equal(value('prime(a*10+b)', 9, 7), 1);
  assert.equal(value('prime(a*10+b)', 9, 1), 0);
});

test('a mistake is named', () => {
  for (const [text, code] of [['a+', 'end'], ['a$b', 'character'], ['foo(a)', 'name'], ['a b', 'unexpected']]) {
    assert.throws(() => parse(text), (e) => e instanceof FormulaError && e.code === code, text);
  }
});

/** Walks a diagram the way the wave does: at every level the bit decides which branch is open. */
function walk(d, a, b) {
  let n = 0;
  for (const level of d.levels) {
    const bit = ((level.variable.of === 'a' ? a : b) >> level.variable.bit) & 1, kids = level.nodes[n];
    n = (kids.length === 1 ? kids[0] : kids.find((k) => k.value === bit)).to;
  }
  return d.leaves[n];
}

test('the diagram gives the answer of the formula for every input', () => {
  for (const [text, A, B] of [['a+b', 9, 9], ['a*b', 9, 9], ['a-b', 9, 9], ['gcd(a,b)', 9, 9], ['a/b', 9, 9], ['a^2+b', 7, 7], ['a+b', 31, 31]]) {
    const f = parse(text), d = build(f, A, B);
    for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) {
      const v = f(a, b);
      if (Number.isInteger(v) && v >= 0) assert.equal(walk(d, a, b), v, `${text} at ${a}, ${b}`);
    }
  }
});

test('no two branches ever cross', () => {
  const d = build(parse('a*b'), 9, 9);
  for (const level of d.levels) {
    let last = -1;
    for (const kids of level.nodes) for (const k of kids) { assert.ok(k.to >= last); last = k.to; }
  }
});
