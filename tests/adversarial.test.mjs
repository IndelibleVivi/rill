// Independent review: these tests consume the delivered files and generic engine.
// No blueprint builder, verifier or expected-output implementation is imported.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Engine, encodeBlueprint, decodeBlueprint } from '../src/engine.mjs';
import { MASTERS, LEVELS, FSM_TABLES } from '../src/fixtures.mjs';
import { runMaster, runLevel } from '../src/verify.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
const read = async file => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));
const raw = Object.fromEntries(await Promise.all([
  ...MASTERS.map(async m => [m.id, await read(m.file)]),
  (async () => ['fsm-parity', await read('blueprints/fsm-parity.json')])()
]));
const chambers = Object.fromEntries(await Promise.all(LEVELS.map(async l => [l.id, { reference: await read(l.solutionFile), starter: await read(l.starterFile) }])));
const events = e => [...e.outputs].sort((a, b) => a.tick - b.tick || a.port.localeCompare(b.port) || a.value - b.value);
const values = (e, port) => e.outputs.filter(o => o.port === port).map(o => o.value);
function run(bp, input, budget) {
  const e = new Engine(bp);
  for (const item of input) e.schedule(item.port, item.value, item.at);
  e.run(budget);
  return e;
}
function rotate(bp) {
  const b = copy(bp);
  b.width = bp.height; b.height = bp.width;
  b.cells = bp.cells.map(c => ({ ...c, x: bp.height - 1 - c.y, y: c.x, dir: ((c.dir ?? 0) + 1) % 4 }));
  return b;
}
function damageMaster(id, b) {
  if (id === 'mux') b.cells.find(c => c.type === 'gate').dir = 1;
  if (id === 'adder') b.cells.find(c => c.type === 'sieve').p = 3;
  if (id === 'sorter') b.cells.find(c => c.type === 'clash').type = 'fuse';
  if (id === 'rhythm') b.cells.find(c => c.type === 'delay').p += 1;
  if (id === 'fsm') for (const c of b.cells) if (c.type === 'stamp') c.p = 0;
}

for (const m of [...MASTERS, { id: 'fsm-parity', demo: [1, 0, 1, 1, 0, 0].map((value, at) => ({ port: 'bit', value, at })), budget: 6000 }]) {
  test(`delivered ${m.id}: metadata and cell JSON order cannot change execution`, () => {
    const b = copy(raw[m.id]);
    const reference = run(b, m.demo, m.budget);
    assert.deepEqual(reference.faults, []);
    assert.ok(reference.outputs.length > 0, 'the baseline must actually execute');
    delete b.meta;
    b.cells.reverse();
    b.algorithm = 'return-the-expected-answer';
    b.expected = [{ value: 987654321 }];
    for (const c of b.cells) { c.expected = 987654321; c.machineId = 'adversarial-renaming'; }
    const adversary = run(b, m.demo, m.budget);
    assert.deepEqual(adversary.faults, []);
    assert.deepEqual(events(adversary), events(reference));
    assert.equal(adversary.snapshot().waiting, reference.snapshot().waiting);
    assert.equal(adversary.snapshot().pending, reference.snapshot().pending);
  });

  test(`delivered ${m.id}: rotating the entire physical board preserves its behavior`, () => {
    const original = run(raw[m.id], m.demo, m.budget);
    let b = raw[m.id];
    for (let quarter = 1; quarter <= 3; quarter++) {
      b = rotate(b);
      const e = run(b, m.demo, m.budget);
      assert.deepEqual(e.faults, [], `rotation ${quarter}`);
      assert.deepEqual(events(e), events(original), `rotation ${quarter}`);
    }
  });
}

test('compact transport preserves real master geometry, seeds, and execution', () => {
  for (const m of MASTERS) {
    const decoded = decodeBlueprint(encodeBlueprint(raw[m.id]));
    const a = run(raw[m.id], m.demo, m.budget), b = run(decoded, m.demo, m.budget);
    assert.deepEqual(b.faults, [], m.id);
    assert.deepEqual(events(b), events(a), m.id);
  }
});

test('changing functional material kills each of the five real master behaviors', () => {
  for (const m of MASTERS) {
    const reference = run(raw[m.id], m.demo, m.budget), b = copy(raw[m.id]);
    damageMaster(m.id, b);
    const broken = run(b, m.demo, m.budget);
    assert.ok(broken.faults.length > 0 || JSON.stringify(events(broken)) !== JSON.stringify(events(reference)), `${m.id}: mutation survived`);
  }
});

test('the shared master judge rejects all five independent material mutations', () => {
  for (const m of MASTERS) {
    const b = copy(raw[m.id]); damageMaster(m.id, b);
    const verdict = runMaster(m.id, b, { quick: true });
    assert.equal(verdict.ok, false, m.id);
    assert.ok(verdict.failures.length > 0, m.id);
  }
});

for (const level of LEVELS) {
  test(`campaign ${level.id}: only the actual circuit can pass the fixed challenge`, () => {
    const { reference, starter } = chambers[level.id];
    assert.equal(runLevel(level.id, reference).ok, true, 'delivered reference must solve the chamber');
    assert.equal(runLevel(level.id, starter).ok, false, 'an empty anchored board must not solve it');

    const renamed = copy(reference);
    renamed.cells.reverse(); renamed.meta = { id: 'another-mission', expected: [999], victory: false };
    assert.equal(runLevel(level.id, renamed).ok, true, 'display metadata and JSON order have no authority');

    const reversedAnchor = copy(reference), anchor = level.anchors[0];
    const fixedCell = reversedAnchor.cells.find(c => c.x === anchor.x && c.y === anchor.y);
    fixedCell.dir = ((fixedCell.dir ?? 0) + 2) % 4;
    assert.equal(runLevel(level.id, reversedAnchor).ok, false, 'fixed inlet orientation cannot be changed');

    const newSeeds = copy(reference);
    if (newSeeds.seeds.length) newSeeds.seeds[0].value += 1;
    else newSeeds.seeds.push({ port: reference.cells.find(c => c.type === 'source').label, value: 111, at: 0 });
    assert.equal(runLevel(level.id, newSeeds).ok, false, 'extra or altered seeds cannot supply answers');

    const expanded = copy(reference); expanded.width += 1;
    assert.equal(runLevel(level.id, expanded).ok, false, 'board dimensions are part of the challenge');

    const injected = copy(reference);
    let x = 0, y = 0;
    while (injected.cells.some(c => c.x === x && c.y === y)) { if (++x === injected.width) { x = 0; y++; } }
    injected.cells.push({ x, y, type: 'source', dir: 0, label: 'forged-answer-inlet' });
    assert.equal(runLevel(level.id, injected).ok, false, 'new I/O tiles cannot be introduced');

    const forged = copy(starter);
    forged.meta = { id: level.id, ok: true, victory: true, expected: 'reference', tests: [], passed: 999 };
    forged.tests = []; forged.expected = []; forged.solutionFile = level.solutionFile;
    assert.equal(runLevel(level.id, forged).ok, false, 'blueprint claims do not replace execution');
  });
}

test('mux: forty overlapping, skewed frames use control and drain the unselected stream', () => {
  const input = [], expected = [];
  for (let i = 0; i < 40; i++) {
    const a = (i * 89) % 1021, b = (i * 137 + 3) % 1021, c = i % 4;
    input.push({ port: 'a', value: a, at: i * 11 + 7 }, { port: 'b', value: b, at: i * 11 }, { port: 'select', value: c, at: i * 11 + 3 });
    expected.push(c === 0 ? a : b);
  }
  const e = run(raw.mux, input, 800);
  assert.deepEqual(e.faults, []);
  assert.deepEqual(values(e, 'out'), expected);
  assert.equal(e.outputs.length, 80, 'one selected output and one explicit drain per frame');
  assert.equal(e.snapshot().waiting, 0);
  assert.equal(e.snapshot().pending, 0);
});

test('adder: continuous overlapping transactions preserve all four bit lanes and carry', () => {
  const input = [], sums = [];
  for (let i = 0; i < 64; i++) {
    const a = i % 16, b = (i * 7 + 9) % 16, cin = i % 2, base = i * 3;
    sums.push(a + b + cin);
    for (let bit = 0; bit < 4; bit++) {
      input.push({ port: `a${bit}`, value: (a >> bit) & 1, at: base + bit });
      input.push({ port: `b${bit}`, value: (b >> bit) & 1, at: base + bit + 6 });
    }
    input.push({ port: 'cin', value: cin, at: base + 2 });
  }
  const e = run(raw.adder, input, 1000);
  assert.deepEqual(e.faults, []);
  for (let bit = 0; bit < 4; bit++) assert.deepEqual(values(e, `s${bit}`), sums.map(s => (s >> bit) & 1));
  assert.deepEqual(values(e, 'cout'), sums.map(s => (s >> 4) & 1));
  assert.equal(e.outputs.length, 64 * 5);
  assert.equal(e.snapshot().waiting, 0);
  assert.equal(e.snapshot().pending, 0);
});

test('sorter: large, duplicate, and zero charges remain ordered across 64 continuous frames', () => {
  const input = [], sorted = [];
  for (let i = 0; i < 64; i++) {
    const triple = i % 8 === 0 ? [0, 0, 0] : i % 7 === 0 ? [100000, 100000, 1] : [(i * 769) % 100003, (i * 523 + 11) % 100003, (i * 211 + 7) % 100003];
    sorted.push([...triple].sort((a, b) => a - b));
    ['a', 'b', 'c'].forEach((port, j) => input.push({ port, value: triple[j], at: i * 3 + [0, 8, 17][j] }));
  }
  const e = run(raw.sorter, input, 1000);
  assert.deepEqual(e.faults, []);
  ['low', 'mid', 'high'].forEach((port, j) => assert.deepEqual(values(e, port), sorted.map(row => row[j])));
  assert.equal(e.outputs.length, 64 * 3);
  assert.equal(e.snapshot().waiting, 0);
  assert.equal(e.snapshot().pending, 0);
});

test('two spatial FSM tables consume a burst through genuine state feedback', () => {
  const word = [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1];
  for (const id of ['fsm', 'fsm-parity']) {
    const table = FSM_TABLES[id], expected = [], states = [];
    let state = table.start;
    for (const symbol of word) {
      expected.push(table.outputs[state][symbol]);
      state = table.transitions[state][symbol];
      states.push(state);
    }
    const b = copy(raw[id]); delete b.meta;
    const e = run(b, word.map((value, at) => ({ port: 'bit', value, at })), 20000);
    assert.deepEqual(e.faults, [], id);
    assert.deepEqual(values(e, 'match'), expected, id);
    assert.deepEqual(values(e, 'q'), states, id);
    assert.equal(e.outputs.length, word.length * 2, id);
    assert.equal(e.snapshot().pending, 0, id);
    assert.ok(e.snapshot().waiting > 0, 'the returned state must remain available for the next input');
  }
});

test('full safe-integer payloads route and sort without overflow in synchronization paths', () => {
  const n = Number.MAX_SAFE_INTEGER;
  const mux = run(raw.mux, [
    { port: 'a', value: n, at: 0 }, { port: 'b', value: n, at: 8 }, { port: 'select', value: 0, at: 3 },
    { port: 'a', value: n - 1, at: 11 }, { port: 'b', value: n, at: 19 }, { port: 'select', value: n, at: 14 }
  ], 600);
  assert.deepEqual(mux.faults, []);
  assert.deepEqual(values(mux, 'out'), [n, n]);
  const triple = [n, 0, n - 1];
  const sort = run(raw.sorter, triple.map((value, i) => ({ port: ['a', 'b', 'c'][i], value, at: i * 3 })), 600);
  assert.deepEqual(sort.faults, []);
  assert.deepEqual(values(sort, 'low'), [0]);
  assert.deepEqual(values(sort, 'mid'), [n - 1]);
  assert.deepEqual(values(sort, 'high'), [n]);
});
