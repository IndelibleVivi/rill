import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareOutputs, decodeSpecimen, encodeSpecimen, ReplaySession } from '../src/chronicle.mjs';
import { CASES } from '../src/investigations.mjs';
import { buildRepairSpecimen } from '../src/studio/evidence.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));

for (const entry of CASES) {
  test(`a solved ${entry.id} can travel with its witness and the player's actual repair`, () => {
    const faulty = read(entry.file), repaired = read(entry.referenceFile);
    const inputs = structuredClone(entry.witness);
    if (entry.id === '01-permission') inputs.find(e => e.port === 'release').value = 1;
    const original = new ReplaySession(faulty, inputs);
    const reference = new ReplaySession(repaired, inputs);
    const divergence = compareOutputs(original.seek(entry.witnessBudget).outputs,
      reference.seek(entry.witnessBudget).outputs, entry.comparison).first;
    assert.ok(divergence);

    if (entry.id === '03-overtake') {
      // Adding the same delay on both paths is another legal repair for this sequence contract.
      for (const p of entry.editable) repaired.cells.find(c => c.x === p.x && c.y === p.y).p += 2;
    }
    const witness = {inputs, tick:divergence.tick};
    const file = buildRepairSpecimen({entry, faulty, repaired, witness, title:entry.id, note:''});
    const reopened = decodeSpecimen(encodeSpecimen(file));
    assert.deepEqual(reopened.blueprint, faulty);
    assert.deepEqual(reopened.reference, repaired);
    assert.deepEqual(reopened.inputs, inputs);
    assert.deepEqual(reopened.comparison, entry.comparison);
    assert.equal(reopened.cursor, divergence.tick + 1);
    assert.ok(reopened.horizon >= entry.witnessBudget);

    const replays = [reopened.blueprint, reopened.reference].map(bp => new ReplaySession(bp, reopened.inputs));
    if (entry.id === '01-permission') {
      assert.deepEqual(replays.map(r => r.seek(reopened.cursor).outputs[0]), [
        {port:'out', value:8, tick:28}, {port:'out', value:7, tick:28},
      ]);
    }
    const [a,b] = replays.map(r => r.seek(reopened.horizon).outputs);
    assert.equal(compareOutputs(a,b,reopened.comparison).equal, false);
  });
}

test('a missing witness or one outside the Archive replay limit cannot produce a download', () => {
  const entry = CASES[0];
  const grids = {entry, faulty:read(entry.file), repaired:read(entry.referenceFile)};
  assert.throws(() => buildRepairSpecimen(grids), TypeError);
  assert.throws(() => buildRepairSpecimen({...grids, witness:{inputs:[], tick:100000}}), RangeError);
  const late = [{port:'data', value:0, at:100001}];
  assert.throws(() => buildRepairSpecimen({...grids, witness:{inputs:late, tick:28}}), RangeError);
});
