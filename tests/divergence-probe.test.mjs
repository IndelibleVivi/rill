import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boundedProbe } from '../src/divergence-probe.mjs';
import { Engine } from '../src/engine.mjs';
import { observePair } from '../src/observation.mjs';

const pair = id => ['faulty','reference'].map(side => JSON.parse(readFileSync(new URL(`../investigations/${id}.${side}.json`,import.meta.url))));
function replay(experiment, witness, cursor) {
  const machines = [experiment.blueprint,experiment.reference].map(bp => {
    const engine=new Engine(bp,{provenance:true});
    for(const e of witness.inputs)engine.schedule(e.port,e.value,e.at);
    return engine.run(cursor);
  });
  return observePair(...machines,experiment.comparison);
}

test('a bounded probe extends a seeded window to the first observable phase difference',()=>{
  const [blueprint,reference]=pair('05-returns');
  const experiment={blueprint,reference,inputs:[],comparison:{matchTick:true},horizon:6};
  const result=boundedProbe(experiment);
  assert.equal(result.found,true);
  const w=result.witness;
  assert.equal(w.cursor,22);
  assert.equal(replay(experiment,w,w.cursor-1).equal,true);
  assert.equal(replay(experiment,w,w.cursor).first.tick,21);
  assert.ok(result.checked<=24&&result.end<=2048);
});

test('a custom schedule changes one field and preserves the user’s experiment',()=>{
  const [blueprint,reference]=pair('01-permission');
  const inputs=[{port:'data',value:7,at:0},{port:'release',value:0,at:0}];
  const experiment={blueprint,reference,inputs,comparison:{value:true},horizon:10};
  const before=structuredClone(experiment),result=boundedProbe(experiment);
  assert.equal(result.found,true);
  assert.deepEqual(experiment,before);
  assert.notDeepEqual(result.witness.inputs,inputs);
  assert.equal(replay(experiment,result.witness,result.witness.cursor).first.reason,'value');
  assert.notEqual(replay(experiment,result.witness,result.witness.cursor-1).equal,false);
  const identical=boundedProbe({...experiment,reference:blueprint});
  assert.equal(identical.found,false);
  assert.ok(identical.checked>1);
});
