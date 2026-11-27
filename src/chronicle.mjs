/** RILL temporal tools. All replay and comparisons execute the shared physical Engine. */
import { Engine, validateBlueprint, encodeBlueprint, decodeBlueprint } from './engine.mjs';

const clone = value => JSON.parse(JSON.stringify(value));
const integer = (n, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const freeze = value => { if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); } return value; };
const MAX_INPUTS = 4096;
const MAX_SPECIMEN_BYTES = 4_000_000;

function inputsFor(blueprint, inputs, maxTick = 1_000_000) {
  if (!Array.isArray(inputs) || inputs.length > MAX_INPUTS) throw new TypeError('An experiment accepts at most 4096 input events');
  const ports = new Set(blueprint.cells.filter(c => c.type === 'source').map(c => c.label));
  return inputs.map(event => {
    if (!event || typeof event !== 'object' || !ports.has(event.port) || !integer(event.value) || !integer(event.at ?? 0, 0, maxTick)) throw new TypeError('Invalid experiment input');
    return { port: event.port, value: event.value, at: event.at ?? 0 };
  });
}

function comparisonRule(rule = {}) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) throw new TypeError('Invalid comparison rule');
  const timing = rule.timing ?? 'sequence';
  if (!['sequence', 'exact'].includes(timing)) throw new TypeError('Comparison timing must be sequence or exact');
  const out = { timing };
  if (rule.ports !== undefined) {
    if (!Array.isArray(rule.ports) || !rule.ports.length || rule.ports.length > 256 || rule.ports.some(p => typeof p !== 'string' || !p || p.length > 100) || new Set(rule.ports).size !== rule.ports.length) throw new TypeError('Invalid comparison ports');
    out.ports = [...rule.ports];
  }
  return out;
}

export class ReplaySession {
  constructor(blueprint, inputs = [], { checkpointEvery = 32, maxCheckpoints = 24, maxTick = 100_000, engineOptions = {} } = {}) {
    validateBlueprint(blueprint);
    if (!integer(checkpointEvery, 1, 4096) || !integer(maxCheckpoints, 1, 64) || !integer(maxTick, 1, 1_000_000)) throw new TypeError('Invalid replay resource limits');
    this.blueprint = freeze(clone(blueprint));
    this.inputs = freeze(inputsFor(blueprint, inputs, maxTick));
    this.options = freeze({ checkpointEvery, maxCheckpoints, maxTick, engineOptions: { trace: true, provenance: true, journalLimit: 4096, ...clone(engineOptions) } });
    this.frontierTick = 0;
    this._restart();
  }

  _restart() {
    this.engine = new Engine(this.blueprint, this.options.engineOptions);
    for (const event of this.inputs) this.engine.schedule(event.port, event.value, event.at);
    this._checkpoints = new Map([[0, this.engine.exportState()]]);
  }

  _remember() {
    if (this.engine.tick % this.options.checkpointEvery !== 0 || this.engine.halted) return;
    this._checkpoints.set(this.engine.tick, this.engine.exportState());
    while (this._checkpoints.size > this.options.maxCheckpoints) {
      const oldest = [...this._checkpoints.keys()].filter(t => t !== 0).sort((a, b) => a - b)[0];
      this._checkpoints.delete(oldest);
    }
  }

  step(count = 1) {
    if (!integer(count, 0, this.options.maxTick) || this.engine.tick + count > this.options.maxTick) throw new RangeError('Replay clock budget exceeded');
    for (let i = 0; i < count && !this.engine.halted; i++) {
      this.engine.step();
      this.frontierTick = Math.max(this.frontierTick, this.engine.tick);
      this._remember();
    }
    return this.engine;
  }

  seek(tick) {
    if (!integer(tick, 0, this.options.maxTick)) throw new RangeError('Replay cursor is outside its clock budget');
    let nearest = 0;
    for (const t of this._checkpoints.keys()) if (t <= tick && t > nearest) nearest = t;
    if (this.engine.tick > tick || this.engine.tick < nearest || this.engine.halted) this.engine = Engine.fromState(this._checkpoints.get(nearest));
    return this.step(tick - this.engine.tick);
  }

  /** Editing the input experiment starts a fresh deterministic branch at the same cursor. */
  schedule(port, value, at = this.engine.tick) {
    if (!integer(at, this.engine.tick, this.options.maxTick)) throw new TypeError('New input must be at or after the current cursor');
    const next = inputsFor(this.blueprint, [...this.inputs, { port, value, at }], this.options.maxTick), cursor = this.engine.tick;
    this.inputs = freeze(next);
    this.frontierTick = 0;
    this._restart();
    this.seek(cursor);
    return this.engine;
  }

  stats() {
    return { tick: this.engine.tick, frontierTick: this.frontierTick, checkpoints: this._checkpoints.size, retainedTicks: [...this._checkpoints.keys()].sort((a, b) => a - b), journalEvents: this.engine.journal.length, outputs: this.engine.outputs.length, pending: this.engine.snapshot().pending, waiting: this.engine.snapshot().waiting, maxTick: this.options.maxTick, maxCheckpoints: this.options.maxCheckpoints, journalLimit: this.engine.journalLimit };
  }
}

/** Per-port ordinal comparison. This function never infers semantic frame identity from values. */
export function compareOutputs(left, right, rule = {}) {
  const comparison = comparisonRule(rule);
  for (const stream of [left, right]) if (!Array.isArray(stream) || stream.some(e => !e || typeof e.port !== 'string' || !integer(e.value) || !integer(e.tick))) throw new TypeError('Invalid output stream');
  const ports = comparison.ports ?? [...new Set([...left, ...right].map(e => e.port).filter(p => !p.startsWith('_')))].sort();
  const differences = [];
  let leftCount = 0, rightCount = 0;
  for (const port of ports) {
    const a = left.filter(e => e.port === port), b = right.filter(e => e.port === port);
    leftCount += a.length; rightCount += b.length;
    for (let index = 0; index < Math.max(a.length, b.length); index++) {
      const l = a[index] ?? null, r = b[index] ?? null;
      const reason = !l ? 'missing-left' : !r ? 'missing-right' : l.value !== r.value ? 'value' : comparison.timing === 'exact' && l.tick !== r.tick ? 'timing' : null;
      if (!reason) continue;
      differences.push({ index, port, tick: Math.min(l?.tick ?? Infinity, r?.tick ?? Infinity), observedAt: Math.max(l?.tick ?? 0, r?.tick ?? 0), left: l ? clone(l) : null, right: r ? clone(r) : null, reason });
      break;
    }
  }
  differences.sort((a, b) => a.tick - b.tick || (a.port < b.port ? -1 : a.port > b.port ? 1 : 0) || a.index - b.index);
  return { equal: differences.length === 0, first: differences[0] ?? null, differences, leftCount, rightCount, comparison };
}

export function validateSpecimen(specimen) {
  if (!specimen || typeof specimen !== 'object' || Array.isArray(specimen) || (specimen.format !== undefined && specimen.format !== 'rill-experiment/1')) throw new TypeError('Invalid experiment format');
  const accepted = new Set(['format', 'blueprint', 'reference', 'inputs', 'comparison', 'title', 'note', 'cursor', 'horizon']);
  for (const name of Object.keys(specimen)) if (!accepted.has(name)) throw new TypeError(`Unsupported experiment field: ${name}`);
  validateBlueprint(specimen.blueprint);
  const inputs = inputsFor(specimen.blueprint, specimen.inputs ?? []);
  if (specimen.reference) { validateBlueprint(specimen.reference); inputsFor(specimen.reference, inputs); }
  const comparison = comparisonRule(specimen.comparison);
  if (comparison.ports) for (const blueprint of [specimen.blueprint, specimen.reference].filter(Boolean)) {
    const sinks = new Set(blueprint.cells.filter(c => c.type === 'sink').map(c => c.label));
    if (comparison.ports.some(port => !sinks.has(port))) throw new TypeError('Comparison refers to an absent output port');
  }
  const title = specimen.title ?? '无题实验', note = specimen.note ?? '', cursor = specimen.cursor ?? 0;
  if (typeof title !== 'string' || title.length > 120 || typeof note !== 'string' || note.length > 4000 || !integer(cursor, 0, 1_000_000)) throw new TypeError('Invalid experiment annotation or cursor');
  if (specimen.horizon !== undefined && !integer(specimen.horizon, Math.max(1, cursor), 1_000_000)) throw new TypeError('Experiment horizon must include the cursor and remain within 1000000 ticks');
  return { format: 'rill-experiment/1', blueprint: clone(specimen.blueprint), ...(specimen.reference ? { reference: clone(specimen.reference) } : {}), inputs, comparison, title, note, cursor, ...(specimen.horizon !== undefined ? { horizon: specimen.horizon } : {}) };
}

function checksum(bytes) {
  let value = 0x811c9dc5;
  for (const byte of bytes) { value ^= byte; value = Math.imul(value, 0x01000193); }
  return (value >>> 0).toString(16).padStart(8, '0');
}
function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64url');
  let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64(value) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(value, 'base64url'));
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}

export function encodeSpecimen(specimen) {
  const s = validateSpecimen(specimen);
  const packed = { v: 1, b: encodeBlueprint(s.blueprint), r: s.reference ? encodeBlueprint(s.reference) : null, i: s.inputs.map(e => [e.port, e.value, e.at]), c: s.comparison, t: s.title, n: s.note, u: s.cursor, ...(s.horizon !== undefined ? { h: s.horizon } : {}) };
  const bytes = new TextEncoder().encode(JSON.stringify(packed));
  if (bytes.length > MAX_SPECIMEN_BYTES) throw new TypeError('Experiment exceeds 4 MB');
  return `RILLX1:${toBase64(bytes)}.${checksum(bytes)}`;
}

export function decodeSpecimen(code) {
  if (typeof code !== 'string' || code.length > MAX_SPECIMEN_BYTES * 1.4 + 50) throw new TypeError('Invalid or oversized experiment code');
  const match = /^RILLX1:([A-Za-z0-9_-]+)\.([a-f0-9]{8})$/.exec(code.trim());
  if (!match) throw new TypeError('Expected a RILLX1 experiment code');
  const bytes = fromBase64(match[1]);
  if (bytes.length > MAX_SPECIMEN_BYTES || checksum(bytes) !== match[2]) throw new TypeError('Experiment checksum mismatch');
  let packed;
  try { packed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new TypeError('Malformed experiment payload'); }
  if (!packed || packed.v !== 1 || !Array.isArray(packed.i) || packed.i.length > MAX_INPUTS || Object.keys(packed).some(k => !['v', 'b', 'r', 'i', 'c', 't', 'n', 'u', 'h'].includes(k))) throw new TypeError('Invalid experiment payload');
  const inputs = packed.i.map(e => { if (!Array.isArray(e) || e.length !== 3) throw new TypeError('Invalid packed input'); return { port: e[0], value: e[1], at: e[2] }; });
  return validateSpecimen({ format: 'rill-experiment/1', blueprint: decodeBlueprint(packed.b), ...(packed.r !== null ? { reference: decodeBlueprint(packed.r) } : {}), inputs, comparison: packed.c, title: packed.t, note: packed.n, cursor: packed.u, ...(packed.h !== undefined ? { horizon: packed.h } : {}) });
}
