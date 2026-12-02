// An execution score. Web Audio only plays notes selected by physical events.
const PENTATONIC = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
const MATERIAL = {
  source: { hz: 475, duration: .055, level: .080 },
  fuse: { hz: 660, duration: .11, level: .10 },
  clash: { hz: 440, duration: .095, level: .10 },
  hold: { hz: 990, duration: .14, level: .095 },
};
const MAX_VOICES = 16;

function matches(binding, event) {
  return binding.port === undefined
    ? event.port === undefined && event.x === binding.x && event.y === binding.y
    : event.port === binding.port;
}

export function scoreStep({ tick, events = [], arrivals, branch = 'a', instrument } = {}) {
  if (!Number.isSafeInteger(tick) || tick < 0) return [];
  const score = [], materials = new Set(), captures = [];
  const type = branch === 'b' ? 'triangle' : 'sine';
  for (const event of events) {
    if (event.tick !== tick) continue;
    if (event.kind === 'capture' && event.type === 'sink') captures.push(event);
    if (event.kind !== 'emit' || !Object.hasOwn(MATERIAL, event.type) || materials.has(event.type)) continue;
    materials.add(event.type);
    score.push({ ...MATERIAL[event.type], type, family: event.type });
  }
  if (instrument?.enabled) {
    const observed = arrivals === undefined ? captures : [...captures, ...arrivals];
    for (const binding of instrument.bindings.slice(0, 3)) {
      const hit = observed.find(event => event.tick === tick && matches(binding, event));
      if (!hit) continue;
      const pitch = instrument.pitchMode === 'value' ? hit.value % 5 : binding.pitch;
      score.push({ hz: 440 * PENTATONIC[pitch], duration: .21, level: .115, type, family: 'collector' });
    }
  } else {
    for (const capture of captures.slice(0, 3)) {
      score.push({ hz: 440 * PENTATONIC[capture.value % 5], duration: .16, level: .095, type, family: 'collector' });
    }
  }
  return score;
}

function captureAt(engine, port, ordinal) {
  let index = -1;
  for (const record of engine.outputs) {
    index++;
    if (record.port === port && ordinal-- === 0) return { record, index };
  }
  return { record: null, index: -1 };
}

function provesDivergence({ tick, reason, evidence, engines }) {
  const { a, b } = engines ?? {};
  if (!Number.isSafeInteger(tick) || tick <= 0 || !a || !b || a.halted || b.halted ||
      a.tick <= tick || b.tick <= tick || evidence?.observedAt !== tick || evidence.reason !== reason ||
      typeof evidence.port !== 'string' || !Number.isSafeInteger(evidence.index) || evidence.index < 0) return false;
  const left = captureAt(a, evidence.port, evidence.index), right = captureAt(b, evidence.port, evidence.index);
  const matchesCapture = (actual, claimed) => actual === null ? claimed === null :
    claimed?.port === actual.port && claimed.tick === actual.tick && claimed.value === actual.value;
  if (!matchesCapture(left.record, evidence.left) || !matchesCapture(right.record, evidence.right)) return false;
  if (left.record && right.record) {
    if (tick !== Math.max(left.record.tick, right.record.tick)) return false;
    if (reason === 'value') return left.record.value !== right.record.value;
    if (reason === 'timing') return left.record.tick !== right.record.tick;
    if (reason !== 'lineage') return false;
    const l = a.outputLineage(left.index), r = b.outputLineage(right.index);
    if (!l.complete || !r.complete) return false;
    const origins = new Set(l.roots.map(root => root.origin));
    return origins.size !== r.roots.length || r.roots.some(root => !origins.has(root.origin));
  }
  const capture = left.record ?? right.record;
  if (!capture) return false;
  const missing = left.record ? b : a;
  if (reason === 'silent-divergence') {
    return Number.isSafeInteger(missing.quiescentSince) && missing.quiescence().quiescent &&
      tick === Math.max(capture.tick, missing.quiescentSince);
  }
  return reason === (left.record ? 'missing-right' : 'missing-left') && tick === capture.tick;
}

export function createFoley({ muted = false, AudioContextClass } = {}) {
  let context = null, master = null, closed = false, enabled = !muted;
  let emitted = 0, suppressed = 0;
  const voices = new Set(), heard = new WeakMap(), markedPairs = new WeakMap();

  async function unlock() {
    if (!enabled || closed) return false;
    try {
      const Context = AudioContextClass ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context) return false;
      if (!context) {
        context = new Context();
        master = context.createGain();
        master.gain.value = .18;
        master.connect(context.destination);
      }
      if (context.state === 'suspended') await context.resume();
      return enabled && !closed && context.state === 'running';
    } catch {
      return false;
    }
  }

  function remove(voice) {
    if (!voices.delete(voice)) return;
    voice.osc.onended = null;
    voice.osc.disconnect();
    voice.gain.disconnect();
  }

  function stop(voice) {
    try { voice.osc.stop(context.currentTime); } catch {}
    remove(voice);
  }

  function silence() {
    for (const voice of voices) stop(voice);
  }

  function play(score) {
    if (!enabled || !context || context.state !== 'running' || closed) {
      suppressed += score.length;
      return false;
    }
    for (const { hz, duration, level, type } of score) {
      if (voices.size >= MAX_VOICES) stop(voices.values().next().value);
      const start = context.currentTime, end = start + duration;
      const osc = context.createOscillator(), gain = context.createGain(), voice = { osc, gain };
      osc.type = type;
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(level, start + .004);
      gain.gain.exponentialRampToValueAtTime(.0001, end);
      osc.connect(gain);
      gain.connect(master);
      voices.add(voice);
      osc.onended = () => remove(voice);
      osc.start(start);
      osc.stop(end + .006);
      emitted++;
    }
    return score.length > 0;
  }

  function consume({ engine, events, branch = 'a', instrument, arrivals } = {}) {
    if (!engine || (branch !== 'a' && branch !== 'b')) return false;
    const tick = engine.halted ? engine.tick : engine.tick - 1;
    const previous = heard.get(engine) ?? {};
    if (tick < 0 || tick <= (previous[branch] ?? -1)) return false;
    previous[branch] = tick;
    heard.set(engine, previous);
    return play(scoreStep({ tick, events, arrivals, branch, instrument }));
  }

  function divergence(observation = {}) {
    if (!provesDivergence(observation)) return false;
    const { a, b } = observation.engines;
    const marked = markedPairs.get(a) ?? new WeakSet();
    if (marked.has(b)) return false;
    marked.add(b);
    markedPairs.set(a, marked);
    return play([{ hz: 330, duration: .22, level: .13, type: 'sine' }]);
  }

  function setMuted(value) {
    enabled = !value;
    if (!enabled) silence();
    if (master) master.gain.value = enabled ? .18 : 0;
  }

  function dispose() {
    closed = true;
    silence();
    master?.disconnect();
    if (context) {
      try { context.close()?.catch(() => {}); } catch {}
    }
  }

  function stats() {
    return {
      enabled, unlocked: context?.state === 'running', activeVoices: voices.size, emitted, suppressed,
      maxVoices: MAX_VOICES, eventSource: 'physical engine events'
    };
  }

  return { unlock, setMuted, silence, consume, divergence, stats, dispose };
}
