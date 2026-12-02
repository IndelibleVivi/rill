import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CASES, runInvestigation, validateInvestigation, simulateInvestigation, compareInvestigationOutputs, findWitness, investigationCandidates } from '../src/investigations.mjs';

import { observePair } from '../src/observation.mjs';

const root=new URL('../',import.meta.url),clone=v=>JSON.parse(JSON.stringify(v));
const grids=new Map();
for(const c of CASES)grids.set(c.id,{bad:JSON.parse(await readFile(new URL(c.file,root),'utf8')),good:JSON.parse(await readFile(new URL(c.referenceFile,root),'utf8'))});

for(const c of CASES){
  const {bad,good}=grids.get(c.id);
  test(`${c.id}: reference JSON satisfies independent material contract`,()=>{
    const r=runInvestigation(c.id,good);assert.equal(r.ok,true,JSON.stringify(r.failures));assert.equal(r.passed,r.total);assert.ok(r.total>=9);
  });
  test(`${c.id}: authored fault is executable and rejected`,()=>{
    const e=simulateInvestigation(bad,c.witness,c.witnessBudget);assert.deepEqual(e.faults,[]);
    const r=runInvestigation(c.id,bad);assert.equal(r.ok,false);assert.ok(r.passed<r.total);
  });
  test(`${c.id}: ordinary observation agrees; declared witness disagrees`,()=>{
    const ordinary=[bad,good].map(bp=>simulateInvestigation(bp,c.ordinary,c.ordinaryBudget,{provenance:true}));
    assert.equal(observePair(...ordinary,c.initialComparison ?? c.comparison).equal,true);
    const witness=[bad,good].map(bp=>simulateInvestigation(bp,c.witness,c.witnessBudget,{provenance:true}));
    assert.equal(observePair(...witness,c.comparison).equal,false);
    assert.equal(ordinary.every(e=>!e.faults.length)&&witness.every(e=>!e.faults.length),true);
  });
  test(`${c.id}: bounded witness is first in the explicitly enumerated family`,()=>{
    const result=findWitness(c.id,bad,good);assert.equal(result.found,true);assert.equal(result.minimality.global,false);
    const candidates=investigationCandidates(c.id);assert.equal(result.domain.candidates,candidates.length);
    for(let i=0;i<result.checked-1;i++){
      const item=candidates[i],a=simulateInvestigation(bad,item.inputs,item.budget,{provenance:true}),b=simulateInvestigation(good,item.inputs,item.budget,{provenance:true});
      assert.equal(observePair(a,b,c.comparison).equal,true,`earlier candidate ${i}`);assert.deepEqual(a.faults,b.faults);
    }
    assert.deepEqual(result.inputs,candidates[result.checked-1].inputs);
  });
  test(`${c.id}: obvious substitute programs and forged metadata are rejected`,()=>{
    const empty={...clone(good),cells:[]};assert.equal(runInvestigation(c.id,empty).ok,false);
    const seeded=clone(good);seeded.seeds.push({port:good.cells.find(c=>c.type==='source').label,value:7,at:0});assert.equal(runInvestigation(c.id,seeded).ok,false);
    const renamed=clone(good);renamed.cells.find(c=>c.type==='sink').label='out-precomputed';assert.equal(runInvestigation(c.id,renamed).ok,false);
    const moved=clone(good);moved.width++;assert.equal(runInvestigation(c.id,moved).ok,false);
    const forged=clone(bad);forged.meta={id:'solved',title:'Reference',expected:[7],passed:true,answer:c.answer};assert.equal(runInvestigation(c.id,forged).ok,false);
    const constant=clone(good),p=c.editable[0],cell=constant.cells.find(c=>c.x===p.x&&c.y===p.y);cell.type='stamp';cell.p=7;
    assert.equal(runInvestigation(c.id,constant).ok,false);
  });
}

test('03/04/06: equivalent repairs with additional common latency are accepted',()=>{
  for(const id of ['03-overtake','04-mux','06-twin-sevens']){const c=CASES.find(c=>c.id===id),bp=clone(grids.get(id).good);
    for(const p of c.editable)bp.cells.find(cell=>cell.x===p.x&&cell.y===p.y).p+=2;
    assert.notDeepEqual(bp,grids.get(id).good);assert.equal(runInvestigation(id,bp).ok,true);
  }
});
test('metadata and cell array ordering do not define a solution',()=>{
  for(const c of CASES){const bp=clone(grids.get(c.id).good);bp.cells.reverse();bp.meta={note:'an independently rediscovered machine'};assert.equal(runInvestigation(c.id,bp).ok,true);}
});
test('sequence equality permits latency differences; exact equality detects them',()=>{
  const a=[{port:'out',value:0,tick:8},{port:'out',value:0,tick:9}],b=[{port:'out',value:0,tick:13},{port:'out',value:0,tick:14}];
  assert.equal(compareInvestigationOutputs(a,b,{timing:'sequence'}).equal,true);
  assert.equal(compareInvestigationOutputs(a,b,{timing:'exact'}).first.reason,'time');
  assert.equal(compareInvestigationOutputs(a,b.slice(0,1),{timing:'sequence'}).first.reason,'missing');
});
test('crossing compares independent lanes rather than global event interleaving',()=>{
  const a=[{port:'east',value:3,tick:8},{port:'south',value:9,tick:8}],b=[a[1],a[0]];
  assert.equal(compareInvestigationOutputs(a,b,{timing:'exact'}).equal,true);
});
test('finale is explicit about its short ordinary prefix and long observation',()=>{
  const c=CASES.find(c=>c.id==='05-returns');assert.equal(c.ordinaryBudget,6);assert.deepEqual(c.ordinary,c.witness);
  const result=findWitness(c.id,grids.get(c.id).bad,grids.get(c.id).good);assert.equal(result.budget,22);assert.equal(result.comparison.first.tick,21);
  const r=runInvestigation(c.id,grids.get(c.id).good);assert.equal(r.longRun.ticks,10000);assert.ok(r.longRun.maxLiveDroplets<=4);assert.equal(r.longRun.outputEvents,1115);
});
test('a matching machine exhausts its finite family without claiming global equivalence',()=>{
  const c=CASES[2],bp=grids.get(c.id).good,r=findWitness(c.id,bp,bp);assert.equal(r.found,false);assert.equal(r.checked,r.domain.candidates);assert.equal(r.minimality.global,false);
});
test('invalid repair parameters and untrusted additions fail before running',()=>{
  const c=CASES[2],bp=clone(grids.get(c.id).good);bp.cells.find(x=>x.type==='delay').p=257;assert.throws(()=>validateInvestigation(c.id,bp),/256/);
  assert.throws(()=>simulateInvestigation(grids.get(c.id).good,[],100001),/horizon/);
});

test('06: exact public records match and only the real origin order is crossed', () => {
  const c = CASES.find(c => c.id === '06-twin-sevens'), {bad, good} = grids.get(c.id);
  const pair = inputs => [bad, good].map(bp => simulateInvestigation(bp, inputs, c.witnessBudget, {provenance: true, journalLimit: 8}));
  const [a, b] = pair(c.witness);
  const expected = [{port:'out', value:7, tick:22}, {port:'out', value:7, tick:23}];
  assert.deepEqual(a.outputs, expected);
  assert.deepEqual(b.outputs, expected);
  assert.equal(observePair(a, b, {timing:'exact'}).equal, true);
  const lineage = observePair(a, b, c.comparison);
  assert.equal(lineage.first.reason, 'lineage');
  assert.deepEqual([a, b].map(engine => engine.outputs.map((_, index) => engine.outputLineage(index).roots.map(r => r.origin).sort())), [
    [['choice#1','data#1'], ['choice#0','data#0']],
    [['choice#0','data#0'], ['choice#1','data#1']],
  ]);
  assert.equal(observePair(...pair(c.witness.map(event => ({...event, at: event.at ? 8 : 0}))), c.comparison).equal, true);

  const fakeRepair = clone(bad);
  fakeRepair.cells.find(cell => cell.type === 'delay').p -= 1;
  assert.equal(runInvestigation(c.id, fakeRepair).ok, false);
  const alternative = clone(good);
  for (const cell of alternative.cells.filter(cell => cell.type === 'delay')) cell.p += 247;
  assert.equal(runInvestigation(c.id, alternative).ok, true);
});
