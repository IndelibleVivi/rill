import { validateSpecimen } from '../chronicle.mjs';

const maxWitnessTick = 100_000;

/** Use the same observation window when recording a witness and reopening it. */
export function witnessHorizon(entry, inputs) {
  const lastInput = inputs.reduce((last, input) => Math.max(last, input.at ?? 0), 0);
  return Math.min(maxWitnessTick, Math.max(entry.witnessBudget, lastInput + entry.budget));
}

export function buildRepairSpecimen({entry, faulty, repaired, witness, title, note}) {
  // The witness belongs to the initial machine. The current input form may have changed.
  if (!repaired || !Array.isArray(witness?.inputs) || !Number.isSafeInteger(witness.tick) || witness.tick < 0) {
    throw new TypeError('A verified repair and saved witness are required');
  }
  const cursor = witness.tick + 1;
  if (cursor > maxWitnessTick || witness.inputs.some(input => input?.at > maxWitnessTick)) {
    throw new RangeError('Witness exceeds the workbench replay limit');
  }
  return validateSpecimen({
    format: 'rill-experiment/1',
    blueprint: faulty,
    reference: repaired,
    inputs: witness.inputs,
    comparison: entry.comparison,
    cursor,
    horizon: Math.max(cursor, witnessHorizon(entry, witness.inputs)),
    title,
    note,
  });
}

/** Comparisons report an ordinal within a port, while provenance IDs use the full output stream. */
export function outputIndexAtOrdinal(outputs, {port, index}) {
  let ordinal = 0;
  return outputs.findIndex(event => event.port === port && ordinal++ === index);
}

export function outputAncestry(engine, branch, index, expected) {
  const id = engine?.outputEvidence?.[index], output = engine?.outputs[index];
  if (!id || !output || output.tick !== expected.tick || output.port !== expected.port || output.value !== expected.value) return null;
  return {...engine.ancestry(id, {limit:3000}), branch, index, id, output, lineage:engine.outputLineage(index)};
}

/** Prefer the nearest recorded upstream operation over the pass-through tiles. */
export function traceOperation(events) {
  const event = events.findLast(e => e.kind === 'wait' || e.kind === 'emit' && !['source','track','cross','delay'].includes(e.type))
    ?? events.find(e => e.kind === 'input');
  if (!event) return null;
  const inputs = event.parents.map(id => events.find(e => e.id === id)?.value);
  return {event, inputs};
}

const cellKey = ({x, y}) => `${x},${y}`;
const fromKey = ({x, y, nx, ny}) => `${x},${y}>${nx},${ny}`;
const sameCell = (a, b) => a && b && a.x === b.x && a.y === b.y;

function arrivalsAtTrack(events) {
  const byId = new Map(events.map(event => [event.id, event]));
  const arrivals = new Map();
  for (const event of events) {
    if (event.kind !== 'emit' || event.type !== 'track' || event.parents.length !== 1) continue;
    const inlet = byId.get(event.parents[0]);
    if (inlet?.kind !== 'emit' || inlet.nx !== event.x || inlet.ny !== event.y) continue;
    const coordinate = cellKey(event), at = arrivals.get(coordinate) ?? [];
    at.push({event, inlet});
    arrivals.set(coordinate, at);
  }
  return {arrivals, byId};
}

function causalRoutesFrom(inlet, byId) {
  const routes = new Map(), pending = [inlet], seen = new Set();
  while (pending.length) {
    const event = pending.pop();
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    // These operations can emit to different physical successors. A track cannot
    // demonstrate a shared fork merely because its direction was edited between runs.
    if (event.kind === 'emit' && ['gate','echo','sieve','clash'].includes(event.type)) {
      const fork = `${cellKey(event)}:${event.type}`;
      const exits = routes.get(fork) ?? new Set();
      exits.add(fromKey(event));
      routes.set(fork, exits);
    }
    for (const id of event.parents) {
      const parent = byId.get(id);
      if (parent) pending.push(parent);
    }
  }
  return routes;
}

function reconvergence(leftEvents, rightEvents) {
  const a = arrivalsAtTrack(leftEvents), b = arrivalsAtTrack(rightEvents);
  const matches = [];
  for (const [coordinate, left] of a.arrivals) {
    const right = b.arrivals.get(coordinate);
    // A recurring tile may be traversed multiple times. Avoid pairing unrelated laps.
    if (left.length !== 1 || right?.length !== 1) continue;
    const [l] = left, [r] = right;
    if (sameCell(l.inlet,r.inlet) || fromKey(l.event) !== fromKey(r.event)) continue;
    const forksA = causalRoutesFrom(l.inlet,a.byId), forksB = causalRoutesFrom(r.inlet,b.byId);
    if ([...forksA].some(([fork,exits]) => {
      const other = forksB.get(fork);
      return exits.size === 1 && other?.size === 1 && !other.has([...exits][0]);
    })) matches.push({a:l.event,b:r.event});
  }
  return matches.length === 1 ? matches[0] : {a:null,b:null};
}

function laterArrival(engine,operation,roots) {
  if (!operation || !roots.length) return null;
  const target = new Set(roots.map(root => root.origin));
  const byId = new Map(engine.journal.map(event => [event.id,event]));
  for (const event of engine.journal) {
    if (event.id <= operation.id || event.kind !== 'emit' || event.type !== 'track' || fromKey(event) !== fromKey(operation)) continue;
    const seen = new Set(), origins = new Set(), pending = [event.id];
    let verified = true;
    while (pending.length && verified && seen.size < 3000) {
      const id = pending.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const parent = byId.get(id);
      if (!parent) verified = false;
      else if (parent.kind === 'input') {
        verified = target.has(parent.origin);
        origins.add(parent.origin);
      } else pending.push(...parent.parents);
    }
    if (verified && !pending.length && origins.size === target.size) return event;
  }
  return null;
}

/** Read executed evidence for the first definite forensic difference. */
export function forensicMarks(leftEngine,rightEngine,first) {
  const reason=first?.lineage?'lineage':first?.reason;
  if (!['lineage','silent-divergence'].includes(reason)) return null;
  const marks = {
    reason, complete:false, roots:{a:[],b:[]}, operations:{a:null,b:null},
    paths:{a:[],b:[]}, outputs:{a:null,b:null}, blockedCells:[], arbitrations:{a:[],b:[]}, later:{a:null,b:null},
  };
  const paired = [['a','left',leftEngine],['b','right',rightEngine]];
  let ancestryComplete = true;
  for (const [branch,side,engine] of paired) {
    const output = first[side];
    if (!output) continue;
    const index = outputIndexAtOrdinal(engine.outputs,first);
    if (index < 0) { ancestryComplete = false; continue; }
    marks.outputs[branch] = {index,tick:output.tick};
    if (reason !== 'lineage') continue;
    const lineage = first.lineage?.[side] ?? engine.outputLineage(index);
    marks.roots[branch] = Array.isArray(lineage) ? lineage : lineage?.roots ?? [];
    const ancestry = outputAncestry(engine,branch,index,output);
    marks.paths[branch] = ancestry?.events ?? [];
    ancestryComplete &&= Boolean(ancestry?.complete && lineage?.complete !== false && marks.roots[branch].length);
  }
  if (reason === 'silent-divergence') {
    const branch = first.left ? 'b' : 'a';
    // The comparison tick comes from the observed output. It is not a timestamp
    // for when a tile became starved, so use the completed observation boundary.
    const tick = first.observedAt ?? Math.max(0,(branch === 'a' ? leftEngine : rightEngine).tick - 1);
    marks.blockedCells = (first.blockedCells ?? []).map(cell => ({...cell,branch,tick}));
    marks.complete = ancestryComplete;
  } else if (ancestryComplete) {
    const candidates = reconvergence(marks.paths.a,marks.paths.b);
    const later = {
      a:laterArrival(leftEngine,candidates.a,marks.roots.b),
      b:laterArrival(rightEngine,candidates.b,marks.roots.a),
    };
    // Require the opposite frame on both branches before marking the track.
    marks.complete = Boolean(later.a && later.b);
    if (!marks.complete) return marks;
    marks.operations = candidates;
    marks.later = later;
    for (const [branch,,engine] of paired) {
      const operation = marks.operations[branch];
      if (!operation) continue;
      const incoming = marks.paths[branch].find(event => event.id === operation.parents[0]);
      marks.arbitrations[branch] = (engine.arbitrations ?? []).filter(event =>
        sameCell(event,operation) && event.tick === incoming.tick + 1 && event.arrivals.some(arrival => sameCell(arrival,incoming)));
    }
  }
  return marks;
}

/** At a selected site, show the latest recorded same-tick arrivals in sequence order. */
export function selectedArbitration(engine,cell) {
  return cell ? engine?.arbitrations?.findLast(event => sameCell(event,cell)) : undefined;
}
