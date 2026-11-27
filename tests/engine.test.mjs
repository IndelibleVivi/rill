import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, TYPES, validateBlueprint, encodeBlueprint, decodeBlueprint, metrics } from '../src/engine.mjs';

const tile = (x, y, type, dir = 0, more = {}) => ({ x, y, type, dir, ...more });
const source = (x, y, label, dir = 0) => tile(x, y, 'source', dir, { label });
const sink = (x, y, label) => tile(x, y, 'sink', 0, { label });
const bp = cells => ({ format: 'rill/1', width: 8, height: 8, cells, seeds: [], meta: {} });
const unary = (type, p) => bp([source(1, 2, 'a'), tile(2, 2, type, 0, p === undefined ? {} : { p }), sink(3, 2, 'f'), sink(2, 3, 'r')]);
const binary = type => { const b = unary(type); b.cells.push(source(2, 1, 'b', 1)); return b; };
const values = (e, port) => e.outputs.filter(o => o.port === port).map(o => o.value);

test('exactly twelve material rules', () => { assert.equal(TYPES.length, 12); });

test('every spatial edge costs one tick, including zero', () => {
  const e = new Engine(bp([source(0, 0, 'in'), tile(1, 0, 'track'), sink(2, 0, 'out')]), { trace: true });
  e.schedule('in', 0, 0);
  e.step(); assert.equal(e.tick, 1); assert.deepEqual(e.outputs, []); assert.equal(e.flights[0].value, 0);
  e.step(); assert.deepEqual(e.outputs, []);
  e.step(); assert.deepEqual(e.outputs, [{ port: 'out', value: 0, tick: 2 }]);
  assert.equal(e.heat.get('1,0'), 1);
  assert.equal(e.idle(), true);
});

test('sources serialize simultaneous injections in FIFO order', () => {
  const e = new Engine(bp([source(0, 0, 'in'), sink(1, 0, 'out')]));
  [9, 0, 4].forEach(v => e.schedule('in', v));
  e.run(5); assert.deepEqual(e.outputs, [{ port: 'out', value: 9, tick: 1 }, { port: 'out', value: 0, tick: 2 }, { port: 'out', value: 4, tick: 3 }]);
});

test('fuse waits for skewed inputs and pairs each port FIFO', () => {
  const e = new Engine(binary('fuse'));
  e.schedule('a', 10, 0).schedule('a', 20, 1).schedule('b', 1, 9).schedule('b', 2, 11).run(15);
  assert.deepEqual(values(e, 'f'), [11, 22]); assert.equal(e.outputs[0].tick, 11); assert.deepEqual(e.faults, []);
});

test('blocked queues are quiescent but inspectable', () => {
  const e = new Engine(binary('hold')); e.schedule('a', 0).run(4);
  assert.equal(e.idle(), true); assert.equal(e.snapshot().waiting, 1); assert.deepEqual(e.inspect(2, 2).queues[2], [0]);
  e.schedule('b', 0, 4).run(3); assert.deepEqual(values(e, 'f'), [0]);
});

test('echo duplicates signals along two real spatial directions', () => {
  const e = new Engine(unary('echo')); e.schedule('a', 7).run(4);
  assert.deepEqual(values(e, 'f'), [7]); assert.deepEqual(values(e, 'r'), [7]);
});

test('sieve emits exact quotient and remainder including zero', () => {
  const e = new Engine(unary('sieve', 3)); [0, 1, 2, 3, 16].forEach((v, at) => e.schedule('a', v, at)); e.run(9);
  assert.deepEqual(values(e, 'f'), [0, 1, 2, 0, 1]); assert.deepEqual(values(e, 'r'), [0, 0, 0, 1, 5]);
});

test('clash exposes overlap and residual, never a built-in sorted pair', () => {
  const e = new Engine(binary('clash')); [[2, 8], [9, 3], [4, 4], [0, 5]].forEach(([a, b], at) => e.schedule('a', a, at).schedule('b', b, at)); e.run(8);
  assert.deepEqual(values(e, 'f'), [2, 3, 4, 0]); assert.deepEqual(values(e, 'r'), [6, 6, 0, 5]);
});

test('gate selects zero/nonzero control and consumes one control per datum', () => {
  const e = new Engine(binary('gate')); [[0, 0], [6, 1], [7, 2]].forEach(([a, b], at) => e.schedule('a', a, at).schedule('b', b, at + 3)); e.run(10);
  assert.deepEqual(values(e, 'f'), [0]); assert.deepEqual(values(e, 'r'), [6, 7]); assert.equal(e.snapshot().waiting, 0);
});

test('hold releases data on even a zero-valued trigger', () => {
  const e = new Engine(binary('hold')); e.schedule('a', 5).schedule('b', 0, 4).run(8);
  assert.deepEqual(e.outputs, [{ port: 'f', value: 5, tick: 6 }]);
});

test('delay is a pipeline, adding p ticks without serializing throughput', () => {
  const e = new Engine(unary('delay', 4)); [3, 2, 1].forEach((v, at) => e.schedule('a', v, at)); e.run(10);
  assert.deepEqual(e.outputs, [{ port: 'f', value: 3, tick: 6 }, { port: 'f', value: 2, tick: 7 }, { port: 'f', value: 1, tick: 8 }]);
});

test('stamp is a triggered fixed reservoir, not an autonomous clock', () => {
  const e = new Engine(unary('stamp', 12)); e.run(5); assert.equal(e.outputs.length, 0);
  e.schedule('a', 0, 5).run(4); assert.deepEqual(values(e, 'f'), [12]);
});

test('rotation changes local B/L/F/R consistently', () => {
  const b = bp([source(2, 1, 'a', 1), source(3, 2, 'b', 2), tile(2, 2, 'fuse', 1), sink(2, 3, 'out')]);
  const e = new Engine(b); e.schedule('a', 11).schedule('b', 4).run(4); assert.deepEqual(values(e, 'out'), [15]); assert.deepEqual(e.faults, []);
});

test('cross has independent simultaneous straight streams', () => {
  const b = bp([source(1, 2, 'h'), source(2, 1, 'v', 1), tile(2, 2, 'cross'), sink(3, 2, 'east'), sink(2, 3, 'south')]);
  const e = new Engine(b); e.schedule('h', 17).schedule('v', 23).run(4);
  assert.deepEqual(values(e, 'east'), [17]); assert.deepEqual(values(e, 'south'), [23]); assert.deepEqual(e.faults, []);
});

test('cell-array order cannot alter execution', () => {
  const b = binary('clash'); const reversed = { ...b, cells: [...b.cells].reverse() };
  const a = new Engine(b), c = new Engine(reversed);
  for (const e of [a, c]) e.schedule('a', 12).schedule('b', 3).run(5);
  assert.deepEqual(a.outputs, c.outputs); assert.deepEqual(a.snapshot(), c.snapshot());
});

test('metadata and algorithm-looking labels never affect results', () => {
  const b = binary('fuse'); b.meta = { machineId: 'sort', expected: [999], algorithm: 'cheat' };
  const a = new Engine(b), c = new Engine({ ...b, meta: {} });
  for (const e of [a, c]) e.schedule('a', 12).schedule('b', 7).run(5);
  assert.deepEqual(a.outputs, c.outputs); assert.deepEqual(values(a, 'f'), [19]);
});

test('engine owns immutable tile configuration after construction', () => {
  const b = unary('stamp', 4), e = new Engine(b); b.cells[1].p = 99;
  e.schedule('a', 1).run(4); assert.deepEqual(values(e, 'f'), [4]);
});

test('open channels fail explicitly and never teleport', () => {
  const e = new Engine(bp([source(0, 0, 'in'), sink(3, 0, 'out')])); e.schedule('in', 2).run(20);
  assert.equal(e.faults[0].code, 'OPEN_CHANNEL'); assert.equal(e.outputs.length, 0); assert.equal(e.tick, 0);
});

test('illegal ingress is a fault', () => {
  const e = new Engine(bp([source(2, 1, 'in', 1), tile(2, 2, 'sieve'), sink(3, 2, 'f'), sink(2, 3, 'r')])); e.schedule('in', 7).run(5);
  assert.equal(e.faults[0].code, 'ILLEGAL_INGRESS');
});

test('integer overflow never silently rounds', () => {
  const e = new Engine(binary('fuse')); e.schedule('a', Number.MAX_SAFE_INTEGER).schedule('b', 1).run(5);
  assert.equal(e.faults[0].code, 'NUMERIC_OVERFLOW'); assert.equal(e.outputs.length, 0);
});

test('queue overflow and total emission limit are explicit', () => {
  const e = new Engine(binary('hold'), { maxQueue: 1 }); e.schedule('a', 1, 0).schedule('a', 2, 1).run(5); assert.equal(e.faults[0].code, 'QUEUE_LIMIT');
  const c = new Engine(bp([source(0, 0, 'in'), tile(1, 0, 'track'), sink(2, 0, 'out')]), { maxEvents: 1 }); c.schedule('in', 1).run(5); assert.equal(c.faults[0].code, 'EVENT_LIMIT');
});

test('bad blueprint geometry, charges and clocks are rejected', () => {
  assert.throws(() => validateBlueprint(bp([tile(0, 0, 'track'), tile(0, 0, 'echo')])));
  assert.throws(() => validateBlueprint(unary('sieve', 1)));
  assert.throws(() => validateBlueprint(unary('delay', -1)));
  assert.throws(() => validateBlueprint({ ...bp([]), width: 999999 }));
  assert.throws(() => validateBlueprint(bp([source(0, 0, 'same'), sink(1, 0, 'same')])));
  const e = new Engine(unary('stamp', 1));
  assert.throws(() => e.schedule('no', 0)); assert.throws(() => e.schedule('a', -1)); assert.throws(() => e.schedule('a', 1.5));
  e.run(5); assert.throws(() => e.schedule('a', 1, 4));
});

test('seeds and external input use the same execution pathway', () => {
  const b = unary('stamp', 3); b.seeds = [{ port: 'a', value: 0, at: 2 }];
  const e = new Engine(b); e.run(7); assert.deepEqual(e.outputs, [{ port: 'f', value: 3, tick: 4 }]);
});

test('compact blueprint code is Unicode-safe and checksummed', () => {
  const b = binary('fuse'); b.meta = { title: '滴流机 🫧' }; b.seeds = [{ port: 'a', value: 4, at: 0 }];
  const code = encodeBlueprint(b), c = decodeBlueprint(code); assert.deepEqual(c, b);
  assert.ok(code.startsWith('RILL1:')); assert.throws(() => decodeBlueprint(code.slice(0, -1) + (code.endsWith('a') ? 'b' : 'a')));
  assert.throws(() => decodeBlueprint('not a program')); assert.throws(() => decodeBlueprint('RILL1:' + 'A'.repeat(6_000_000)));
});

test('metrics distinguish occupied tiles from bounding rectangle', () => {
  const m = metrics(bp([source(0, 0, 'in'), tile(1, 0, 'track'), sink(3, 2, 'out')]));
  assert.equal(m.occupied, 3); assert.equal(m.area, 3); assert.equal(m.boundingArea, 12); assert.equal(m.tracks, 1);
});
