/** RILL 1 — deterministic, local, discrete droplet dynamics.
 * No machine identities, test expectations, or algorithms enter this module.
 * A clock tick is a simultaneous frontier: emitted droplets arrive next tick.
 */
export const TYPES = Object.freeze(['source', 'track', 'cross', 'echo', 'fuse', 'sieve', 'clash', 'gate', 'hold', 'delay', 'stamp', 'sink']);
export const DIRS = Object.freeze([[1, 0], [0, 1], [-1, 0], [0, -1]].map(Object.freeze));
const TYPE_SET = new Set(TYPES);
const MAX_DIMENSION = 4096;
const MAX_CELLS = 65536;
const MAX_TICK = 1_000_000_000;
const MAX_CODE_BYTES = 4_000_000;
// Root facts are independent of the journal. Saturation leaves affected lineages unknown.
const MAX_ROOT_FACTS = 65_536;
const MAX_PACKET_ROOTS = 32;
const key = (x, y) => `${x},${y}`;
const integer = (n, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const fail = message => { throw new TypeError(`RILL blueprint: ${message}`); };
const clone = value => JSON.parse(JSON.stringify(value));

export function validateBlueprint(bp) {
  if (!bp || typeof bp !== 'object' || Array.isArray(bp)) fail('expected an object');
  if (bp.format !== 'rill/1') fail('unsupported format (expected rill/1)');
  if (!integer(bp.width, 1, MAX_DIMENSION) || !integer(bp.height, 1, MAX_DIMENSION)) fail(`dimensions must be 1..${MAX_DIMENSION}`);
  if (!Array.isArray(bp.cells) || bp.cells.length > MAX_CELLS) fail(`cells must be an array of at most ${MAX_CELLS} tiles`);
  const occupied = new Set(), labels = new Set(), sources = new Set();
  for (const c of bp.cells) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) fail('invalid tile');
    if (!integer(c.x, 0, bp.width - 1) || !integer(c.y, 0, bp.height - 1)) fail('tile outside board');
    if (!TYPE_SET.has(c.type)) fail(`unknown tile type ${String(c.type)}`);
    if (!integer(c.dir ?? 0, 0, 3)) fail('direction must be 0..3');
    const k = key(c.x, c.y);
    if (occupied.has(k)) fail(`duplicate tile at ${k}`);
    occupied.add(k);
    if (c.type === 'sieve' && !integer(c.p ?? 2, 2)) fail('sieve radix must be a safe integer >= 2');
    if (c.type === 'delay' && !integer(c.p ?? 1, 1, MAX_TICK - 1)) fail('delay must be a positive bounded integer');
    if (c.type === 'stamp' && !integer(c.p ?? 1)) fail('reservoir charge must be a nonnegative safe integer');
    if (c.label !== undefined && (typeof c.label !== 'string' || c.label.length > 100)) fail('label must be a string of at most 100 characters');
    if (c.type === 'source' || c.type === 'sink') {
      if (typeof c.label !== 'string' || !c.label.trim()) fail('every source/sink needs a label');
      if (labels.has(c.label)) fail(`duplicate port label ${c.label}`);
      labels.add(c.label);
      if (c.type === 'source') sources.add(c.label);
    }
  }
  if (bp.seeds !== undefined && (!Array.isArray(bp.seeds) || bp.seeds.length > MAX_CELLS)) fail('invalid seeds');
  for (const s of bp.seeds ?? []) {
    if (!s || !sources.has(s.port) || !integer(s.value) || !integer(s.at ?? 0, 0, MAX_TICK - 1)) fail('invalid initial seed');
  }
  return bp;
}

class Queue {
  constructor() { this.data = []; this.head = 0; }
  get length() { return this.data.length - this.head; }
  peek() { return this.data[this.head]; }
  push(v) { this.data.push(v); }
  take() {
    const v = this.data[this.head++];
    if (this.head > 64 && this.head * 2 >= this.data.length) { this.data = this.data.slice(this.head); this.head = 0; }
    return v;
  }
  values() { return this.data.slice(this.head).map(v => v.value); }
}

function normalCell(c) {
  const out = { x: c.x, y: c.y, type: c.type, dir: c.dir ?? 0 };
  if (c.type === 'sieve') out.p = c.p ?? 2;
  if (c.type === 'delay') out.p = c.p ?? 1;
  if (c.type === 'stamp') out.p = c.p ?? 1;
  if (c.label !== undefined) out.label = c.label;
  return Object.freeze(out);
}

export class Engine {
  constructor(bp, { trace = false, maxQueue = 4096, maxEvents = 2_000_000, provenance = false, journalLimit = 4096 } = {}) {
    validateBlueprint(bp);
    if (!integer(maxQueue, 1, 1_000_000) || !integer(maxEvents, 1, 20_000_000)) throw new TypeError('Invalid engine resource limits');
    if (!integer(journalLimit, 8, 100_000)) throw new TypeError('Journal limit must be 8..100000');
    this.width = bp.width;
    this.height = bp.height;
    this.tick = 0;
    this.quiescentSince = 0;
    this.trace = Boolean(trace);
    this.maxQueue = maxQueue;
    this.maxEvents = maxEvents;
    this.provenance = Boolean(provenance);
    this.journalLimit = journalLimit;
    this.journal = [];
    this.outputEvidence = [];
    this.arbitrations = [];
    this.arbitrationsDropped = 0;
    this._roots = [];
    this._outputRoots = [];
    this._lineages = [];
    this._evidenceSeq = 1;
    this._inputOrdinals = new Map();
    this._causes = [];
    this.outputs = [];
    this.faults = [];
    this.heat = new Map();
    this.flights = [];
    this.history = [];
    this.cells = new Map();
    this.halted = false;
    this._nodes = [];
    this._byKey = new Map();
    this._sources = new Map();
    this._events = new Map();
    this._active = new Set();
    this._sequence = 0;
    this._queued = 0;
    this._scheduled = 0;
    this._emissions = 0;
    this._transitions = 0;
    const sorted = bp.cells.map(normalCell).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const tile of sorted) {
      const id = this._nodes.length;
      const node = { id, tile, queues: [new Queue(), new Queue(), new Queue(), new Queue()], sourceQueue: new Queue() };
      this._nodes.push(node);
      this._byKey.set(key(tile.x, tile.y), node);
      this.cells.set(key(tile.x, tile.y), tile);
      if (tile.type === 'source') this._sources.set(tile.label, node);
    }
    for (const seed of bp.seeds ?? []) this.schedule(seed.port, seed.value, seed.at ?? 0);
  }

  schedule(port, value, at = 0) {
    if (!this._sources.has(port)) throw new TypeError(`Unknown inlet: ${String(port)}`);
    if (!integer(value)) throw new TypeError('A droplet needs a nonnegative safe integer charge');
    if (!integer(at, this.tick, MAX_TICK - 1)) throw new TypeError('Injection clock must be an integer at or after the current tick and below the clock limit');
    const event = { kind: 'input', id: this._sources.get(port).id, value, side: 4 };
    if (this.provenance) {
      const ordinal = this._inputOrdinals.get(port) ?? 0;
      this._inputOrdinals.set(port, ordinal + 1);
      event.origin = `${port}#${ordinal}`;
    }
    this._schedule(at, event);
    return this;
  }

  _fault(code, message, tile = null) {
    if (this.halted) return;
    this.faults.push({ code, message, tick: this.tick, ...(tile ? { x: tile.x, y: tile.y, type: tile.type } : {}) });
    this.halted = true;
    this.quiescentSince = null;
  }

  _schedule(at, event) {
    if (!integer(at, 0, MAX_TICK)) { this._fault('CLOCK_LIMIT', 'Scheduled arrival exceeds the clock limit'); return; }
    if (this._scheduled >= this.maxEvents) { this._fault('EVENT_LIMIT', 'Too many pending events'); return; }
    event.seq = this._sequence++;
    const bucket = this._events.get(at);
    if (bucket) bucket.push(event); else this._events.set(at, [event]);
    this._scheduled++;
    this.quiescentSince = null;
  }

  _enqueue(node, side, value, seq, cause, origin, lineage) {
    const tile = node.tile;
    const B = (tile.dir + 2) & 3, L = (tile.dir + 3) & 3;
    const binary = tile.type === 'fuse' || tile.type === 'clash' || tile.type === 'gate' || tile.type === 'hold';
    const any = tile.type === 'track' || tile.type === 'cross' || tile.type === 'sink';
    const source = tile.type === 'source' && side === 4;
    if (!source && !any && !(binary ? side === B || side === L : tile.type !== 'source' && side === B)) {
      this._fault('ILLEGAL_INGRESS', `Droplet entered ${tile.type} from side ${side}`, tile); return;
    }
    const queue = source ? node.sourceQueue : node.queues[side];
    if (!queue || queue.length >= this.maxQueue) { this._fault('QUEUE_LIMIT', 'Ingress queue capacity exceeded', tile); return; }
    const packet = { value, seq };
    if (this.provenance) {
      packet.cause = source ? this._evidence({ kind: 'input', x: tile.x, y: tile.y, type: 'source', port: tile.label, value, origin, parents: [] }) : cause;
      if (source) packet.origin = origin;
      else packet.lineage = lineage ?? null;
    }
    queue.push(packet);
    this._queued++;
    this._active.add(node.id);
  }

  _take(queue) {
    this._queued--;
    const packet = queue.take();
    if (this.provenance) {
      this._causes.push(packet.cause);
      this._lineages.push(packet.lineage ?? null);
    }
    return packet.value;
  }

  _evidence(event) {
    if (!this.provenance) return null;
    const id = this._evidenceSeq++;
    this.journal.push({ id, tick: this.tick, ...event, parents: [...new Set(event.parents ?? this._causes)] });
    if (this.journal.length > this.journalLimit) this.journal.splice(0, Math.max(1, Math.floor(this.journalLimit / 4)));
    return id;
  }

  ancestry(id, { limit = 512 } = {}) {
    if (!integer(id, 1) || !integer(limit, 1, 100_000)) throw new TypeError('Invalid ancestry query');
    const index = new Map(this.journal.map(e => [e.id, e])), seen = new Set(), pending = [id], events = [], missing = [];
    while (pending.length && seen.size < limit) {
      const next = pending.pop();
      if (seen.has(next)) continue;
      seen.add(next);
      const event = index.get(next);
      if (!event) { missing.push(next); continue; }
      events.push(clone(event));
      for (const parent of event.parents) if (!seen.has(parent)) pending.push(parent);
    }
    return { events: events.sort((a, b) => a.id - b.id), complete: missing.length === 0 && pending.length === 0, missing, truncated: pending.length > 0 };
  }

  outputLineage(index) {
    const lineage = integer(index, 0, this._outputRoots.length - 1) && this._outputRoots[index];
    return lineage ? { complete: true, roots: lineage.map(id => ({ ...this._roots[id] })) } : { complete: false, roots: [] };
  }

  _mergedLineage() {
    const [first, second] = this._lineages;
    if (!first || (this._lineages.length === 2 && !second)) return null;
    if (!second || first === second) return first;
    const union = new Set([...first, ...second]);
    if (union.size > MAX_PACKET_ROOTS) return null;
    if (union.size === first.length) return first;
    if (union.size === second.length) return second;
    return [...union].sort((a, b) => a - b);
  }

  _sourceLineage(tile, value, origin) {
    if (origin == null || this._roots.length >= MAX_ROOT_FACTS) return null;
    const id = this._roots.length;
    this._roots.push({ origin, port: tile.label, x: tile.x, y: tile.y, tick: this.tick, value });
    return [id];
  }

  _oldest(node) {
    let chosen = null;
    for (const q of node.queues) if (q.length && (!chosen || q.peek().seq < chosen.peek().seq)) chosen = q;
    return chosen;
  }

  _record(event) {
    if (!this.trace) return;
    this.history.push(event);
    if (this.history.length > 8192) this.history.splice(0, 4096);
  }

  _touch(node) {
    this._transitions++;
    if (this.trace) {
      const k = key(node.tile.x, node.tile.y);
      this.heat.set(k, (this.heat.get(k) ?? 0) + 1);
    }
  }

  _emit(node, dir, value, origin) {
    if (this.halted) return;
    if (!integer(value)) { this._fault('NUMERIC_OVERFLOW', 'Charge left the nonnegative safe-integer domain', node.tile); return; }
    if (++this._emissions > this.maxEvents) { this._fault('EVENT_LIMIT', 'Emission budget exhausted', node.tile); return; }
    const { x, y } = node.tile;
    const [dx, dy] = DIRS[dir];
    const nx = x + dx, ny = y + dy;
    const dest = this._byKey.get(key(nx, ny));
    if (!dest) { this._fault('OPEN_CHANNEL', `No tile at ${nx},${ny}`, node.tile); return; }
    const cause = this._evidence({ kind: 'emit', x, y, nx, ny, type: node.tile.type, dir, value });
    const event = { kind: 'arrival', id: dest.id, side: (dir + 2) & 3, value };
    if (this.provenance) {
      event.cause = cause;
      event.lineage = node.tile.type === 'source' ? this._sourceLineage(node.tile, value, origin) : this._mergedLineage();
    }
    this._schedule(this.tick + 1, event);
    const flight = { x, y, nx, ny, value, tick: this.tick, dir };
    if (this.trace) this.flights.push(flight);
    this._record({ ...flight, kind: 'emit', type: node.tile.type });
  }

  _ready(node) {
    const { type, dir } = node.tile;
    if (type === 'source') return node.sourceQueue.length > 0;
    if (type === 'track' || type === 'cross' || type === 'sink') return node.queues.some(q => q.length > 0);
    const b = node.queues[(dir + 2) & 3];
    if (type === 'fuse' || type === 'clash' || type === 'gate' || type === 'hold') return b.length > 0 && node.queues[(dir + 3) & 3].length > 0;
    return b.length > 0;
  }

  _transition(node) {
    if (!this._ready(node)) return;
    const t = node.tile, F = t.dir, R = (F + 1) & 3;
    const b = node.queues[(F + 2) & 3], l = node.queues[(F + 3) & 3];
    this._touch(node);
    this._causes = [];
    this._lineages.length = 0;
    let a, v;
    switch (t.type) {
      case 'source': {
        const origin = node.sourceQueue.peek().origin;
        this._emit(node, F, this._take(node.sourceQueue), origin);
        break;
      }
      case 'track': this._emit(node, F, this._take(this._oldest(node))); break;
      case 'cross':
        for (let side = 0; side < 4; side++) if (node.queues[side].length) {
          this._causes = [];
          this._lineages.length = 0;
          this._emit(node, (side + 2) & 3, this._take(node.queues[side]));
        }
        break;
      case 'echo': a = this._take(b); this._emit(node, F, a); this._emit(node, R, a); break;
      case 'fuse': a = this._take(b); v = this._take(l); this._emit(node, F, a + v); break;
      case 'sieve': a = this._take(b); this._emit(node, F, a % t.p); this._emit(node, R, Math.floor(a / t.p)); break;
      case 'clash': a = this._take(b); v = this._take(l); this._emit(node, F, Math.min(a, v)); this._emit(node, R, Math.abs(a - v)); break;
      case 'gate': a = this._take(b); v = this._take(l); this._emit(node, v === 0 ? F : R, a); break;
      case 'hold': a = this._take(b); this._take(l); this._emit(node, F, a); break;
      case 'delay': {
        a = this._take(b);
        const cause = this._evidence({ kind: 'wait', x: t.x, y: t.y, type: 'delay', value: a, releaseAt: this.tick + t.p });
        this._schedule(this.tick + t.p, { kind: 'release', id: node.id, value: a, side: 4, ...(this.provenance ? { cause, lineage: this._mergedLineage() } : {}) });
        break;
      }
      case 'stamp': this._take(b); this._emit(node, F, t.p); break;
      case 'sink':
        a = this._take(this._oldest(node));
        this.outputs.push({ port: t.label, value: a, tick: this.tick });
        if (this.provenance) {
          this.outputEvidence.push(this._evidence({ kind: 'capture', x: t.x, y: t.y, type: 'sink', port: t.label, value: a }));
          this._outputRoots.push(this._mergedLineage());
        }
        this._record({ kind: 'capture', x: t.x, y: t.y, type: 'sink', port: t.label, value: a, tick: this.tick });
        break;
    }
    if (this._ready(node)) this._active.add(node.id);
  }

  step() {
    if (this.halted) return this;
    if (this.tick >= MAX_TICK) { this._fault('CLOCK_LIMIT', 'Clock limit reached'); return this; }
    const wasActive = !this.idle();
    this.flights = [];
    const arrivals = this._events.get(this.tick);
    if (arrivals) {
      this._events.delete(this.tick);
      this._scheduled -= arrivals.length;
      arrivals.sort((a, b) => a.id - b.id || a.side - b.side || a.seq - b.seq);
      const contenders = this.provenance ? new Map() : null;
      for (const event of arrivals) {
        if (this.halted) break;
        const node = this._nodes[event.id];
        if (event.kind === 'release') {
          this._causes = this.provenance ? [event.cause] : [];
          this._lineages = this.provenance ? [event.lineage] : [];
          this._emit(node, node.tile.dir, event.value);
        } else {
          this._enqueue(node, event.side, event.value, event.seq, event.cause, event.origin, event.lineage);
          if (contenders && !this.halted && event.kind === 'arrival' && (node.tile.type === 'track' || node.tile.type === 'sink')) {
            const arrivals = contenders.get(node.id) ?? [];
            const [dx, dy] = DIRS[event.side];
            arrivals.push({ x: node.tile.x + dx, y: node.tile.y + dy, seq: event.seq, side: event.side, value: event.value });
            contenders.set(node.id, arrivals);
          }
        }
      }
      for (const [id, arrivals] of contenders ?? []) {
        if (arrivals.length < 2) continue;
        const { x, y } = this._nodes[id].tile;
        this.arbitrations.push({ tick: this.tick, x, y, arrivals: arrivals.sort((a, b) => a.seq - b.seq) });
        if (this.arbitrations.length > this.journalLimit) {
          const drop = Math.max(1, Math.floor(this.journalLimit / 4));
          this.arbitrations.splice(0, drop);
          this.arbitrationsDropped += drop;
        }
      }
    }
    const frontier = [...this._active].sort((a, b) => a - b);
    this._active.clear();
    for (const id of frontier) {
      if (this.halted) break;
      this._transition(this._nodes[id]);
    }
    if (!this.halted) {
      if (wasActive && this.idle()) this.quiescentSince = this.tick;
      this.tick++;
    }
    return this;
  }

  run(count) {
    if (!integer(count, 0, MAX_TICK)) throw new TypeError('Run count must be a bounded nonnegative integer');
    for (let i = 0; i < count && !this.halted; i++) this.step();
    return this;
  }

  idle() { return this.halted || (this._events.size === 0 && this._active.size === 0); }

  quiescence() {
    const quiescent = !this.halted && this.idle();
    const blockedCells = [];
    if (quiescent && this._queued > 0) {
      for (const { tile, queues } of this._nodes) {
        const { x, y, type, dir } = tile;
        const waitingSides = [0, 1, 2, 3].filter(side => queues[side].length > 0);
        if (waitingSides.length) {
          const missingSides = [(dir + 2) & 3, (dir + 3) & 3].filter(side => !queues[side].length);
          blockedCells.push({ x, y, type, waitingSides, missingSides });
        }
      }
    }
    return { quiescent, starved: blockedCells.length > 0, blockedCells };
  }

  inspect(x, y) {
    const node = this._byKey.get(key(x, y));
    if (!node) return null;
    const pending = [];
    for (const [at, events] of this._events) for (const e of events) if (e.id === node.id) pending.push({ at, kind: e.kind, value: e.value, side: e.side });
    pending.sort((a, b) => a.at - b.at || a.side - b.side);
    return { tile: node.tile, queues: node.queues.map(q => q.values()), sourceQueue: node.sourceQueue.values(), pending };
  }

  /** Provenance identities of accepted packets still waiting at a physical inlet. */
  ingressCauses(x, y) {
    const node = this._byKey.get(key(x, y));
    if (!node || !this.provenance) return [];
    const causes = [];
    for (const queue of node.queues) {
      for (let i = queue.head; i < queue.data.length; i++) causes.push(queue.data[i].cause);
    }
    return causes;
  }

  snapshot() {
    return { tick: this.tick, outputs: this.outputs, flights: this.flights, faults: this.faults, active: this._active.size, waiting: this._queued, pending: this._scheduled, transitions: this._transitions, emissions: this._emissions, halted: this.halted, idle: this.idle() };
  }

  /** A resumable state, unlike the lightweight observational snapshot(). */
  exportState() {
    return clone({
      format: 'rill-state/1',
      blueprint: { format: 'rill/1', width: this.width, height: this.height, cells: this._nodes.map(n => n.tile), seeds: [] },
      options: { trace: this.trace, maxQueue: this.maxQueue, maxEvents: this.maxEvents, provenance: this.provenance, journalLimit: this.journalLimit },
      tick: this.tick, halted: this.halted, quiescentSince: this.quiescentSince,
      queues: this._nodes.map(n => ({ ingress: n.queues.map(q => q.data.slice(q.head)), source: n.sourceQueue.data.slice(n.sourceQueue.head) })),
      pending: [...this._events].sort((a, b) => a[0] - b[0]), active: [...this._active].sort((a, b) => a - b),
      counters: { sequence: this._sequence, queued: this._queued, scheduled: this._scheduled, emissions: this._emissions, transitions: this._transitions },
      outputs: this.outputs, faults: this.faults, flights: this.flights, history: this.history, heat: [...this.heat],
      evidence: {
        nextId: this._evidenceSeq, inputOrdinals: [...this._inputOrdinals], journal: this.journal, outputIds: this.outputEvidence,
        roots: this._roots, outputRoots: this._outputRoots, arbitrations: this.arbitrations, arbitrationsDropped: this.arbitrationsDropped
      }
    });
  }

  static fromState(state) { return restoreEngineState(state); }
}

function restoreEngineState(s) {
  const reject = message => { throw new TypeError(`RILL state: ${message}`); };
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const array = (value, limit, name) => { if (!Array.isArray(value) || value.length > limit) reject(`invalid ${name}`); return value; };
  const natural = (value, name, max = Number.MAX_SAFE_INTEGER) => { if (!integer(value, 0, max)) reject(`invalid ${name}`); return value; };
  if (!object(s) || s.format !== 'rill-state/1') reject('unsupported format');
  validateBlueprint(s.blueprint);
  if ((s.blueprint.seeds ?? []).length) reject('state blueprint must not reschedule seeds');
  if (!object(s.options) || typeof s.options.trace !== 'boolean' || typeof s.options.provenance !== 'boolean' || !integer(s.options.maxQueue, 1, 1_000_000) || !integer(s.options.maxEvents, 1, 20_000_000) || !integer(s.options.journalLimit, 8, 100_000)) reject('invalid options');
  const engine = new Engine(s.blueprint, s.options), nodes = engine._nodes;
  natural(s.tick, 'tick', MAX_TICK);
  if (typeof s.halted !== 'boolean' || !object(s.counters)) reject('invalid control state');
  const counters = s.counters;
  for (const name of ['sequence', 'queued', 'scheduled', 'emissions', 'transitions']) natural(counters[name], name);
  if (counters.emissions > engine.maxEvents + 1) reject('emission count exceeds budget');
  if (counters.scheduled > engine.maxEvents) reject('pending count exceeds budget');
  if (array(s.queues, nodes.length, 'queues').length !== nodes.length) reject('queue/node count mismatch');
  const seenSeq = new Set();
  const evidence = s.evidence;
  if (!object(evidence) || !integer(evidence.nextId, 1)) reject('invalid evidence sequence');
  const cause = value => { if (!integer(value, 1, evidence.nextId - 1)) reject('invalid evidence reference'); return value; };
  const ordinals = array(evidence.inputOrdinals, engine._sources.size, 'input ordinals');
  for (const pair of ordinals) if (!Array.isArray(pair) || pair.length !== 2 || !engine._sources.has(pair[0]) || !integer(pair[1], 1)) reject('invalid input ordinal');
  const inputOrdinals = new Map(ordinals);
  if (inputOrdinals.size !== ordinals.length) reject('duplicate input ordinal');
  const inputOrigin = (value, port) => {
    const prefix = `${port}#`;
    if (typeof value !== 'string' || value.length > 125 || !value.startsWith(prefix)) reject('invalid input identity');
    const number = value.slice(prefix.length);
    if (!integer(Number(number), 0, inputOrdinals.get(port) - 1) || String(Number(number)) !== number) reject('invalid input ordinal reference');
    return value;
  };
  // Older rill-state/1 snapshots have journal references only.
  const hasLineage = ['roots', 'outputRoots', 'arbitrations', 'arbitrationsDropped'].some(key => Object.hasOwn(evidence, key));
  let rootTick = -1;
  const seenOrigins = new Set();
  const roots = Array.from(array(hasLineage ? evidence.roots : [], MAX_ROOT_FACTS, 'physical roots'), root => {
    if (!object(root) || !integer(root.tick, rootTick < 0 ? 0 : rootTick, s.tick) || !integer(root.value)) reject('invalid physical root');
    const tile = engine._sources.get(root.port)?.tile;
    if (!tile || root.x !== tile.x || root.y !== tile.y) reject('invalid physical root source');
    rootTick = root.tick;
    const origin = inputOrigin(root.origin, root.port);
    if (seenOrigins.has(origin)) reject('duplicate physical root');
    seenOrigins.add(origin);
    return { origin, port: root.port, x: root.x, y: root.y, tick: root.tick, value: root.value };
  });
  const lineage = (value, tick) => {
    if (value === null || !hasLineage) return null;
    const ids = array(value, MAX_PACKET_ROOTS, 'root references');
    let previous = -1;
    if (!ids.length) reject('empty root references');
    for (const id of ids) {
      if (!integer(id, previous + 1, roots.length - 1) || roots[id].tick >= tick) reject('invalid root references');
      previous = id;
    }
    return [...ids];
  };
  const packet = (value, source) => {
    if (!object(value) || !integer(value.value) || !integer(value.seq, 0, counters.sequence - 1) || seenSeq.has(value.seq)) reject('invalid or duplicate queued packet');
    seenSeq.add(value.seq);
    const out = { value: value.value, seq: value.seq };
    if (engine.provenance) {
      out.cause = cause(value.cause);
      if (source) out.origin = value.origin === null || !hasLineage ? null : inputOrigin(value.origin, source);
      else out.lineage = lineage(value.lineage, s.tick);
    }
    return out;
  };
  let queued = 0, scheduled = 0;
  for (let i = 0; i < nodes.length; i++) {
    const entry = s.queues[i], node = nodes[i], t = node.tile;
    if (!object(entry) || array(entry.ingress, 4, 'ingress queues').length !== 4) reject('invalid ingress queues');
    for (let side = 0; side < 4; side++) {
      const values = array(entry.ingress[side], engine.maxQueue, 'queue');
      const unrestricted = ['track', 'cross', 'sink'].includes(t.type), binary = ['fuse', 'clash', 'gate', 'hold'].includes(t.type);
      const allowed = unrestricted || (t.type !== 'source' && (side === ((t.dir + 2) & 3) || (binary && side === ((t.dir + 3) & 3))));
      if (values.length && !allowed) reject('stored packet on an illegal ingress');
      node.queues[side].data = values.map(value => packet(value)); queued += values.length;
    }
    const values = array(entry.source, engine.maxQueue, 'source queue');
    if (values.length && t.type !== 'source') reject('source queue on non-source');
    node.sourceQueue.data = values.map(value => packet(value, t.label)); queued += values.length;
  }
  let lastAt = -1;
  for (const bucket of array(s.pending, engine.maxEvents, 'pending events')) {
    if (!Array.isArray(bucket) || bucket.length !== 2 || !integer(bucket[0], s.tick, MAX_TICK) || bucket[0] <= lastAt) reject('invalid pending clock');
    const at = bucket[0]; lastAt = at;
    const events = array(bucket[1], engine.maxEvents, 'pending bucket');
    if (!events.length) reject('empty pending bucket');
    const restored = events.map(event => {
      if (!object(event) || !integer(event.id, 0, nodes.length - 1) || !['input', 'arrival', 'release'].includes(event.kind) || !integer(event.value) || !integer(event.seq, 0, counters.sequence - 1) || seenSeq.has(event.seq)) reject('invalid or duplicate pending event');
      seenSeq.add(event.seq);
      const type = nodes[event.id].tile.type;
      if (event.kind === 'arrival' ? !integer(event.side, 0, 3) : event.side !== 4) reject('invalid pending ingress');
      if (event.kind === 'input' && type !== 'source' || event.kind === 'release' && type !== 'delay') reject('pending kind/node mismatch');
      const out = { kind: event.kind, id: event.id, side: event.side, value: event.value, seq: event.seq };
      if (engine.provenance) {
        if (event.kind === 'input') {
          out.origin = inputOrigin(event.origin, nodes[event.id].tile.label);
        } else {
          out.cause = cause(event.cause);
          out.lineage = lineage(event.lineage, at);
        }
      }
      return out;
    });
    engine._events.set(at, restored); scheduled += events.length;
    if (scheduled > engine.maxEvents) reject('pending budget exceeded');
  }
  if (queued !== counters.queued || scheduled !== counters.scheduled) reject('stored resource counts disagree');
  const active = array(s.active, nodes.length, 'active nodes');
  if (new Set(active).size !== active.length || active.some(id => !integer(id, 0, nodes.length - 1))) reject('invalid active set');
  engine._active = new Set(active);
  if (!s.halted && nodes.some(n => engine._ready(n) !== engine._active.has(n.id))) reject('active set does not match ready queues');
  const ports = new Set(nodes.filter(n => n.tile.type === 'sink').map(n => n.tile.label));
  let outputTick = -1;
  const outputs = array(s.outputs, engine.maxEvents, 'outputs').map(output => {
    if (!object(output) || !ports.has(output.port) || !integer(output.value) || !integer(output.tick, 0, s.tick) || output.tick < outputTick) reject('invalid output record');
    outputTick = output.tick; return { port: output.port, value: output.value, tick: output.tick };
  });
  const quiescentSince = Object.hasOwn(s, 'quiescentSince') ? s.quiescentSince : null;
  if (quiescentSince !== null && (
    s.halted || scheduled || active.length || !integer(quiescentSince, Math.max(0, outputTick), Math.max(0, s.tick - 1))
  )) reject('invalid quiescence onset');
  const faultCodes = new Set(['CLOCK_LIMIT', 'EVENT_LIMIT', 'ILLEGAL_INGRESS', 'QUEUE_LIMIT', 'NUMERIC_OVERFLOW', 'OPEN_CHANNEL']);
  const faults = array(s.faults, 1, 'faults').map(fault => {
    if (!object(fault) || !faultCodes.has(fault.code) || typeof fault.message !== 'string' || fault.message.length > 2048 || !integer(fault.tick, 0, s.tick)) reject('invalid fault');
    if (fault.x !== undefined && (!engine._byKey.has(key(fault.x, fault.y)) || engine._byKey.get(key(fault.x, fault.y)).tile.type !== fault.type)) reject('invalid fault location');
    return clone(fault);
  });
  if (s.halted !== (faults.length > 0)) reject('halted/fault mismatch');
  const location = event => {
    if (!object(event) || !integer(event.tick, 0, s.tick) || !integer(event.value) || !engine._byKey.has(key(event.x, event.y))) reject('invalid observed event');
  };
  const flight = event => {
    location(event);
    if (!integer(event.dir, 0, 3) || event.nx !== event.x + DIRS[event.dir][0] || event.ny !== event.y + DIRS[event.dir][1] || !engine._byKey.has(key(event.nx, event.ny))) reject('invalid recorded flight');
    return clone(event);
  };
  const flights = array(s.flights, engine.maxEvents, 'flights').map(flight);
  const history = array(s.history, 8192, 'trace history').map(event => {
    location(event);
    if (event.kind === 'emit') return flight(event);
    if (event.kind !== 'capture' || !ports.has(event.port)) reject('invalid trace capture');
    return clone(event);
  });
  const heat = array(s.heat, nodes.length, 'heat');
  for (const entry of heat) if (!Array.isArray(entry) || entry.length !== 2 || !engine._byKey.has(entry[0]) || !integer(entry[1], 1)) reject('invalid heat record');
  if (new Set(heat.map(v => v[0])).size !== heat.length) reject('duplicate heat record');
  let previousId = 0, previousTick = -1;
  const journal = array(evidence.journal, engine.journalLimit, 'evidence journal').map(event => {
    location(event);
    if (!integer(event.id, previousId + 1, evidence.nextId - 1) || event.tick < previousTick || !['input', 'emit', 'wait', 'capture'].includes(event.kind)) reject('invalid evidence event');
    previousId = event.id; previousTick = event.tick;
    if (engine._byKey.get(key(event.x, event.y)).tile.type !== event.type) reject('evidence material mismatch');
    const parents = array(event.parents, 2, 'evidence parents');
    if (new Set(parents).size !== parents.length || parents.some(p => !integer(p, 1, event.id - 1))) reject('noncausal evidence dependency');
    if (event.kind === 'input') {
      if (parents.length || event.type !== 'source' || event.port !== engine._byKey.get(key(event.x, event.y)).tile.label || typeof event.origin !== 'string' || event.origin.length > 125) reject('invalid input evidence');
    } else if (!parents.length) reject('evidence event has no parent');
    if (event.kind === 'emit') flight(event);
    if (event.kind === 'wait' && (event.type !== 'delay' || !integer(event.releaseAt, event.tick + 1, MAX_TICK * 2) || (event.releaseAt > MAX_TICK && !faults.some(f => f.code === 'CLOCK_LIMIT')))) reject('invalid delayed evidence');
    if (event.kind === 'capture' && (event.type !== 'sink' || !ports.has(event.port))) reject('invalid capture evidence');
    return clone(event);
  });
  const outputIds = array(evidence.outputIds, engine.maxEvents, 'capture identities').map(cause);
  if (outputIds.length !== (engine.provenance ? outputs.length : 0)) reject('capture identity count mismatch');
  const outputRoots = hasLineage
    ? Array.from(array(evidence.outputRoots, outputIds.length, 'capture roots'), (value, i) => lineage(value, outputs[i].tick))
    : outputIds.map(() => null);
  if (outputRoots.length !== outputIds.length) reject('capture root count mismatch');
  const arbitrationsDropped = natural(hasLineage ? evidence.arbitrationsDropped : 0, 'dropped arbitration count', counters.sequence);
  let arbitrationTick = -1, arbitrationTile = -1;
  const arbitrations = Array.from(array(hasLineage ? evidence.arbitrations : [], engine.journalLimit, 'arbitrations'), record => {
    if (!object(record) || !integer(record.tick, Math.max(0, arbitrationTick), s.tick)) reject('invalid arbitration');
    const node = engine._byKey.get(key(record.x, record.y));
    if (!node || !['track', 'sink'].includes(node.tile.type) || (record.tick === arbitrationTick && node.id <= arbitrationTile)) reject('invalid arbitration destination');
    arbitrationTick = record.tick;
    arbitrationTile = node.id;
    const arrivals = array(record.arrivals, 4, 'arbitration arrivals');
    if (arrivals.length < 2 || new Set(arrivals.map(arrival => arrival?.side)).size !== arrivals.length) reject('invalid arbitration contenders');
    let seq = -1;
    const checked = Array.from(arrivals, arrival => {
      if (!object(arrival) || !integer(arrival.side, 0, 3) || !integer(arrival.seq, seq + 1, counters.sequence - 1) || !integer(arrival.value)) reject('invalid arbitration arrival');
      const [dx, dy] = DIRS[arrival.side];
      if (arrival.x !== node.tile.x + dx || arrival.y !== node.tile.y + dy || !engine._byKey.has(key(arrival.x, arrival.y))) reject('invalid arbitration sender');
      seq = arrival.seq;
      return { x: arrival.x, y: arrival.y, seq, side: arrival.side, value: arrival.value };
    });
    return { tick: record.tick, x: node.tile.x, y: node.tile.y, arrivals: checked };
  });
  if (!engine.provenance && (journal.length || ordinals.length || roots.length || arbitrations.length || arbitrationsDropped || evidence.nextId !== 1)) reject('provenance present while disabled');
  if (!engine.trace && (flights.length || history.length || heat.length)) reject('trace present while disabled');
  engine.tick = s.tick; engine.halted = s.halted; engine.quiescentSince = quiescentSince;
  engine._sequence = counters.sequence; engine._queued = queued; engine._scheduled = scheduled;
  engine._emissions = counters.emissions; engine._transitions = counters.transitions;
  engine.outputs = outputs; engine.faults = faults; engine.flights = flights; engine.history = history; engine.heat = new Map(clone(heat));
  engine._evidenceSeq = evidence.nextId; engine._inputOrdinals = inputOrdinals; engine.journal = journal; engine.outputEvidence = outputIds;
  engine._roots = roots; engine._outputRoots = outputRoots;
  engine.arbitrations = arbitrations; engine.arbitrationsDropped = arbitrationsDropped;
  return engine;
}

export function metrics(bp) {
  validateBlueprint(bp);
  if (!bp.cells.length) return { area: 0, occupied: 0, boundingArea: 0, width: 0, height: 0, components: 0, tracks: 0, sources: 0, sinks: 0 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, tracks = 0, sources = 0, sinks = 0;
  for (const c of bp.cells) {
    minX = Math.min(minX, c.x); minY = Math.min(minY, c.y); maxX = Math.max(maxX, c.x); maxY = Math.max(maxY, c.y);
    if (c.type === 'track' || c.type === 'cross') tracks++;
    if (c.type === 'source') sources++;
    if (c.type === 'sink') sinks++;
  }
  const width = maxX - minX + 1, height = maxY - minY + 1;
  return { area: bp.cells.length, occupied: bp.cells.length, boundingArea: width * height, width, height, components: bp.cells.length - tracks, tracks, sources, sinks };
}

function checksum(bytes) {
  let hash = 0x811c9dc5;
  for (const byte of bytes) { hash ^= byte; hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64url');
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(text) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64url'));
  const decoded = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(decoded, c => c.charCodeAt(0));
}

export function encodeBlueprint(bp) {
  validateBlueprint(bp);
  const compact = {
    v: 1, w: bp.width, h: bp.height,
    c: bp.cells.map(c => [c.x, c.y, TYPES.indexOf(c.type), c.dir ?? 0, c.p ?? null, c.label ?? null]),
    s: (bp.seeds ?? []).map(s => [s.port, s.value, s.at ?? 0]),
    m: bp.meta ?? {}
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  if (bytes.length > MAX_CODE_BYTES) throw new TypeError('Blueprint code exceeds size limit');
  return `RILL1:${toBase64(bytes)}.${checksum(bytes)}`;
}

export function decodeBlueprint(code) {
  if (typeof code !== 'string' || code.length > MAX_CODE_BYTES * 1.4 + 40) throw new TypeError('Invalid or oversized blueprint code');
  const match = /^RILL1:([A-Za-z0-9_-]+)\.([a-f0-9]{8})$/.exec(code.trim());
  if (!match) throw new TypeError('Expected RILL1 blueprint code with checksum');
  const bytes = fromBase64(match[1]);
  if (bytes.length > MAX_CODE_BYTES || checksum(bytes) !== match[2]) throw new TypeError('Blueprint checksum mismatch');
  let compact;
  try { compact = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new TypeError('Malformed blueprint payload'); }
  if (!compact || compact.v !== 1 || !Array.isArray(compact.c) || compact.c.length > MAX_CELLS || !Array.isArray(compact.s) || compact.s.length > MAX_CELLS) throw new TypeError('Invalid blueprint payload');
  const cells = compact.c.map(c => {
    if (!Array.isArray(c) || c.length !== 6 || !integer(c[2], 0, TYPES.length - 1)) throw new TypeError('Invalid packed tile');
    return { x: c[0], y: c[1], type: TYPES[c[2]], dir: c[3], ...(c[4] === null ? {} : { p: c[4] }), ...(c[5] === null ? {} : { label: c[5] }) };
  });
  const seeds = compact.s.map(s => {
    if (!Array.isArray(s) || s.length !== 3) throw new TypeError('Invalid packed seed');
    return { port: s[0], value: s[1], at: s[2] };
  });
  const bp = { format: 'rill/1', width: compact.w, height: compact.h, cells, seeds, meta: compact.m ?? {} };
  validateBlueprint(bp);
  return bp;
}
