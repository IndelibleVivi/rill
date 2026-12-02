/** Finite experiments on two copies of the user's grid. The live run stays untouched. */
import { Engine } from './engine.mjs';
import { comparisonContract } from './chronicle.mjs';
import { observePair } from './observation.mjs';

const MAX_TICKS = 2048;
const MAX_TRIALS = 24;

function* schedules(inputs, sources) {
  yield inputs;
  if (inputs.length < 4096) {
    for (const port of sources) {
      if (inputs.some(event => event.port === port)) continue;
      for (const value of [0, 1]) yield [...inputs, { port, value, at: 0 }];
    }
  }
  for (let i = 0; i < inputs.length; i++) {
    const event = inputs[i];
    for (const [field, delta] of [['at', -1], ['at', 1], ['value', -1], ['value', 1]]) {
      const next = (event[field] ?? 0) + delta;
      if (!Number.isSafeInteger(next) || next < 0 || (field === 'at' && next >= MAX_TICKS)) continue;
      yield inputs.map((item, index) => index === i ? { ...item, [field]: next } : item);
    }
  }
}

function trial(a, b, inputs, contract, end) {
  const engines = [a, b].map(bp => {
    const engine = new Engine(bp, { provenance: contract.matchLineage, maxEvents: 32768 });
    for (const input of inputs) engine.schedule(input.port, input.value, input.at ?? 0);
    return engine;
  });
  let count = 0, idle = '';
  for (let cursor = 1; cursor <= end; cursor++) {
    for (const engine of engines) engine.step();
    if (engines.some(engine => engine.halted)) return { inconclusive: true };
    const outputs = engines[0].outputs.length + engines[1].outputs.length;
    const activity = engines.map(engine => Number(engine.idle())).join('');
    if (outputs !== count || activity !== idle) {
      const observation = observePair(...engines, contract);
      if (observation.first) return { first: observation.first, cursor };
      if (observation.reason === 'lineage-unavailable') return { inconclusive: true };
    }
    count = outputs;
    idle = activity;
    if (activity === '11') break;
  }
  return {};
}

export function boundedProbe({ blueprint, reference, inputs = [], comparison, horizon = 32 }) {
  const contract = comparisonContract(comparison);
  if (!Number.isSafeInteger(horizon) || horizon < 1 || !Array.isArray(inputs) || inputs.length > 4096) throw new TypeError('Invalid probe window or schedule');
  const bPorts = new Set(reference.cells.filter(c => c.type === 'source').map(c => c.label));
  const sources = blueprint.cells.filter(c => c.type === 'source' && bPorts.has(c.label)).map(c => c.label).sort();
  const end = Math.min(MAX_TICKS, Math.max(32, horizon * 2, horizon + 32));
  let best = null, checked = 0, inconclusive = 0;
  for (const schedule of schedules(inputs, sources)) {
    if (checked >= MAX_TRIALS || best?.cursor === 1) break;
    checked++;
    const result = trial(blueprint, reference, schedule, contract, best ? best.cursor - 1 : end);
    if (result.first) best = { inputs: schedule.map(e => ({ ...e })), ...result };
    if (result.inconclusive) inconclusive++;
  }
  return { found: Boolean(best), witness: best, checked, end, inconclusive };
}
