import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Engine } from '../src/engine.mjs';
import { bindingEvents, phaseReading } from '../src/studio/phase.mjs';
import { scoreStep } from '../src/studio/foley.mjs';
import { renderField } from '../src/studio/renderer.mjs';
import { CanvasRecorder } from '../tools/canvas-recorder.mjs';

const board = cells => ({format:'rill/1',width:43,height:14,cells,seeds:[]});
const cell = (x,y,type,dir=0,extra={}) => ({x,y,type,dir,...extra});
const traced = (bp,options) => new Engine(bp,{trace:true,provenance:true,...options});
const rhythm = JSON.parse(readFileSync(new URL('../blueprints/rhythm.json',import.meta.url),'utf8'));
const camera = { x:20,y:16,scale:10 };
const render = (blueprint,engine,bindings,options = {},now = 0) => {
  const canvas = new CanvasRecorder(600,300);
  const info=renderField(canvas,{width:600,height:300,camera,english:true,reducedMotion:true,
    blueprint,engine,instrument:{enabled:true,bindings,pitchMode:'channel'},
    phaseRect:{x:448,y:170,width:150,height:124},...options},now);
  return {svg:canvas.toSVG(),info};
};

test('33-tile rhythm keeps the three original streams and can address independent collector pitches', () => {
  const engine=traced(rhythm).run(60), before=engine.exportState();
  const bindings=[{port:'pulse0',pitch:2},{port:'pulse1',pitch:3},{port:'pulse2',pitch:4}];
  const reading=phaseReading(engine,null,bindings);
  assert.equal(rhythm.cells.length,33);
  assert.deepEqual(reading.map(c=>c.a.interval),[11,13,17]);
  assert.deepEqual(reading.map(c=>c.period),[11,11,11]);
  assert.deepEqual(reading.map(c=>c.a.events.slice(0,2).map(({value,tick})=>[value,tick])),
    [[[1,5],[1,16]],[[2,5],[2,18]],[[3,5],[3,22]]]);
  const tick=5, arrivals=bindings.flatMap(binding=>bindingEvents(engine,binding,{fromTick:tick}).filter(e=>e.tick===tick));
  for (const [pitchMode,pitches] of [['channel',[550,660,440*5/3]],['value',[495,550,660]]]) {
    const instrument={enabled:true,bindings,pitchMode};
    assert.deepEqual(scoreStep({tick,arrivals,instrument}).filter(note=>note.family==='collector').map(note=>note.hz),pitches);
  }
  const rendered=render(rhythm,engine,bindings);
  assert.equal(rendered.info.animationActive,false);
  assert.equal(rendered.svg,render(rhythm,engine,bindings,{},500).svg);
  assert.deepEqual(engine.exportState(),before);
});

test('ongoing 17T and 19T streams drift and reunite on one actual phase clock', () => {
  const slow=structuredClone(rhythm);
  slow.cells.find(c=>c.type==='delay'&&c.p===9).p=11;
  const a=traced(rhythm).run(101), b=traced(slow).run(101);
  const bindings=[{port:'pulse2',pitch:0}];
  const [drift]=phaseReading(a,b,bindings);
  assert.deepEqual([drift.phaseOrigin,drift.period,drift.a.interval,drift.b.interval],[5,17,17,19]);
  assert.deepEqual([drift.a.latest.tick,drift.b.latest.tick,drift.phaseDelta],[90,100,-10]);
  assert.notEqual((drift.a.latest.tick-5)%17,(drift.b.latest.tick-5)%17);
  assert.equal(phaseReading(a,b,bindings,false)[0].b,null);
  a.run(228);b.run(228);
  const [reunion]=phaseReading(a,b,bindings);
  assert.deepEqual([reunion.a.latest.tick,reunion.b.latest.tick,reunion.phaseDelta,reunion.period],[328,328,0,17]);
  const {svg,info}=render(rhythm,a,bindings,{referenceEngine:b});
  assert.match(svg,/>A 17T @T328</);
  assert.match(svg,/>B 19T @T328</);
  assert.match(svg,/>Δ 0T</);
  const latest=info.phase.points.filter(point=>point.latest);
  assert.deepEqual(latest.map(({side,tick,phaseTick,angle})=>[side,tick,phaseTick,angle]),
    [['a',328,0,-Math.PI/2],['b',328,0,-Math.PI/2]]);
  const {dial}=info.phase, [left,right]=latest, markerRadius=Math.max(1.4,Math.min(3.6,dial.diameter*.015));
  assert.equal(left.x,dial.x);
  assert.equal(right.x,dial.x);
  assert.ok(right.y<left.y && left.y<dial.y);
  assert.equal(info.phase.sectors[0].phaseTicks,0);
  const rounded=value=>+value.toFixed(4);
  const paths=svg.match(/<path [^>]+/g);
  assert.ok(paths.some(path=>path.includes(`d="M${rounded(left.x+markerRadius)} ${rounded(left.y)} A${markerRadius} `)&&path.includes('fill="#9e3528"')));
  assert.ok(paths.some(path=>path.includes(`d="M${rounded(right.x)} ${rounded(right.y-markerRadius)} L${rounded(right.x+markerRadius)} ${rounded(right.y)}`)&&path.includes('stroke="#345e82"')));
  const driftPhase=render(rhythm,traced(rhythm).run(101),bindings,{referenceEngine:traced(slow).run(101)}).info.phase;
  assert.equal(driftPhase.sectors[0].phaseTicks,7);
  assert.notEqual(...driftPhase.points.filter(point=>point.latest).map(point=>point.angle));
});

test('arbitrary named collector and probe first events use executed clocks and show mixed intervals', () => {
  const bp=board([cell(0,0,'source',0,{label:'source'}),cell(1,0,'delay',0,{p:3}),cell(2,0,'sink',0,{label:'water meter'})]);
  const engine=traced(bp).schedule('source',0,0).schedule('source',3,2).schedule('source',1,8);
  const bindings=[{port:'water meter',pitch:0},{x:1,y:0,pitch:1},{x:2,y:0,pitch:2}];
  engine.step();
  assert.deepEqual(bindingEvents(engine,bindings[1]),[]);
  engine.step();
  const [,probe]=phaseReading(engine,null,bindings);
  assert.deepEqual(probe.a.latest,{tick:1,value:0,x:1,y:0,side:2});
  assert.equal(probe.period,null);
  assert.match(render(bp,engine,bindings.slice(1,2)).svg,/>A — @T1</);
  engine.run(16);
  assert.deepEqual(bindingEvents(engine,bindings[2]).map(({tick,value})=>[tick,value]),[[5,0],[7,3],[13,1]]);
  assert.deepEqual(bindingEvents(engine,bindings[0],{fromTick:7}).map(({tick,value})=>[tick,value]),[[7,3],[13,1]]);
  const readings=phaseReading(engine,null,bindings);
  assert.ok(readings.every(c=>c.a.interval===6&&c.a.intervalRange.join(',')==='2,6'));
  const narrow=render(bp,engine,bindings,{phaseRect:{x:475,y:248,width:120,height:44},theme:'dark'});
  assert.match(narrow.svg,/>water meter · A 6~</);
  assert.match(narrow.svg,/>P 1,0 · A 6~</);
  assert.match(narrow.svg,/fill="#edf0e9"/);
  assert.match(narrow.svg,/<rect x="475" y="248" width="120" height="44"/);
});

test('probing a failed ingress or open channel never produces a phantom arrival', () => {
  const bp=board([cell(2,1,'source',1,{label:'illegal'}),cell(2,2,'stamp',0,{p:9}),cell(3,2,'sink',0,{label:'out'})]);
  const e=traced(bp).schedule('illegal',7,0).run(4);
  assert.equal(e.faults[0].code,'ILLEGAL_INGRESS');
  assert.deepEqual(bindingEvents(e,{x:2,y:2}),[]);
  const open=traced(board([cell(2,1,'source',1,{label:'open'})])).schedule('open',7,0).run(4);
  assert.equal(open.faults[0].code,'OPEN_CHANNEL');
  assert.deepEqual(bindingEvents(open,{x:2,y:2}),[]);
});

test('a successful arrival earlier in a halted frontier remains visible after restoring state', () => {
  const bp=board([cell(1,2,'source',0,{label:'legal'}),cell(2,1,'source',1,{label:'illegal'}),
    cell(2,2,'stamp',0,{p:9}),cell(3,2,'sink',0,{label:'out'})]);
  const e=traced(bp).schedule('legal',0,0).schedule('illegal',7,0).run(4);
  assert.equal(e.tick,1);
  assert.equal(e.faults[0].code,'ILLEGAL_INGRESS');
  const arrivals=[{tick:1,value:0,x:2,y:2,side:2}];
  assert.deepEqual(bindingEvents(e,{x:2,y:2},{fromTick:1}),arrivals);
  assert.deepEqual(bindingEvents(Engine.fromState(e.exportState()),{x:2,y:2}),arrivals);
});

test('a probe warns when its actual arrival history is bounded and leaves capture history intact', () => {
  const e=traced(rhythm,{trace:false,journalLimit:32}).run(200);
  const [probe,sink]=phaseReading(e,null,[{x:34,y:6,pitch:0},{port:'pulse2',pitch:1}]);
  assert.equal(probe.a.truncated,true);
  assert.equal(sink.a.truncated,false);
  assert.ok(sink.a.events.length>probe.a.events.length);
});

test('the phase plate draws outside the grid clip and accepts an already measured phase reading', () => {
  const engine=traced(rhythm).run(28), bindings=[{port:'pulse0',pitch:0}];
  const canvas=new CanvasRecorder(600,300), notes=[];
  let clipDepth=null;
  canvas.clip=()=>{ clipDepth=canvas.stack.length; };
  const originalFillText=canvas.fillText.bind(canvas);
  canvas.fillText=(value,x,y,max)=>{
    if(value==='Phase · 11T')notes.push(clipDepth!=null&&canvas.stack.length>=clipDepth);
    originalFillText(value,x,y,max);
  };
  const originalRestore=canvas.restore.bind(canvas);
  canvas.restore=()=>{
    originalRestore();
    if(canvas.stack.length<clipDepth)clipDepth=null;
  };
  const phase=phaseReading(engine,null,bindings);
  renderField(canvas,{width:600,height:300,camera,english:true,reducedMotion:true,blueprint:rhythm,engine,
    instrument:{enabled:true,bindings:[],pitchMode:'channel'},phase,
    plate:{x:0,y:0,width:445,height:300},phaseRect:{x:448,y:170,width:150,height:124}});
  assert.deepEqual(notes,[false]);
  assert.match(canvas.toSVG(),/>pulse0</);
});

test('projecting and scoring Three Tides leaves its entire replay frontier identical at every tick', () => {
  const playing=traced(rhythm), silent=traced(rhythm);
  const bindings=[{port:'pulse0',pitch:0},{x:5,y:8,pitch:3},{port:'pulse2',pitch:4}];
  const instrument={enabled:true,bindings,pitchMode:'channel'};
  let soundingTicks=0;
  for(let tick=0;tick<350;tick++){
    playing.step();
    silent.step();
    const phase=phaseReading(playing,null,bindings);
    render(rhythm,playing,bindings,{phase});
    const arrivals=bindings.flatMap(binding=>bindingEvents(playing,binding,{fromTick:tick}));
    const notes=scoreStep({tick,events:playing.journal,arrivals,instrument});
    if(notes.length)soundingTicks++;
    assert.deepEqual(playing.exportState(),silent.exportState(),`presentation changed the frontier at T${tick}`);
  }
  assert.ok(soundingTicks>30);
});
