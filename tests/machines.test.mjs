import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MASTERS, LEVELS } from '../src/fixtures.mjs';
import { runMaster, runLevel } from '../src/verify.mjs';
import { Engine, metrics } from '../src/engine.mjs';
import { makeFSM } from '../tools/build-blueprints.mjs';
const read=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
for(const m of [...MASTERS,{id:'fsm-parity',file:'blueprints/fsm-parity.json'}])test(`master ${m.id}: load the delivered physical blueprint and run its complete oracle`,async()=>{
 const result=runMaster(m.id,await read(m.file));assert.equal(result.ok,true,JSON.stringify(result.failures));assert.equal(result.passed,result.total);
});
for(const l of LEVELS)test(`campaign ${l.id}: complete reference passes and unconnected starter fails`,async()=>{
 const reference=await read(l.solutionFile),r=runLevel(l.id,reference);assert.equal(r.ok,true,JSON.stringify(r.failures));assert.equal(runLevel(l.id,await read(l.starterFile)).ok,false);assert.equal(l.referenceMetrics.area,metrics(reference).area);assert.equal(l.referenceMetrics.cycles,r.metrics.cycles);
});
test('finite-state compiler rejects malformed transition tables',()=>{
 const valid={states:2,start:0,alphabet:2,transitions:[[0,1],[1,0]],outputs:[[0,1],[1,0]]};
 for(const table of [{...valid,states:0},{...valid,start:2},{...valid,transitions:[[0,3],[1,0]]},{...valid,outputs:[[0,2],[1,0]]},{...valid,outputs:[[0],[1,0]]},{...valid,alphabet:3}])assert.throws(()=>makeFSM(table));
});
test('a new four-state table compiles to material and executes without engine changes',()=>{
 const table={states:4,start:3,alphabet:2,transitions:[[0,1],[2,3],[0,1],[2,3]],outputs:[[0,0],[0,1],[0,0],[1,0]]};
 const bp=makeFSM(table,'test-four-state');delete bp.meta;const bits=Array.from({length:32},(_,i)=>((i*31+7)^(i>>1))&1),e=new Engine(bp);bits.forEach((b,i)=>e.schedule('bit',b,i));e.run(40*700);assert.deepEqual(e.faults,[]);let q=3,states=[],outputs=[];for(const b of bits){outputs.push(table.outputs[q][b]);q=table.transitions[q][b];states.push(q);}assert.deepEqual(e.outputs.filter(o=>o.port==='q').map(o=>o.value),states);assert.deepEqual(e.outputs.filter(o=>o.port==='match').map(o=>o.value),outputs);
});
test('MUX barrier preserves safe-integer payloads without summing their values',async()=>{
 const bp=await read('blueprints/mux.json');for(const select of [0,1,2]){let e=new Engine(bp);e.schedule('a',Number.MAX_SAFE_INTEGER,0);e.schedule('b',Number.MAX_SAFE_INTEGER-1,5);e.schedule('select',select,0);e.run(250);assert.deepEqual(e.faults,[]);assert.deepEqual(e.outputs.filter(o=>o.port==='out').map(o=>o.value),[select===0?Number.MAX_SAFE_INTEGER:Number.MAX_SAFE_INTEGER-1]);}
});
