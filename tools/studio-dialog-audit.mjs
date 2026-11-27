#!/usr/bin/env node
/** Reproducible dialog/controller boundary smoke. This small DOM harness does
 * not claim browser rendering, geometry, pointer interactions or accessibility.
 * Real RILL codecs, ReplaySession validation and finite witness search execute.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDialogs } from '../src/studio/dialogs.mjs';
import { Engine, encodeBlueprint } from '../src/engine.mjs';
import { CASES } from '../src/investigations.mjs';
import { decodeSpecimen, ReplaySession } from '../src/chronicle.mjs';
import { observePair } from '../src/observation.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const elements = new Map();
const el = id => {
  if (!elements.has(id)) elements.set(id, {
    id, value: '', textContent: '', innerHTML: '', dataset: {}, hidden: false, disabled: false,
    classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, querySelectorAll() { return []; },
    select() {}, click() {}
  });
  return elements.get(id);
};
globalThis.document = { getElementById: el, createElement: () => el('temporary-download'), execCommand() {} };

const entry = CASES[0];
const getBlueprint = path => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'));
const blueprint = getBlueprint(entry.file), referenceBlueprint = getBlueprint(entry.referenceFile);
const engine = new Engine(blueprint, { trace: true, provenance: true });
for (const e of entry.witness) engine.schedule(e.port, e.value, e.at);
engine.run(29);
const state = {
  mode: 'investigation', entry, blueprint, referenceBlueprint, engine,
  experimentInputs: entry.witness, comparisonRule: entry.comparison,
  experimentTitle: '测试 <A>', experimentNote: '', experimentHorizon: 180, recordThrough: 29,
  evidence: { ...engine.ancestry(engine.outputEvidence[0]), branch: 'a', output: engine.outputs[0] }
};
const log = [];
const dialogs = createDialogs(() => state, {
  openModal: (kind, html) => { log.push(kind); el('modal-content').innerHTML = html; },
  closeModal() {}, notify: message => log.push(message), getBlueprint,
  runtimeReport: () => ({ clock: engine.tick }),
  importBlueprint(bp) { assert.deepEqual(bp, blueprint); log.push('imported'); },
  acceptSpecimen(text) { decodeSpecimen(text); log.push('specimen'); },
  setMetadata(title, note) { assert.equal(typeof title, 'string'); state.experimentTitle = title; state.experimentNote = note; },
  applySchedule(inputs, budget) { new ReplaySession(blueprint, inputs); assert.equal(budget, 180); log.push('scheduled'); },
  loadWitness(inputs, budget) {
    assert.ok(inputs.length > 0); assert.ok(budget > 0);
    const left=new Engine(blueprint),right=new Engine(referenceBlueprint);
    for(const e of inputs){left.schedule(e.port,e.value,e.at);right.schedule(e.port,e.value,e.at);}
    left.run(budget);right.run(budget);
    assert.equal(observePair(left,right,entry.comparison).equal,false,'the delivered witness really separates the frozen machines');
    log.push('witness');
  },
  revealReference() {}, newSketch() {}, revisitEvidence() {}
});

for (const name of ['showGuide', 'showTrace', 'showSchedule', 'showCaseHint', 'showCaseReference', 'showSpecimens', 'showEvidenceDetails']) {
  dialogs[name]();
  assert.ok(el('modal-content').innerHTML.length > 100, `${name} builds its view`);
}
dialogs.showTransfer();
assert.ok(el('modal-content').innerHTML.includes('RILL1:'), 'actual compact blueprint exported');
dialogs.showTransfer(true);
el('blueprint-code').value = encodeBlueprint(blueprint);
el('do-import').onclick();
assert.ok(log.includes('imported'), 'validated import crosses the explicit controller callback');

dialogs.showSpecimenExport();
const roundTrip=decodeSpecimen(el('specimen-code').value);
assert.equal(roundTrip.format, 'rill-experiment/1');
assert.deepEqual(roundTrip.blueprint,blueprint);
assert.deepEqual(roundTrip.reference,referenceBlueprint);
assert.deepEqual(roundTrip.inputs,state.experimentInputs);
assert.equal(roundTrip.cursor,engine.tick);
assert.equal(roundTrip.horizon,state.experimentHorizon);
assert.equal(el('specimen-error').hidden, true, 'valid specimen is encodable without error');

dialogs.showSchedule();
el('experiment-budget').value = '180';
el('save-schedule').onclick();
assert.ok(log.includes('scheduled'), 'schedule submission crosses the explicit validation callback');

dialogs.showCaseHint();
await el('search-witness').onclick();
assert.equal(typeof el('load-witness').onclick, 'function', 'real finite search found a witness');
el('load-witness').onclick();
assert.ok(log.includes('witness'), 'witness load crosses the explicit controller callback');

dialogs.showVerification({ ok: true, total: 1, passed: 1 }, {
  success: true, total: 1, passed: 1, metrics: { occupied: 27 }, id: entry.id
});
const repair = {id:entry.id, entry, bp:referenceBlueprint};
const witness = {inputs:entry.witness, tick:28};
state.experimentInputs = entry.ordinary;
for (const [ok, savedWitness, canExport] of [[true, null, false], [false, witness, false], [true, witness, true]]) {
  dialogs.showRepairVerification({ok, passed:ok ? 190 : 0, total:190}, {...repair, witness:savedWitness});
  assert.equal(el('modal-content').innerHTML.includes('id="save-repair-specimen"'), canExport);
  assert.ok(el('modal-content').innerHTML.includes('id="save-repair-report"'));
}
el('save-repair-specimen').onclick();
const exported = await (await fetch(el('temporary-download').href)).json();
assert.deepEqual(exported.inputs, witness.inputs, 'export the saved witness even if the input form has changed');
assert.deepEqual(exported.blueprint, blueprint);
assert.deepEqual(exported.reference, repair.bp);
const report={
  schema:'rill-studio-dialog-contract/1', generatedAt:new Date().toISOString(),
  ok: true, views: 11, import: true, specimenRoundTrip: true,
  schedule: true, actualWitnessSearch: true, harness: 'DOM contract; not a browser layout audit'
};
mkdirSync(resolve(ROOT,'reports/studio'),{recursive:true});
writeFileSync(resolve(ROOT,'reports/studio/dialog-audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
