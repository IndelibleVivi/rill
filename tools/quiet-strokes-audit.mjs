#!/usr/bin/env node
/** A pointer stroke must compile into a real RILL machine, not a GUI answer. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {createStroke,gridSegment} from '../src/studio/strokes.mjs';
import {Engine} from '../src/engine.mjs';
import {runLevel} from '../src/verify.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),checks=[];
function check(name,fn){const detail=fn();checks.push({name,ok:true,...(detail||{})});}
const starter=JSON.parse(await readFile(resolve(root,'campaign/01-channel.starter.json'),'utf8'));
const anchors=structuredClone(starter.cells),isAnchor=(x,y)=>anchors.some(c=>c.x===x&&c.y===y);
const permitted={canEdit:(x,y)=>!isAnchor(x,y),canPlace:type=>type==='track'};
let ordinaryResult;
check('one sparse corner stroke solves the frozen campaign 01 oracle',()=>{
  const source=JSON.stringify(starter),stroke=createStroke(starter,permitted);
  for(const p of[{x:3,y:5},{x:17,y:5},{x:17,y:12}])stroke.push(p);
  const result=stroke.finish();ordinaryResult=result;
  assert.equal(JSON.stringify(starter),source,'The gesture cannot mutate its undo source');
  assert.equal(result.changed,true);assert.equal(result.blueprint.cells.length,22);
  assert.deepEqual(result.blueprint.cells.find(c=>c.x===17&&c.y===5),{x:17,y:5,type:'track',dir:1});
  for(const c of anchors)assert.deepEqual(result.blueprint.cells.find(v=>v.x===c.x&&v.y===c.y),c);
  const verdict=runLevel('01-channel',result.blueprint);
  assert.equal(verdict.ok,true,JSON.stringify(verdict.failures));assert.equal(verdict.passed,4);assert.equal(verdict.metrics.cycles,36);
  return{verdict:{passed:verdict.passed,total:verdict.total,cycles:verdict.metrics.cycles,cells:result.blueprint.cells.length}};
});
check('an independently bent route also passes; there is no reference-shape recognition',()=>{
  const stroke=createStroke(starter,permitted);
  for(const p of[{x:3,y:5},{x:12,y:5},{x:12,y:12},{x:17,y:12}])stroke.push(p);
  const result=stroke.finish(),verdict=runLevel('01-channel',result.blueprint);
  assert.equal(verdict.ok,true,JSON.stringify(verdict.failures));
  assert.notDeepEqual(result.blueprint.cells,ordinaryResult.blueprint.cells);
});
check('directions are inferred from ordered samples, including upward and left turns',()=>{
  const bp={format:'rill/1',width:14,height:10,cells:[{x:6,y:6,type:'source',dir:0,label:'in'},{x:2,y:2,type:'sink',dir:0,label:'out'}],seeds:[]};
  const stroke=createStroke(bp,{canEdit:(x,y,c)=>!c});
  for(const p of[{x:6,y:6},{x:9,y:6},{x:9,y:2},{x:2,y:2}])stroke.push(p);
  const built=stroke.finish().blueprint,engine=new Engine(built,{trace:true});
  for(const [i,value]of[0,1,65535,7].entries())engine.schedule('in',value,i*2);
  engine.run(100);assert.deepEqual(engine.faults,[]);assert.deepEqual(engine.outputs.map(o=>o.value),[0,1,65535,7]);
  assert.equal(built.cells.find(c=>c.x===9&&c.y===6).dir,3);assert.equal(built.cells.find(c=>c.x===9&&c.y===2).dir,2);
});
check('retracing the same stroke rolls its temporary tail back',()=>{
  const stroke=createStroke(starter,permitted);stroke.push({x:3,y:5});stroke.push({x:12,y:5});stroke.push({x:8,y:5});
  const result=stroke.finish();assert.equal(result.path.at(-1).x,8);assert.equal(result.blueprint.cells.some(c=>c.type==='track'&&c.x>8),false);
  assert.equal(result.blueprint.cells.find(c=>c.x===8&&c.y===5).dir,0);
});
check('right-drag erasure removes drawn rails but preserves locked I/O anchors',()=>{
  const stroke=createStroke(ordinaryResult.blueprint,{type:'erase',canEdit:permitted.canEdit});
  for(const p of[{x:3,y:5},{x:17,y:5},{x:17,y:12}])stroke.push(p);
  assert.deepEqual(stroke.finish().blueprint.cells,starter.cells);
});
check('locked investigation tiles and disallowed materials cannot be painted through',()=>{
  const source={format:'rill/1',width:8,height:8,cells:[{x:3,y:3,type:'hold',dir:0}],seeds:[]};
  const locked=createStroke(source,{type:'erase',canEdit:()=>false});locked.push({x:3,y:3});assert.equal(locked.finish().changed,false);
  const denied=createStroke(source,{type:'fuse',canPlace:()=>false});denied.push({x:2,y:3});assert.equal(denied.finish().changed,false);
  const through=createStroke(source);through.push({x:1,y:3});through.push({x:5,y:3});assert.equal(through.finish().blueprint.cells.find(c=>c.x===3&&c.y===3).type,'hold');
});
check('empty, outside-board, malformed and runaway pointer samples do not build cells',()=>{
  const stroke=createStroke(starter,permitted);
  for(const p of[{x:-1,y:0},{x:20,y:3},{x:NaN,y:2},{x:3.5,y:2}])assert.equal(stroke.push(p),false);
  assert.equal(stroke.finish().changed,false);assert.deepEqual(gridSegment({x:0,y:0},{x:10000,y:0}),[]);
});
check('sparse diagonal samples remain strictly orthogonally adjacent',()=>{
  for(const [from,to] of [[{x:0,y:0},{x:7,y:3}],[{x:9,y:8},{x:2,y:1}],[{x:1,y:8},{x:8,y:1}]]){
    const points=[from,...gridSegment(from,to)];assert.deepEqual(points.at(-1),to);
    for(let i=1;i<points.length;i++)assert.equal(Math.abs(points[i].x-points[i-1].x)+Math.abs(points[i].y-points[i-1].y),1);
  }
});
check('a broken drag remains a broken real machine and cannot pass the oracle',()=>{
  const stroke=createStroke(starter,permitted);stroke.push({x:3,y:5});stroke.push({x:10,y:5});
  assert.equal(runLevel('01-channel',stroke.finish().blueprint).ok,false);
});
const report={schema:'rill-quiet-strokes-audit/1',generatedAt:new Date().toISOString(),ok:true,checks,scope:'production gesture compiler + original frozen Engine and runLevel; not a browser pointer hit-test'};
await mkdir(resolve(root,'reports/quiet'),{recursive:true});await writeFile(resolve(root,'reports/quiet/strokes-audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ok:true,checks:checks.length,campaign01:'4/4',report:'reports/quiet/strokes-audit.json'},null,2));
