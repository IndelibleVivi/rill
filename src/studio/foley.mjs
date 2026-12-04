// Physical events score the machine. Direct edits have their own short gestures.
const PENTATONIC = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
const MATERIAL = {
  source: { hz: 475, duration: .055, level: .080 },
  fuse: { hz: 660, duration: .11, level: .10 },
  clash: { hz: 440, duration: .095, level: .10 },
  hold: { hz: 990, duration: .14, level: .095 },
};
const MAX_VOICES = 16;
const MAX_VOICES_PER_BRANCH = 3;
const MAX_VOICES_PER_TICK = 8;
const OUTPUT_LEVEL = .36;
const LOW_PASS_HZ = 3200;
const REFLECTION_DELAY = .026;
const REFLECTION_LEVEL = .13;
const EDIT_NOTES = {
  'drag-step': [
    { hz: 528, duration: .067, level: .096, type: 'sine' },
    { hz: 792, duration: .046, level: .035, type: 'sine' },
  ],
  repair: [
    { hz: 440, duration: .154, level: .118, type: 'sine' },
    { hz: 550, duration: .129, level: .074, type: 'sine' },
    { hz: 660, duration: .112, level: .052, type: 'sine' },
  ],
};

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
  let context = null, master = null, bus = null, reflection = null;
  let closed = false, enabled = !muted, lastDrag = -Infinity;
  let emitted = 0, suppressed = 0;
  let budgets = new WeakMap();
  const sharedClock = {};
  const graph = [];
  const voices = new Set(), heard = new WeakMap(), markedPairs = new WeakMap();

  function connectOutput() {
    master = context.createGain();
    master.gain.value = OUTPUT_LEVEL;
    master.connect(context.destination);
    graph.push(master);
    bus = master;
    if (!context.createDynamicsCompressor || !context.createBiquadFilter || !context.createDelay) return;
    const lowPass = context.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = LOW_PASS_HZ;
    lowPass.Q.value = .55;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -25;
    compressor.knee.value = 19;
    compressor.ratio.value = 3.5;
    compressor.attack.value = .004;
    compressor.release.value = .13;
    const wall = context.createDelay(.08);
    wall.delayTime.value = REFLECTION_DELAY;
    reflection = context.createGain();
    reflection.gain.value = REFLECTION_LEVEL;
    lowPass.connect(compressor);
    lowPass.connect(wall);
    wall.connect(reflection);
    reflection.connect(compressor);
    compressor.connect(master);
    bus = lowPass;
    graph.push(lowPass,compressor,wall,reflection);
  }

  async function unlock() {
    if (!enabled || closed) return false;
    try {
      const Context = AudioContextClass ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context) return false;
      if (!context) {
        context = new Context();
        connectOutput();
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
    budgets = new WeakMap();
    lastDrag = -Infinity;
    if (reflection) {
      const now = context.currentTime;
      reflection.gain.cancelScheduledValues(now);
      reflection.gain.setValueAtTime(0,now);
      reflection.gain.setValueAtTime(REFLECTION_LEVEL,now+REFLECTION_DELAY+.008);
    }
  }

  function play(score, previousNotes = 0) {
    if (!enabled || !context || context.state !== 'running' || closed) {
      suppressed += score.length;
      return false;
    }
    const dynamics = 1 / Math.sqrt(1 + .19 * (previousNotes + Math.max(0,score.length-1)) + .13 * voices.size);
    for (const { hz, duration, level, type } of score) {
      if (voices.size >= MAX_VOICES) stop(voices.values().next().value);
      const start = context.currentTime, end = start + duration;
      const osc = context.createOscillator(), gain = context.createGain(), voice = { osc, gain };
      osc.type = type;
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(level*dynamics, start + .004);
      gain.gain.exponentialRampToValueAtTime(.0001, end);
      osc.connect(gain);
      gain.connect(bus);
      voices.add(voice);
      osc.onended = () => remove(voice);
      osc.start(start);
      osc.stop(end + .006);
      emitted++;
    }
    return score.length > 0;
  }

  function playTick(score, tick, clock = sharedClock) {
    if (!score.length) return false;
    let amounts=budgets.get(clock);
    if (!amounts) {
      amounts=new Map();
      budgets.set(clock,amounts);
    }
    const previous=amounts.get(tick) ?? 0;
    const playable=score.slice(0,MAX_VOICES_PER_TICK-previous);
    suppressed+=score.length-playable.length;
    if (!play(playable,previous)) return false;
    amounts.set(tick,previous+playable.length);
    if (amounts.size>64) amounts.delete(amounts.keys().next().value);
    return true;
  }

  function consume({ engine, events, branch = 'a', instrument, arrivals, clock } = {}) {
    if (!engine || (branch !== 'a' && branch !== 'b')) return false;
    const tick = engine.halted ? engine.tick : engine.tick - 1;
    const previous = heard.get(engine) ?? {};
    if (tick < 0 || tick <= (previous[branch] ?? -1)) return false;
    previous[branch] = tick;
    heard.set(engine, previous);
    let notes=scoreStep({ tick, events, arrivals, branch, instrument });
    if (notes.length>MAX_VOICES_PER_BRANCH) {
      const firstMaterial=notes.find(note=>note.family!=='collector');
      const remaining=notes.filter(note=>note!==firstMaterial);
      const preferred=[firstMaterial,...remaining.filter(note=>note.family==='collector'),
        ...remaining.filter(note=>note.family!=='collector')].filter(Boolean);
      notes=preferred.slice(0,MAX_VOICES_PER_BRANCH);
      suppressed+=preferred.length-notes.length;
    }
    return playTick(notes,tick,clock);
  }

  function divergence(observation = {}) {
    if (!provesDivergence(observation)) return false;
    const { a, b } = observation.engines;
    const marked = markedPairs.get(a) ?? new WeakSet();
    if (marked.has(b)) return false;
    marked.add(b);
    markedPairs.set(a, marked);
    const notes=[{ hz: 330, duration: .22, level: .14, type: 'sine' }];
    if (reflection) notes.push({ hz: 330*2**(18/1200), duration: .215, level: .105, type: 'sine' });
    return playTick(notes,observation.tick,observation.clock);
  }

  function action(kind) {
    if (!Object.hasOwn(EDIT_NOTES,kind) || !enabled || !context || closed) return false;
    if (kind==='drag-step' && context.currentTime-lastDrag<.036) return false;
    const played=play(EDIT_NOTES[kind]);
    if (played && kind==='drag-step') lastDrag=context.currentTime;
    return played;
  }

  function setMuted(value) {
    enabled = !value;
    if (!enabled) silence();
    if (master) master.gain.value = enabled ? OUTPUT_LEVEL : 0;
  }

  function dispose() {
    closed = true;
    silence();
    for (const node of graph) node.disconnect();
    if (context) {
      try { context.close()?.catch(() => {}); } catch {}
    }
  }

  function stats() {
    return {
      enabled, unlocked: context?.state === 'running', activeVoices: voices.size, emitted, suppressed,
      maxVoices: MAX_VOICES, maxVoicesPerTick: MAX_VOICES_PER_TICK, eventSource: 'physical engine events',
      processing: reflection ? { lowPassHz: LOW_PASS_HZ, reflectionMs: REFLECTION_DELAY*1000, compressor: true } : null,
    };
  }

  return { unlock, setMuted, silence, consume, divergence, action, stats, dispose };
}
