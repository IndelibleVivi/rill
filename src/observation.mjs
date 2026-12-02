/** Interpret a finite observation against the remaining work on the missing lane. */
import { Engine } from './engine.mjs';
import { compareOutputs, comparisonContract } from './chronicle.mjs';

const copy = value => JSON.parse(JSON.stringify(value));

export function observePair(leftEngine, rightEngine, rule = {}) {
  if (!(leftEngine instanceof Engine) || !(rightEngine instanceof Engine)) throw new TypeError('Observation requires two actual RILL engines');
  if (leftEngine.faults.length || rightEngine.faults.length) {
    const comparison = comparisonContract(rule);
    const ports = comparison.ports ? new Set(comparison.ports) : null;
    const count = engine => engine.outputs.reduce((total, { port }) =>
      total + Number(ports ? ports.has(port) : !port.startsWith('_')), 0);
    return {
      comparison, leftCount: count(leftEngine), rightCount: count(rightEngine),
      equal: null, first: null, differences: [], blocked: true, pending: false,
      reason: 'fault', pendingDifferences: [], faults: { left: copy(leftEngine.faults), right: copy(rightEngine.faults) },
    };
  }
  const engines = { left: leftEngine, right: rightEngine };
  const status = {};
  const comparison = compareOutputs(leftEngine.outputs, rightEngine.outputs, rule, {
    lineage: {
      left: index => leftEngine.outputLineage(index),
      right: index => rightEngine.outputLineage(index),
    },
    classifyMissing(side, emitted, contract) {
      const engine = engines[side];
      const state = status[side] ??= engine.quiescence();
      if (state.quiescent) return {
        reason: 'silent-divergence',
        observedAt: Math.max(emitted.tick, engine.quiescentSince ?? engine.tick - 1),
        blockedCells: copy(state.blockedCells),
      };
      // Engine.tick is the next tick to execute. Once past an exact arrival, that arrival is impossible.
      if (contract.matchTick && engine.tick > emitted.tick) return { reason: `missing-${side}` };
      return null;
    },
  });
  return { ...comparison, blocked: false, pending: comparison.reason === 'incomplete-prefix' };
}
