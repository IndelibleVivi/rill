import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine.mjs';
import { observePair } from '../src/observation.mjs';
import { createFoley, scoreStep } from '../src/studio/foley.mjs';
import { bindingEvents } from '../src/studio/phase.mjs';

class AudioNode {
  connect() {}
  disconnect() { this.disconnected = true; }
}

class AudioMock {
  static instances = [];
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.notes = [];
    AudioMock.instances.push(this);
  }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() {
    return Object.assign(new AudioNode(), {
      gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }
    });
  }
  createOscillator() {
    const osc = Object.assign(new AudioNode(), {
      frequency: { setValueAtTime(hz) { osc.hz = hz; } },
      start(at) { osc.started = at; },
      stop(at) { osc.stopped = at; }
    });
    this.notes.push(osc);
    return osc;
  }
  createBuffer() { assert.fail('Procedural audio must have no ambient buffer'); }
  createBufferSource() { assert.fail('Procedural audio must have no ambient source'); }
}

const layout = (cells, seeds = []) => ({ format: 'rill/1', width: 5, height: 4, cells, seeds });
const tile = (x, y, type, extra = {}) => ({ x, y, type, dir: 0, ...extra });
const source = (x, y, label = 'in') => tile(x, y, 'source', { label });
const sink = (x, y) => tile(x, y, 'sink', { label: 'out' });
const engine = bp => new Engine(bp, { trace: true, provenance: true });
const score = async () => {
  const foley = createFoley({ AudioContextClass: AudioMock });
  assert.equal(await foley.unlock(), true);
  return { foley, context: AudioMock.instances.at(-1) };
};
const step = (foley, actual, options = {}) => {
  const before = actual.journal.at(-1)?.id ?? 0;
  actual.step();
  const events = actual.journal.filter(event => event.id > before);
  return foley.consume({ engine: actual, events, ...options });
};

test('only user unlock creates Web Audio and idle/T0 without execution stays silent', async () => {
  const before = AudioMock.instances.length;
  const foley = createFoley({ AudioContextClass: AudioMock });
  const actual = engine(layout([]));
  assert.equal(foley.consume({ engine: actual, events: [] }), false);
  assert.equal(foley.divergence({ tick: 0, reason: 'value' }), false);
  assert.equal(AudioMock.instances.length, before);
  await foley.unlock();
  for (let i = 0; i < 30; i++) step(foley, actual);
  const context = AudioMock.instances.at(-1);
  assert.equal(context.notes.length, 0);
  assert.equal(foley.stats().activeVoices, 0);
  assert.ok(!('success' in foley));
  foley.dispose();
  assert.equal(context.state, 'closed');
});

test('live score follows emission/capture regardless of wall clock speed, with independent branches', async () => {
  const bp = layout([source(0, 0), tile(1, 0, 'track'), sink(2, 0)], [{ port: 'in', value: 2 }]);
  const { foley, context } = await score();
  const a = engine(bp), b = engine(bp);
  for (let tick = 0; tick < 4; tick++) {
    context.currentTime = 7 + tick * 31;
    step(foley, a, { branch: 'a', speed: 240, running: true });
    context.currentTime = 7 + tick * 31 + .0001;
    step(foley, b, { branch: 'b', speed: 8, running: true });
  }
  assert.deepEqual(context.notes.map(({ hz, type }) => ({ hz, type })), [
    { hz: 475, type: 'sine' }, { hz: 475, type: 'triangle' },
    { hz: 550, type: 'sine' }, { hz: 550, type: 'triangle' }
  ]);
  assert.equal(foley.consume({ engine: a, events: a.journal }), false);
  assert.equal(foley.consume({ engine: b, events: b.journal, branch: 'b' }), false);
  foley.dispose();
});

test('bound pitches use current arrivals or captures, including zero and no duplicate binding sounds', async () => {
  const bp = layout([
    source(0, 0), tile(1, 0, 'track'), tile(2, 0, 'track'), sink(3, 0)
  ], [{ port: 'in', value: 0 }, { port: 'in', value: 3, at: 7 }]);
  const { foley, context } = await score();
  const actual = engine(bp);
  let instrument = { enabled: true, pitchMode: 'channel', bindings: [{ x: 1, y: 0, pitch: 3 }, { port: 'out', pitch: 1 }] };
  for (let i = 0; i < 12; i++) {
    context.currentTime = i * .01;
    actual.step();
    const tick = actual.tick - 1;
    const arrivals = instrument.bindings.flatMap(binding => bindingEvents(actual, binding, { fromTick: tick }));
    foley.consume({ engine: actual, events: actual.journal, arrivals, instrument, speed: 240 });
    if (tick === 4) {
      foley.silence();
      instrument = { ...instrument, pitchMode: 'value' };
      assert.equal(foley.consume({ engine: actual, events: actual.journal, arrivals, instrument }), false);
    }
  }
  assert.deepEqual(context.notes.map(({ hz, started }) => [hz, Math.round(started * 100)]), [
    [475, 0], [660, 1], [495, 3], [475, 7], [660, 8], [660, 10]
  ]);
  foley.dispose();
});

test('mute and reset stop tails immediately and never mutate the executed engine', async () => {
  const { foley, context } = await score();
  const bp = layout([source(0, 0), sink(1, 0)], [{ port: 'in', value: 1 }]);
  const actual = engine(bp);
  step(foley, actual);
  const state = actual.exportState();
  context.currentTime = .01;
  foley.setMuted(true);
  assert.equal(context.notes[0].stopped, .01);
  assert.equal(context.notes[0].disconnected, true);
  assert.deepEqual(actual.exportState(), state);
  step(foley, actual);
  foley.setMuted(false);
  assert.equal(foley.consume({ engine: actual, events: actual.journal }), false);
  const next = engine(bp);
  step(foley, next);
  assert.equal(context.notes.length, 2);
  foley.silence();
  assert.equal(foley.stats().activeVoices, 0);
  foley.dispose();
});

test('silent divergence marker requires a verified late terminal observation and plays once', async () => {
  const { foley, context } = await score();
  const cells = [source(0, 0), tile(1, 0, 'track'), sink(2, 0)];
  const seeds = [{ port: 'in', value: 0 }];
  const a = engine(layout(cells, seeds)).run(20);
  const b = engine(layout([
    cells[0], tile(1, 0, 'delay', { p: 10 }), tile(2, 0, 'hold'), sink(4, 0)
  ], seeds)).run(20);
  const first = observePair(a, b).first;
  assert.equal(first.tick, 2);
  assert.equal(first.observedAt, 12);
  const observation = { tick: first.observedAt, reason: first.reason, evidence: first, engines: { a, b } };
  assert.equal(foley.divergence({ ...observation, tick: 0 }), false);
  assert.equal(foley.divergence({ ...observation, tick: 2, evidence: { ...first, observedAt: 2 } }), false);
  assert.equal(foley.divergence({ ...observation, evidence: { ...first, left: { ...first.left, value: 7 } } }), false);
  assert.equal(foley.divergence(observation), true);
  assert.equal(foley.divergence(observation), false);
  assert.equal(context.notes.length, 1);
  foley.dispose();
});

test('pure score bounds collectors and ignores tracks, cross traffic and duplicate clash outputs', () => {
  const events = ['source', 'track', 'cross', 'fuse', 'clash', 'clash', 'hold', 'delay', 'stamp']
    .map(type => ({ tick: 12, kind: 'emit', type }));
  for (let value = 0; value < 5; value++) events.push({ tick: 12, kind: 'capture', type: 'sink', value });
  const families = scoreStep({ tick: 12, events }).map(note => note.family);
  assert.deepEqual(families, ['source', 'fuse', 'clash', 'hold', 'collector', 'collector', 'collector']);
  assert.deepEqual(scoreStep({ tick: 11, events }), []);
});

test('a restored cyclic probe plays only on its next real arrival after retuning', async () => {
  const bp = layout([
    source(0, 0), tile(1, 0, 'track', { dir: 1 }), tile(1, 1, 'track'),
    tile(2, 1, 'echo'), tile(3, 1, 'track', { dir: 3 }), tile(3, 0, 'track', { dir: 2 }),
    tile(2, 0, 'track', { dir: 2 }), sink(2, 2)
  ], [{ port: 'in', value: 7 }]);
  const { foley, context } = await score();
  const actual = engine(bp).run(4);
  const binding = { x: 2, y: 1, pitch: 0 };
  const instrument = { enabled: true, pitchMode: 'channel', bindings: [binding] };
  foley.consume({
    engine: actual, instrument, arrivals: bindingEvents(actual, binding, { fromTick: 3 })
  });
  assert.deepEqual(context.notes.map(note => note.hz), [440]);
  const restored = Engine.fromState(actual.exportState());
  context.currentTime = .02;
  foley.silence();
  assert.equal(context.notes[0].stopped, .02);
  const retuned = { ...binding, pitch: 4 };
  for (let tick = 4; tick <= 9; tick++) {
    context.currentTime = tick / 100;
    restored.step();
    const arrivals = bindingEvents(restored, retuned, { fromTick: tick });
    const played = foley.consume({ engine: restored, instrument: { ...instrument, bindings: [retuned] }, arrivals });
    assert.equal(played, tick === 9);
  }
  assert.deepEqual(context.notes.map(note => note.hz), [440, 440 * (5 / 3)]);
  foley.dispose();
});
