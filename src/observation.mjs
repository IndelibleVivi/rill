/** Interpret a finite observation without mistaking unfinished output for failure. */
import { Engine } from './engine.mjs';
import { compareOutputs } from './chronicle.mjs';

const copy = value => JSON.parse(JSON.stringify(value));

export function observePair(leftEngine, rightEngine, rule = {}) {
  if (!(leftEngine instanceof Engine) || !(rightEngine instanceof Engine)) throw new TypeError('Observation requires two actual RILL engines');
  const comparison = compareOutputs(leftEngine.outputs, rightEngine.outputs, rule);
  if (leftEngine.faults.length || rightEngine.faults.length) {
    return { ...comparison, equal: null, first: null, blocked: true, pending: false, reason: 'fault', pendingDifferences: [], faults: { left: copy(leftEngine.faults), right: copy(rightEngine.faults) } };
  }
  const unfinished = [leftEngine, rightEngine].some(engine => {
    const state = engine.snapshot();
    return !engine.idle() || state.pending > 0 || state.waiting > 0;
  });
  if (comparison.comparison.timing === 'sequence' && unfinished) {
    const pendingDifferences = comparison.differences.filter(d => d.reason === 'missing-left' || d.reason === 'missing-right');
    const definite = comparison.differences.filter(d => d.reason !== 'missing-left' && d.reason !== 'missing-right');
    if (pendingDifferences.length && !definite.length) return { ...comparison, equal: null, first: null, blocked: false, pending: true, reason: 'incomplete-prefix', pendingDifferences };
    if (pendingDifferences.length) return { ...comparison, equal: false, first: definite[0], differences: definite, blocked: false, pending: false, reason: 'divergence', pendingDifferences };
  }
  return { ...comparison, blocked: false, pending: false, reason: comparison.equal ? 'equal' : 'divergence', pendingDifferences: [] };
}
