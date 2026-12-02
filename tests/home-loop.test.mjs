import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine.mjs';
import { homeLoop } from '../src/studio/home.mjs';
import { bindingEvents } from '../src/studio/phase.mjs';

for (const [delay, period] of [[1, 7], [4, 10], [7, 13]]) {
  test(`home loop delay ${delay} changes actual collector period to ${period} ticks`, () => {
    const blueprint = homeLoop(delay);
    assert.ok(blueprint.cells.length <= 15);
    const engine = new Engine(blueprint, { trace: true, provenance: true }).run(80);
    assert.deepEqual(engine.faults, []);
    assert.equal(engine.idle(), false);
    const observations = bindingEvents(engine, { port: 'pulse' });
    assert.deepEqual(observations.slice(0, 3), [4, 4 + period, 4 + 2 * period]
      .map(tick => ({ tick, value: 7, port: 'pulse' })));
    assert.ok(observations.slice(1).every(({ tick }, index) => tick - observations[index].tick === period));
    const lineage = engine.outputLineage(engine.outputs.length-1);
    assert.deepEqual(lineage.roots.map(root => root.origin), ['in#0']);
  });
}
