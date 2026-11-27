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
const key = (x, y) => `${x},${y}`;
const integer = (n, lo = 0, hi = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const fail = message => { throw new TypeError(`RILL blueprint: ${message}`); };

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
  constructor(bp, { trace = false, maxQueue = 4096, maxEvents = 2_000_000 } = {}) {
    validateBlueprint(bp);
    if (!integer(maxQueue, 1, 1_000_000) || !integer(maxEvents, 1, 20_000_000)) throw new TypeError('Invalid engine resource limits');
    this.width = bp.width;
    this.height = bp.height;
    this.tick = 0;
    this.trace = Boolean(trace);
    this.maxQueue = maxQueue;
    this.maxEvents = maxEvents;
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
    this._schedule(at, { kind: 'input', id: this._sources.get(port).id, value, side: 4 });
    return this;
  }

  _fault(code, message, tile = null) {
    if (this.halted) return;
    this.faults.push({ code, message, tick: this.tick, ...(tile ? { x: tile.x, y: tile.y, type: tile.type } : {}) });
    this.halted = true;
  }

  _schedule(at, event) {
    if (!integer(at, 0, MAX_TICK)) { this._fault('CLOCK_LIMIT', 'Scheduled arrival exceeds the clock limit'); return; }
    if (this._scheduled >= this.maxEvents) { this._fault('EVENT_LIMIT', 'Too many pending events'); return; }
    event.seq = this._sequence++;
    const bucket = this._events.get(at);
    if (bucket) bucket.push(event); else this._events.set(at, [event]);
    this._scheduled++;
  }

  _enqueue(node, side, value, seq) {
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
    queue.push({ value, seq });
    this._queued++;
    this._active.add(node.id);
  }

  _take(queue) { this._queued--; return queue.take().value; }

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

  _emit(node, dir, value) {
    if (this.halted) return;
    if (!integer(value)) { this._fault('NUMERIC_OVERFLOW', 'Charge left the nonnegative safe-integer domain', node.tile); return; }
    if (++this._emissions > this.maxEvents) { this._fault('EVENT_LIMIT', 'Emission budget exhausted', node.tile); return; }
    const { x, y } = node.tile;
    const [dx, dy] = DIRS[dir];
    const nx = x + dx, ny = y + dy;
    const dest = this._byKey.get(key(nx, ny));
    if (!dest) { this._fault('OPEN_CHANNEL', `No tile at ${nx},${ny}`, node.tile); return; }
    this._schedule(this.tick + 1, { kind: 'arrival', id: dest.id, side: (dir + 2) & 3, value });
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
    let a, v;
    switch (t.type) {
      case 'source': this._emit(node, F, this._take(node.sourceQueue)); break;
      case 'track': this._emit(node, F, this._take(this._oldest(node))); break;
      case 'cross':
        for (let side = 0; side < 4; side++) if (node.queues[side].length) this._emit(node, (side + 2) & 3, this._take(node.queues[side]));
        break;
      case 'echo': a = this._take(b); this._emit(node, F, a); this._emit(node, R, a); break;
      case 'fuse': a = this._take(b); v = this._take(l); this._emit(node, F, a + v); break;
      case 'sieve': a = this._take(b); this._emit(node, F, a % t.p); this._emit(node, R, Math.floor(a / t.p)); break;
      case 'clash': a = this._take(b); v = this._take(l); this._emit(node, F, Math.min(a, v)); this._emit(node, R, Math.abs(a - v)); break;
      case 'gate': a = this._take(b); v = this._take(l); this._emit(node, v === 0 ? F : R, a); break;
      case 'hold': a = this._take(b); this._take(l); this._emit(node, F, a); break;
      case 'delay': a = this._take(b); this._schedule(this.tick + t.p, { kind: 'release', id: node.id, value: a, side: 4 }); break;
      case 'stamp': this._take(b); this._emit(node, F, t.p); break;
      case 'sink':
        a = this._take(this._oldest(node));
        this.outputs.push({ port: t.label, value: a, tick: this.tick });
        this._record({ kind: 'capture', x: t.x, y: t.y, type: 'sink', port: t.label, value: a, tick: this.tick });
        break;
    }
    if (this._ready(node)) this._active.add(node.id);
  }

  step() {
    if (this.halted) return this;
    if (this.tick >= MAX_TICK) { this._fault('CLOCK_LIMIT', 'Clock limit reached'); return this; }
    this.flights = [];
    const arrivals = this._events.get(this.tick);
    if (arrivals) {
      this._events.delete(this.tick);
      this._scheduled -= arrivals.length;
      arrivals.sort((a, b) => a.id - b.id || a.side - b.side || a.seq - b.seq);
      for (const event of arrivals) {
        if (this.halted) break;
        const node = this._nodes[event.id];
        if (event.kind === 'release') this._emit(node, node.tile.dir, event.value);
        else this._enqueue(node, event.side, event.value, event.seq);
      }
    }
    const frontier = [...this._active].sort((a, b) => a - b);
    this._active.clear();
    for (const id of frontier) {
      if (this.halted) break;
      this._transition(this._nodes[id]);
    }
    if (!this.halted) this.tick++;
    return this;
  }

  run(count) {
    if (!integer(count, 0, MAX_TICK)) throw new TypeError('Run count must be a bounded nonnegative integer');
    for (let i = 0; i < count && !this.halted; i++) this.step();
    return this;
  }

  idle() { return this.halted || (this._events.size === 0 && this._active.size === 0); }

  inspect(x, y) {
    const node = this._byKey.get(key(x, y));
    if (!node) return null;
    const pending = [];
    for (const [at, events] of this._events) for (const e of events) if (e.id === node.id) pending.push({ at, kind: e.kind, value: e.value, side: e.side });
    pending.sort((a, b) => a.at - b.at || a.side - b.side);
    return { tile: node.tile, queues: node.queues.map(q => q.values()), sourceQueue: node.sourceQueue.values(), pending };
  }

  snapshot() {
    return { tick: this.tick, outputs: this.outputs, flights: this.flights, faults: this.faults, active: this._active.size, waiting: this._queued, pending: this._scheduled, transitions: this._transitions, emissions: this._emissions, halted: this.halted, idle: this.idle() };
  }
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
