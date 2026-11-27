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
  return {...engine.ancestry(id, {limit:3000}), branch, index, id, output};
}

/** Prefer the nearest recorded upstream operation over the pass-through tiles. */
export function traceOperation(events) {
  const event = events.findLast(e => e.kind === 'wait' || e.kind === 'emit' && !['source','track','cross','delay'].includes(e.type))
    ?? events.find(e => e.kind === 'input');
  if (!event) return null;
  const inputs = event.parents.map(id => events.find(e => e.id === id)?.value);
  return {event, inputs};
}
