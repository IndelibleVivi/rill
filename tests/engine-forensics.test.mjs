import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine.mjs';

const board = (width, height, cells, seeds = []) => ({ format: 'rill/1', width, height, cells, seeds });
const tile = (x, y, type, dir = 0, options = {}) => ({ x, y, type, dir, ...options });
const source = (x, y, dir, label) => tile(x, y, 'source', dir, { label });
const sink = (x, y) => tile(x, y, 'sink', 0, { label: 'out' });
const observe = bp => new Engine(bp, { provenance: true, journalLimit: 8 });
const resume = engine => Engine.fromState(JSON.parse(JSON.stringify(engine.exportState())));

test('physical source roots record FIFO emission time separately from queued input time', () => {
  const engine = observe(board(2, 1, [source(0, 0, 0, 'in'), sink(1, 0)]));
  engine.schedule('in', 9, 0).schedule('in', 0, 0).step();
  const replayed = resume(engine).run(3);
  engine.run(3);
  assert.deepEqual(engine.exportState(), replayed.exportState());
  assert.deepEqual(engine.outputLineage(1), {
    complete: true, roots: [{ origin: 'in#1', port: 'in', x: 0, y: 0, tick: 1, value: 0 }]
  });
  const path = engine.ancestry(engine.outputEvidence[1]);
  assert.equal(path.events.find(event => event.kind === 'input').tick, 0);
});

test('cyclic emissions retain physical roots across journal eviction and replay', () => {
  const engine = observe(board(4, 3, [
    source(0, 0, 0, 'seed'), tile(1, 0, 'track', 1), tile(1, 1, 'track'),
    tile(2, 1, 'echo'), tile(3, 1, 'track', 3), tile(3, 0, 'track', 2), tile(2, 0, 'track', 2),
    sink(2, 2)
  ], [{ port: 'seed', value: 7 }])).run(1001);
  const replayed = resume(engine).run(1200);
  engine.run(1200);
  const index = engine.outputs.length - 1;
  assert.ok(index > 300);
  assert.equal(engine.ancestry(engine.outputEvidence[index]).complete, false);
  assert.deepEqual(engine.outputLineage(index), {
    complete: true, roots: [{ origin: 'seed#0', port: 'seed', x: 0, y: 0, tick: 0, value: 7 }]
  });
  assert.deepEqual(engine.outputLineage(0), engine.outputLineage(index));
  assert.equal(engine.exportState().evidence.roots.length, 1);
  assert.deepEqual(replayed.exportState(), engine.exportState());
  assert.deepEqual(engine.quiescence(), { quiescent: false, starved: false, blockedCells: [] });
});

test('pending sources and delay releases keep a hold from being classified as starved', () => {
  const engine = observe(board(3, 3, [
    source(1, 0, 1, 'permit'), tile(1, 1, 'delay', 1, { p: 40 }),
    source(0, 2, 0, 'data'), tile(1, 2, 'hold'), sink(2, 2)
  ], [{ port: 'data', value: 0 }])).run(3);
  assert.deepEqual(engine.quiescence(), {
    quiescent: true, starved: true, blockedCells: [{ x: 1, y: 2, type: 'hold', waitingSides: [2], missingSides: [3] }]
  });
  engine.schedule('permit', 0, 5);
  assert.equal(engine.quiescence().quiescent, false);
  engine.run(5);
  assert.equal(engine.quiescence().quiescent, false);
  const replayed = resume(engine).run(45);
  assert.deepEqual(replayed.quiescence(), { quiescent: true, starved: false, blockedCells: [] });
  assert.deepEqual(replayed.outputLineage(0).roots.map(root => root.origin), ['data#0', 'permit#0']);
});

test('rotating two contenders reverses physical FIFO order and arbitration evidence', () => {
  const cells = [source(1, 0, 1, 'a'), source(0, 1, 0, 'b'), sink(1, 1)];
  const rotate = cell => ({ ...cell, x: 1 - cell.y, y: cell.x, dir: (cell.dir + 1) & 3 });
  const seeds = [{ port: 'b', value: 2 }, { port: 'a', value: 1 }];
  for (const [index, layout] of [cells, cells.map(rotate)].entries()) {
    const comparator = observe(board(2, 2, layout, seeds)).step();
    const engine = resume(comparator).run(3);
    comparator.run(3);
    const expected = index === 0 ? [1, 2] : [2, 1];
    assert.deepEqual(engine.outputs.map(out => out.value), expected);
    const [{ tick, x, y, arrivals }] = engine.arbitrations;
    assert.deepEqual({ tick, x, y }, { tick: 1, x: layout[2].x, y: layout[2].y });
    assert.deepEqual(arrivals.map(arrival => [arrival.x, arrival.y, arrival.value]),
      expected.map(value => [layout[value - 1].x, layout[value - 1].y, value]));
    assert.ok(arrivals[0].seq < arrivals[1].seq);
    assert.deepEqual(resume(engine).exportState(), comparator.exportState());
  }
});

test('the per-packet root cap propagates unknown through subsequent captures', () => {
  const cells = [source(0, 1, 0, 'start')];
  const seeds = [{ port: 'start', value: 0 }];
  for (let x = 1; x <= 32; x++) {
    const port = `input${x}`;
    cells.push(source(x, 0, 1, port), tile(x, 1, 'fuse'));
    seeds.push({ port, value: 1 });
  }
  cells.push(sink(33, 1));
  const engine = observe(board(34, 2, cells, seeds)).run(33);
  const replayed = resume(engine).run(2);
  assert.deepEqual(replayed.outputs, [{ port: 'out', tick: 33, value: 32 }]);
  assert.deepEqual(replayed.outputLineage(0), { complete: false, roots: [] });
  assert.deepEqual(resume(replayed).outputLineage(0), { complete: false, roots: [] });
});

test('state restoration rejects forged roots, references and arbitration ordering', () => {
  const engine = observe(board(2, 2, [source(1, 0, 1, 'a'), source(0, 1, 0, 'b'), sink(1, 1)], [
    { port: 'a', value: 1 }, { port: 'b', value: 2 }
  ])).run(4);
  for (const mutate of [
    s => { s.evidence.roots[0].tick = s.tick; },
    s => { s.evidence.roots[0].origin = 'a#99'; },
    s => { s.evidence.outputRoots[0] = [42]; },
    s => { s.evidence.arbitrations[0].arrivals.reverse(); }
  ]) {
    const state = engine.exportState();
    mutate(state);
    assert.throws(() => Engine.fromState(state), /RILL state/);
  }
});

test('arbitration eviction is explicit and legacy snapshots restore with unknown capture roots', () => {
  const engine = observe(board(2, 2, [source(1, 0, 1, 'a'), source(0, 1, 0, 'b'), sink(1, 1)]));
  for (let i = 0; i < 12; i++) engine.schedule('a', i, i).schedule('b', i, i);
  engine.run(30);
  assert.ok(engine.arbitrations.length <= 8);
  assert.equal(engine.arbitrations.length + engine.arbitrationsDropped, 12);
  assert.deepEqual(resume(engine).arbitrations, engine.arbitrations);
  const legacy = engine.exportState();
  for (const name of ['roots', 'outputRoots', 'arbitrations', 'arbitrationsDropped']) delete legacy.evidence[name];
  const restored = Engine.fromState(legacy);
  assert.deepEqual(restored.outputs, engine.outputs);
  assert.deepEqual(restored.outputLineage(0), { complete: false, roots: [] });
});

test('a fault is distinct from either a quiescent drain or starvation', () => {
  const engine = observe(board(1, 1, [source(0, 0, 0, 'in')], [{ port: 'in', value: 1 }])).run(1);
  assert.equal(engine.idle(), true);
  assert.equal(engine.faults[0].code, 'OPEN_CHANNEL');
  assert.deepEqual(engine.quiescence(), { quiescent: false, starved: false, blockedCells: [] });
});

test('quiescence records the last physical work tick even after an idle horizon or replay', () => {
  const engine = observe(board(3, 3, [
    source(0, 0, 0, 'in'), tile(1, 0, 'echo'), sink(2, 0),
    tile(1, 1, 'delay', 1, { p: 9 }), tile(1, 2, 'hold', 1)
  ]));
  assert.equal(engine.quiescentSince, 0);
  engine.schedule('in', 1, 0).run(3);
  assert.deepEqual(engine.outputs, [{ port: 'out', value: 1, tick: 2 }]);
  assert.equal(engine.quiescentSince, null);
  const replayed = resume(engine).run(9);
  assert.equal(replayed.tick, 12);
  assert.equal(replayed.quiescentSince, null);
  replayed.step();
  assert.equal(replayed.quiescence().starved, true);
  assert.equal(replayed.quiescentSince, 12);
  const terminal = resume(replayed).run(40);
  assert.equal(terminal.quiescentSince, 12);

  const legacy = terminal.exportState();
  delete legacy.quiescentSince;
  assert.equal(Engine.fromState(legacy).run(1).quiescentSince, null);
  const malformed = terminal.exportState();
  malformed.quiescentSince = 1;
  assert.throws(() => Engine.fromState(malformed), /invalid quiescence onset/);

  terminal.schedule('in', 2, terminal.tick);
  assert.equal(terminal.quiescentSince, null);
  const pending = terminal.exportState();
  pending.quiescentSince = 12;
  assert.throws(() => Engine.fromState(pending), /invalid quiescence onset/);
  terminal.run(20);
  assert.equal(terminal.quiescentSince, 65);
});
