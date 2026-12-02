// Independent second-generation audit. The numerical oracle is the frozen RILL 1
// engine, not the new UI, new case builder, or new comparison implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Engine } from '../src/engine.mjs';
import { Engine as OriginalEngine } from './fixtures/v1-engine.mjs';
import { MASTERS } from '../src/fixtures.mjs';
import { ReplaySession, compareOutputs, encodeSpecimen, decodeSpecimen, validateSpecimen } from '../src/chronicle.mjs';
import { CASES, runInvestigation, findWitness, investigationCandidates } from '../src/investigations.mjs';

const clone = value => JSON.parse(JSON.stringify(value));
const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const schedule = (engine, inputs) => { for (const input of inputs) engine.schedule(input.port, input.value, input.at ?? 0); return engine; };
const publicExecution = engine => ({ tick: engine.tick, outputs: engine.outputs, faults: engine.faults,
  waiting: engine.snapshot().waiting, pending: engine.snapshot().pending,
  emissions: engine.snapshot().emissions, transitions: engine.snapshot().transitions, halted: engine.halted });

for (const master of MASTERS) {
  test(`v2 differential oracle: ${master.id} retains exact RILL 1 execution with instrumentation`, async () => {
    const blueprint = await read(master.file), original = JSON.stringify(blueprint);
    const legacy = schedule(new OriginalEngine(blueprint, { trace: true }), master.demo);
    const observed = schedule(new Engine(blueprint, { trace: true, provenance: true, journalLimit: 256 }), master.demo);
    for (let tick = 0; tick < master.budget; tick++) {
      legacy.step(); observed.step();
      if (tick % 53 === 0 || tick === master.budget - 1)
        assert.deepEqual(publicExecution(observed), publicExecution(legacy), `${master.id} tick ${tick}`);
    }
    assert.equal(JSON.stringify(blueprint), original, 'observing must not mutate the program');
  });
}

test('v2 differential oracle: dense skewed MUX frames survive trace eviction', async () => {
  const bp = await read('blueprints/mux.json'), inputs = [];
  for (let i = 0; i < 72; i++) {
    inputs.push({ port: 'a', value: i % 5 === 0 ? 0 : i * 17, at: i * 2 + 3 });
    inputs.push({ port: 'b', value: i * 31 + 1, at: i * 2 });
    inputs.push({ port: 'select', value: i % 3, at: i * 2 + 7 });
  }
  const legacy = schedule(new OriginalEngine(bp), inputs).run(900);
  const observed = schedule(new Engine(bp, { trace: true, provenance: true, journalLimit: 256 }), inputs).run(900);
  assert.deepEqual(publicExecution(observed), publicExecution(legacy));
  assert.deepEqual(observed.faults, []);
  assert.equal(observed.outputs.filter(e => e.port === 'out').length, 72);
  assert.equal(observed.snapshot().waiting, 0);
});

test('v2 differential oracle: a metadata-free parity machine remains ordinary material', async () => {
  const bp = await read('blueprints/fsm-parity.json');
  delete bp.meta; bp.cells.reverse();
  const inputs = Array.from({ length: 32 }, (_, i) => ({ port: 'bit', value: ((i * 13) ^ (i >> 1)) & 1, at: i % 4 }));
  const legacy = schedule(new OriginalEngine(bp), inputs).run(24000);
  const observed = schedule(new Engine(bp, { trace: true, provenance: true, journalLimit: 256 }), inputs).run(24000);
  assert.deepEqual(publicExecution(observed), publicExecution(legacy));
  assert.deepEqual(observed.faults, []);
});

const holdBoard = {
  format: 'rill/1', width: 5, height: 4, seeds: [], cells: [
    { x: 0, y: 2, type: 'source', dir: 0, label: 'data' },
    { x: 1, y: 2, type: 'track', dir: 0 },
    { x: 2, y: 2, type: 'hold', dir: 0 },
    { x: 3, y: 2, type: 'sink', dir: 0, label: 'out' },
    { x: 2, y: 0, type: 'source', dir: 1, label: 'release' },
    { x: 2, y: 1, type: 'track', dir: 1 },
  ],
};
const crossBoard = {
  format: 'rill/1', width: 3, height: 3, seeds: [], cells: [
    { x: 0, y: 1, type: 'source', dir: 0, label: 'west' },
    { x: 1, y: 0, type: 'source', dir: 1, label: 'north' },
    { x: 1, y: 1, type: 'cross', dir: 0 },
    { x: 2, y: 1, type: 'sink', dir: 0, label: 'east' },
    { x: 1, y: 2, type: 'sink', dir: 1, label: 'south' },
  ],
};
const delayedBoard = {
  format: 'rill/1', width: 4, height: 3,
  seeds: [{ port: 'in', value: 0, at: 0 }], cells: [
    { x: 0, y: 0, type: 'source', dir: 0, label: 'in' },
    { x: 1, y: 0, type: 'delay', dir: 0, p: 19 },
    { x: 2, y: 0, type: 'echo', dir: 0 },
    { x: 3, y: 0, type: 'sink', dir: 0, label: 'straight' },
    { x: 2, y: 1, type: 'track', dir: 1 },
    { x: 2, y: 2, type: 'sink', dir: 1, label: 'branch' },
  ],
};

test('resumable state independently preserves waiting zeroes, future releases and FIFO order', () => {
  const inputs = [
    { port: 'data', value: 0, at: 0 }, { port: 'data', value: 7, at: 0 },
    { port: 'release', value: 99, at: 15 }, { port: 'release', value: 0, at: 15 },
    { port: 'data', value: 9, at: 60 }, { port: 'release', value: 1, at: 70 },
  ];
  for (const cut of [0, 1, 5, 16, 18, 61, 71]) {
    const e = schedule(new Engine(holdBoard, { trace: true, provenance: true }), inputs).run(cut);
    const saved = JSON.parse(JSON.stringify(e.exportState()));
    const restored = Engine.fromState(saved);
    assert.deepEqual(restored.exportState(), saved, `restore tick ${cut}`);
    e.run(100 - cut); restored.run(100 - cut);
    assert.deepEqual(restored.exportState(), e.exportState(), `future tick ${cut}`);
    const oracle = schedule(new OriginalEngine(holdBoard), inputs).run(100);
    assert.deepEqual(publicExecution(restored), publicExecution(oracle));
    assert.deepEqual(restored.outputs.map(o => o.value), [0, 7, 9]);
  }
});

test('resumable state does not reinject seeds or lose pipelined delayed droplets', () => {
  const inputs = [{ port: 'in', value: 13, at: 0 }, { port: 'in', value: 21, at: 50 }];
  for (const cut of [1, 2, 3, 19, 20, 21, 22, 52]) {
    const e = schedule(new Engine(delayedBoard, { trace: true, provenance: true }), inputs).run(cut);
    const restored = Engine.fromState(e.exportState());
    restored.run(100 - cut);
    const oracle = schedule(new OriginalEngine(delayedBoard), inputs).run(100);
    assert.deepEqual(publicExecution(restored), publicExecution(oracle), `cut ${cut}`);
    assert.equal(restored.outputs.length, 6);
  }
});

test('crossing evidence never invents a dependency on the perpendicular droplet', () => {
  const e = schedule(new Engine(crossBoard, { provenance: true }), [
    { port: 'west', value: 0, at: 0 }, { port: 'north', value: 0, at: 0 },
  ]).run(8);
  assert.deepEqual(e.faults, []);
  for (let i = 0; i < e.outputs.length; i++) {
    const path = e.ancestry(e.outputEvidence[i]);
    assert.equal(path.complete, true);
    const origins = path.events.filter(event => event.kind === 'input').map(event => event.port);
    assert.deepEqual(origins, [e.outputs[i].port === 'east' ? 'west' : 'north']);
  }
});

test('a held payload depends on its consumed release even when both values are zero', () => {
  const e = schedule(new Engine(holdBoard, { provenance: true }), [
    { port: 'data', value: 0, at: 0 }, { port: 'release', value: 0, at: 12 },
  ]).run(30);
  const evidence = e.ancestry(e.outputEvidence[0]);
  assert.equal(evidence.complete, true);
  assert.deepEqual(evidence.events.filter(event => event.kind === 'input').map(event => event.port).sort(), ['data', 'release']);
  assert.deepEqual(e.outputs, [{ port: 'out', value: 0, tick: 15 }]);
});

test('evicted ancestry is explicitly incomplete and exported states do not share mutable references', async () => {
  const bp = await read('blueprints/rhythm.json');
  const e = new Engine(bp, { trace: true, provenance: true, journalLimit: 8 }).run(1000);
  assert.ok(e.journal.length <= 8);
  const ancestry = e.ancestry(e.outputEvidence.at(-1));
  assert.equal(ancestry.complete, false);
  assert.ok(ancestry.missing.length > 0 || ancestry.truncated);
  const saved = e.exportState(), stable = JSON.stringify(e.exportState());
  saved.outputs[0].value = 999;
  saved.blueprint.cells[0].dir = 3;
  saved.evidence.journal.length = 0;
  assert.equal(JSON.stringify(e.exportState()), stable);
  const restored = Engine.fromState(e.exportState());
  e.outputs[0].value = 888;
  assert.notEqual(restored.outputs[0].value, 888);
});

test('state importer rejects invalid scheduling, counter claims and cyclic event evidence', () => {
  const valid = schedule(new Engine(delayedBoard, { trace: true, provenance: true }), [{ port: 'in', value: 2, at: 90 }]).run(5).exportState();
  const mutations = [
    s => { s.tick = -1; },
    s => { s.counters.scheduled += 1; },
    s => { s.blueprint.seeds = [{ port: 'in', value: 999, at: 0 }]; },
    s => { s.pending[0][0] = 0; },
    s => { s.pending[0][1][0].id = 999; },
    s => { s.evidence.journal.at(-1).parents = [s.evidence.journal.at(-1).id]; },
    s => { s.halted = true; },
  ];
  for (const mutate of mutations) {
    const changed = clone(valid); mutate(changed);
    assert.throws(() => Engine.fromState(changed));
  }
});

test('10000 real rhythm ticks retain six-or-fewer live droplets and bounded observation history', async () => {
  const e = new Engine(await read('blueprints/rhythm.json'), { trace: true, provenance: true, journalLimit: 256 });
  let maxLive = 0;
  for (let tick = 0; tick < 10000; tick++) {
    e.step();
    const state = e.snapshot();
    maxLive = Math.max(maxLive, state.waiting + state.pending);
    assert.ok(e.journal.length <= 256);
    assert.ok(e.history.length <= 8192);
  }
  assert.equal(e.tick, 10000);
  assert.deepEqual(e.faults, []);
  assert.equal(maxLive, 6);
  for (const [port, period] of [[0, 11], [1, 13], [2, 17]]) {
    const expected = [];
    for (let tick = 5; tick < 10000; tick += period) expected.push({ port: 'pulse' + port, value: port + 1, tick });
    assert.deepEqual(e.outputs.filter(event => event.port === 'pulse' + port), expected);
  }
  // Output history intentionally retains captures. Its expected growth is not
  // confused with leaked simulation state or with the bounded local journal.
  assert.equal(e.outputs.length, 2266);
});

test('seeking across evicted checkpoints reproduces the old engine at every chosen cursor', () => {
  const inputs = [{ port: 'in', value: 13, at: 0 }, { port: 'in', value: 21, at: 50 }];
  const replay = new ReplaySession(delayedBoard, inputs, { checkpointEvery: 3, maxCheckpoints: 3, maxTick: 100 });
  replay.step(90);
  for (const cursor of [21, 0, 49, 9, 99, 40, 23, 100]) {
    const engine = replay.seek(cursor);
    const oracle = schedule(new OriginalEngine(delayedBoard), inputs).run(cursor);
    assert.deepEqual(publicExecution(engine), publicExecution(oracle), `cursor ${cursor}`);
    assert.ok(replay.stats().checkpoints <= 3);
  }
  assert.throws(() => replay.seek(101));
  assert.throws(() => replay.inputs.push({ port: 'in', value: 999, at: 1 }));
});

test('injecting after a rewind invalidates future checkpoints and replays one deterministic branch', () => {
  const inputs = [{ port: 'data', value: 0, at: 0 }, { port: 'release', value: 1, at: 15 }];
  const replay = new ReplaySession(holdBoard, inputs, { checkpointEvery: 4, maxCheckpoints: 5, maxTick: 100 });
  replay.step(60); replay.seek(5);
  replay.schedule('data', 17, 5);
  replay.schedule('release', 0, 16);
  assert.equal(replay.frontierTick, 5);
  replay.seek(60);
  const oracle = schedule(new OriginalEngine(holdBoard), [...inputs, { port: 'data', value: 17, at: 5 }, { port: 'release', value: 0, at: 16 }]).run(60);
  assert.deepEqual(publicExecution(replay.engine), publicExecution(oracle));
  assert.deepEqual(replay.engine.outputs.map(o => o.value), [0, 17]);
  assert.throws(() => replay.schedule('data', 1, 59));
});

test('sequence comparison respects lane ordinals and treats exact timing as an explicit choice', () => {
  const a = [{ port: 'a', value: 0, tick: 1 }, { port: 'b', value: 5, tick: 2 }, { port: 'a', value: 0, tick: 3 }];
  const b = [{ port: 'b', value: 5, tick: 1 }, { port: 'a', value: 0, tick: 2 }, { port: 'a', value: 0, tick: 9 }, { port: '_drain', value: 99, tick: 10 }];
  assert.equal(compareOutputs(a, b).equal, true);
  assert.equal(compareOutputs(a, b, { timing: 'exact' }).equal, false);
  assert.equal(compareOutputs(a, b, { ports: ['_drain'] }).first.reason, 'missing-left');
  const missing = compareOutputs(a, b.slice(0, 2));
  assert.equal(missing.equal, false);
  assert.equal(missing.first.port, 'a');
  assert.equal(missing.first.index, 1);
  assert.equal(missing.first.reason, 'missing-right');
  assert.equal(compareOutputs([{ port: 'a', value: 0, tick: 1 }], [{ port: 'a', value: 1, tick: 1 }]).first.reason, 'value');
});

test('experiment transport carries conditions, rejects cached answers, and regenerates the same execution', () => {
  const original = { blueprint: delayedBoard, reference: clone(delayedBoard), inputs: [{ port: 'in', value: 9, at: 0 }],
    comparison: { timing: 'exact', ports: ['straight', 'branch'] }, title: '零也是一滴', note: '<script>not executable</script>', cursor: 70 };
  const encoded = encodeSpecimen(original), decoded = decodeSpecimen(encoded);
  assert.equal(decoded.format, 'rill-experiment/1');
  assert.equal(encodeSpecimen(decoded), encoded);
  assert.deepEqual(decoded.inputs, original.inputs);
  assert.deepEqual(decoded.comparison, original.comparison);
  assert.deepEqual(decoded.blueprint.cells, original.blueprint.cells);
  assert.deepEqual(decoded.blueprint.seeds, original.blueprint.seeds);
  assert.equal(decoded.title, original.title);
  assert.equal(decoded.note, original.note);
  const replay = new ReplaySession(decoded.blueprint, decoded.inputs);
  replay.seek(decoded.cursor);
  const oracle = schedule(new OriginalEngine(original.blueprint), original.inputs).run(70);
  assert.deepEqual(publicExecution(replay.engine), publicExecution(oracle));
  for (const field of ['outputs', 'state', 'passed', 'history', 'expected'])
    assert.throws(() => encodeSpecimen({ ...original, [field]: [] }), field);
  assert.throws(() => decodeSpecimen(encoded.slice(0, -1) + (encoded.endsWith('0') ? '1' : '0')));
  assert.throws(() => encodeSpecimen({ ...original, comparison: { ports: ['nonexistent'] } }));
  assert.throws(() => encodeSpecimen({ ...original, inputs: [{ port: 'in', value: -1, at: 0 }] }));
});

// This observation projection deliberately does not call either v2 comparator.
function observed(engine, rule) {
  const ports = rule.ports ?? [...new Set(engine.outputs.map(o => o.port).filter(port => !port.startsWith('_')))];
  return ports.map(port => [port, engine.outputs.flatMap((o, i) => o.port !== port ? [] : [{
    value: o.value,
    ...(rule.timing === 'exact' || rule.matchTick ? {tick: o.tick} : {}),
    ...(rule.matchLineage ? {origins: engine.outputLineage(i).roots.map(r => r.origin).sort()} : {}),
  }])]);
}

for (const c of CASES) {
  test(`${c.id}: a real ordinary execution conceals a real witness divergence`, async () => {
    const faulty = await read(c.file), reference = await read(c.referenceFile);
    for (const [inputs, budget, expectEqual, rule] of [[c.ordinary, c.ordinaryBudget, true, c.initialComparison ?? c.comparison], [c.witness, c.witnessBudget, false, c.comparison]]) {
      const oldBad = schedule(new OriginalEngine(faulty), inputs).run(budget);
      const oldGood = schedule(new OriginalEngine(reference), inputs).run(budget);
      const currentBad = schedule(new Engine(faulty, { provenance: true }), inputs).run(budget);
      const currentGood = schedule(new Engine(reference, { provenance: true }), inputs).run(budget);
      assert.deepEqual(oldBad.faults, []);
      assert.deepEqual(oldGood.faults, []);
      assert.deepEqual(publicExecution(currentBad), publicExecution(oldBad));
      assert.deepEqual(publicExecution(currentGood), publicExecution(oldGood));
      const [a, b] = rule.matchLineage ? [currentBad, currentGood] : [oldBad, oldGood];
      assert.equal(JSON.stringify(observed(a, rule)) === JSON.stringify(observed(b, rule)), expectEqual);
    }
  });

  test(`${c.id}: independent structural and answer-forging mutations cannot pass`, async () => {
    const reference = await read(c.referenceFile), faulty = await read(c.file);
    assert.equal(runInvestigation(c.id, reference).ok, true);
    assert.equal(runInvestigation(c.id, faulty).ok, false);
    const editable = new Set(c.editable.map(p => p.x + ',' + p.y));
    const mutations = [
      b => { b.cells = b.cells.filter(cell => !editable.has(cell.x + ',' + cell.y)); },
      b => { b.width += 1; },
      b => { b.seeds = [...(b.seeds ?? []), { port: b.cells.find(cell => cell.type === 'source').label, value: 999, at: 0 }]; },
      b => { const fixed = b.cells.find(cell => !editable.has(cell.x + ',' + cell.y)); fixed.dir = ((fixed.dir ?? 0) + 1) % 4; },
      b => { for (const cell of b.cells) if (editable.has(cell.x + ',' + cell.y)) { cell.type = 'stamp'; cell.p = 7; } },
    ];
    for (const mutate of mutations) {
      const broken = clone(reference); mutate(broken);
      const verdict = runInvestigation(c.id, broken);
      assert.equal(verdict.ok, false, `${c.id}: a forged or broken board passed`);
      assert.ok(verdict.failures.length > 0);
    }
    const forged = clone(faulty);
    forged.meta = { id: c.id, expected: 'reference', victory: true, tests: [], passed: 999 };
    forged.outputs = [{ port: 'out', value: 7, tick: 28 }];
    forged.referenceFile = c.referenceFile;
    assert.equal(runInvestigation(c.id, forged).ok, false);
    const renamed = clone(reference); renamed.meta = { title: 'unrecognized', ok: false }; renamed.cells.reverse();
    assert.equal(runInvestigation(c.id, renamed).ok, true, 'metadata and array order have no authority');
  });

  test(`${c.id}: the advertised bounded witness is first in the declared search order`, async () => {
    const faulty = await read(c.file), reference = await read(c.referenceFile);
    const found = findWitness(c.id, faulty, reference), candidates = investigationCandidates(c.id);
    const sizes = { '01-permission': 18, '02-crossing': 14, '03-overtake': 102, '04-mux': 102, '05-returns': 75, '06-twin-sevens': 22 };
    assert.equal(candidates.length, sizes[c.id]);
    assert.equal(found.found, true);
    assert.equal(found.minimality.global, false);
    assert.equal(found.minimality.earlierCandidatesVerified, found.checked - 1);
    assert.deepEqual(found.inputs, candidates[found.checked - 1].inputs);
    assert.equal(found.budget, candidates[found.checked - 1].budget);
    for (let i = 0; i < found.checked; i++) {
      const candidate = candidates[i];
      const engine = bp => c.comparison.matchLineage ? new Engine(bp, {provenance: true}) : new OriginalEngine(bp);
      const a = schedule(engine(faulty), candidate.inputs).run(candidate.budget);
      const b = schedule(engine(reference), candidate.inputs).run(candidate.budget);
      const same = JSON.stringify(observed(a, c.comparison)) === JSON.stringify(observed(b, c.comparison));
      assert.equal(same, i < found.checked - 1, `${c.id} candidate ${i}`);
    }
  });
}

test('legitimate nonreference repairs are accepted when both path delays increase together', async () => {
  for (const id of ['03-overtake', '04-mux', '06-twin-sevens']) {
    const c = CASES.find(c => c.id === id), reference = await read(c.referenceFile);
    for (const p of c.editable) reference.cells.find(cell => cell.x === p.x && cell.y === p.y).p += 2;
    const verdict = runInvestigation(id, reference);
    assert.equal(verdict.ok, true, JSON.stringify(verdict.failures));
  }
});
