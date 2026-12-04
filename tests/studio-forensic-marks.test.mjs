import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIRS, Engine } from '../src/engine.mjs';
import { observePair } from '../src/observation.mjs';
import { forensicMarks } from '../src/studio/evidence.mjs';
import { binaryIngress, renderField } from '../src/studio/renderer.mjs';
import { createPanels } from '../src/studio/panels.mjs';
import { renderChronograph } from '../src/studio/chronograph.mjs';
import { getPalette } from '../src/studio/themes.mjs';
import { STAGE_INSTRUMENTS } from '../src/studio/stage.mjs';
import { CanvasRecorder } from '../tools/canvas-recorder.mjs';

const width = 1120, height = 700, camera = { x:60,y:62,scale:23 };
const render = state => {
  const canvas = new CanvasRecorder(width,height);
  renderField(canvas,{width,height,camera,english:true,...state});
  return canvas.toSVG();
};
const chronology = state => {
  const canvas = new CanvasRecorder(width,160);
  const frame = renderChronograph(canvas,{width,height:160,state:{english:true,...state},view:{start:0,end:80}});
  return {...frame,svg:canvas.toSVG()};
};

test('equal-value emissions mark precise roots and the physically proven reverse order on both branches', () => {
  const blueprints = ['faulty','reference'].map(tag =>
    JSON.parse(readFileSync(new URL(`../investigations/03-overtake.${tag}.json`,import.meta.url),'utf8')));
  const [engine,referenceEngine] = blueprints.map(bp=>new Engine(bp,{provenance:true}));
  const experimentInputs = [
    {port:'data',value:7,at:0},{port:'choice',value:1,at:0},
    {port:'data',value:7,at:0},{port:'choice',value:0,at:0},
  ];
  for (const e of [engine,referenceEngine]) {
    for (const input of experimentInputs) e.schedule(input.port,input.value,input.at);
    e.run(71);
  }
  const lastComparison = observePair(engine,referenceEngine,{timing:'sequence',matchLineage:true,ports:['out']});
  const marks = forensicMarks(engine,referenceEngine,lastComparison.first);
  assert.equal(lastComparison.first.reason,'lineage');
  assert.equal(marks.complete,true);
  assert.deepEqual(Object.values(marks.operations).map(({x,y,tick})=>[x,y,tick]),[[34,10,34],[34,10,63]]);
  assert.deepEqual(Object.values(marks.later).map(event=>event.tick),[63,64]);
  assert.deepEqual(marks.roots.a.map(root=>[root.origin,root.tick]).sort(),[['choice#1',1],['data#1',1]]);
  assert.deepEqual(marks.roots.b.map(root=>[root.origin,root.tick]).sort(),[['choice#0',0],['data#0',0]]);
  const state = {blueprint:blueprints[0],engine,referenceEngine,experimentInputs,lastComparison,forensicMarks:marks};
  const field = render(state);
  assert.match(field,/>A data#2 · T1</);
  assert.match(field,/>B data#1 · T0</);
  assert.match(field,/>A Merge · T34 → T63</);
  assert.match(field,/>B Merge · T63 → T64</);
  const trackX=camera.x+34.5*camera.scale, trackY=camera.y+10.5*camera.scale;
  const palette=getPalette();
  for (const [factor,color] of [[.71,palette.red],[.94,palette.blue]]) {
    const edge=camera.scale*factor;
    assert.ok(field.includes(`<rect x="${+(trackX-edge/2).toFixed(4)}" y="${+(trackY-edge/2).toFixed(4)}" width="${+edge.toFixed(4)}"`));
    assert.ok(field.includes(`stroke="${color}" stroke-width="1.7"`));
  }
  const trace = chronology(state);
  assert.match(trace.svg,/>A · Trace</);
  assert.match(trace.svg,/>B · Trace</);
  assert.ok(trace.hits.some(h=>h.kind==='forensic'&&h.branch==='a'&&h.tick===1&&h.description.includes('data#2')));
  assert.ok(trace.hits.some(h=>h.kind==='forensic'&&h.branch==='b'&&h.tick===0&&h.description.includes('data#1')));
  assert.ok(trace.hits.some(h=>h.kind==='output'&&h.branch==='a'&&h.index===0&&h.frame.number===2));
  assert.ok(trace.hits.some(h=>h.kind==='output'&&h.branch==='b'&&h.index===0&&h.frame.number===1));
  assert.ok(trace.hits.some(h=>h.kind==='forensic'&&h.branch==='b'&&h.tick===64&&h.description.includes('Merge 34,10')));
  const unpaired = {...state,showComparison:false};
  assert.doesNotMatch(render(unpaired),/data#|Merge ·/);
  assert.equal(chronology(unpaired).hits.some(h=>h.kind==='forensic'),false);

  // A supplied lineage can remain known even when older spatial ancestry is evicted.
  const journal = referenceEngine.journal;
  referenceEngine.journal = journal.slice(-1);
  const uncertain = forensicMarks(engine,referenceEngine,lastComparison.first);
  referenceEngine.journal = journal;
  assert.equal(uncertain.complete,false);
  assert.equal(uncertain.operations.a,null);
  assert.equal(uncertain.operations.b,null);
  assert.deepEqual(uncertain.roots,marks.roots);
});

const cell = (x,y,type,dir=0,extra={}) => ({x,y,type,dir,...extra});
const board = cells => ({format:'rill/1',width:6,height:6,cells,seeds:[]});

function inspector(state) {
  const previous=globalThis.document;
  const elements=Object.fromEntries(['queues','ingress-reading','arbitration-reading'].map(id=>[id,{}]));
  globalThis.document={documentElement:{lang:'en'},getElementById:id=>elements[id]};
  try { createPanels(()=>state,{}).updateQueues(); }
  finally { if(previous)globalThis.document=previous;else delete globalThis.document; }
  return elements;
}

test('binary inlet geometry and accessible queue counts rotate together for all four materials', () => {
  for (const type of ['fuse','hold','gate','clash']) {
    for (let dir=0;dir<4;dir++) {
      const tile=cell(2,2,type,dir), main=(dir+2)&3, side=(dir+3)&3;
      const [dx,dy]=DIRS[main], source=cell(tile.x+dx,tile.y+dy,'source',(main+2)&3,{label:'main'});
      const blueprint=board([tile,source]);
      const engine=new Engine(blueprint).schedule('main',0,0).run(2);
      assert.deepEqual(binaryIngress(tile,engine.inspect(tile.x,tile.y).queues),[
        {role:'main',side:main,count:1},{role:'side',side,count:0},
      ]);
      const qx=camera.x+2.5*camera.scale,qy=camera.y+2.5*camera.scale;
      for (const trigger of [{hovered:tile},{selected:tile}]) {
        const frame=render({blueprint,engine,...trigger});
        for (const [direction,count] of [[main,1],[side,0]]) {
          const [x,y]=DIRS[direction];
          const px=+(qx+x*camera.scale*.67-y*3).toFixed(4),py=+(qy+y*camera.scale*.67+x*3).toFixed(4);
          assert.match(frame,new RegExp(`<text x="${px}" y="${py}" [^>]+>${count}</text>`));
          const edge=camera.scale*.51,tip=camera.scale*.35,pair=(a,b)=>`${+a.toFixed(4)} ${+b.toFixed(4)}`;
          const path=`M${pair(qx+x*edge-y*1.8,qy+y*edge+x*1.8)} L${pair(qx+x*tip,qy+y*tip)} L${pair(qx+x*edge+y*1.8,qy+y*edge-x*1.8)}`;
          assert.ok(frame.includes(`d="${path}"`));
        }
      }
      const reading=inspector({blueprint,engine,selected:tile})['ingress-reading'];
      assert.equal(reading.hidden,false);
      const compass=['East','South','West','North'];
      assert.ok(reading.innerHTML.includes(`data-ingress="main" data-side="${main}"><dt>Main inlet · ${compass[main]}</dt><dd data-queue-count="1">1`));
      assert.ok(reading.innerHTML.includes(`data-ingress="side" data-side="${side}"><dt>Side inlet · ${compass[side]}</dt><dd data-queue-count="0">0`));
    }
  }
});

test('silent branch marks the exact blocked site, its missing side, and the completed observation', () => {
  const blueprint = board([cell(0,2,'source',0,{label:'data'}),cell(1,2,'track'),cell(2,2,'sink',0,{label:'out'}),cell(1,1,'source',1,{label:'release'})]);
  const reference = board(blueprint.cells.map(c=>c.x===1&&c.y===2?{...c,type:'hold'}:c));
  const [engine,referenceEngine] = [blueprint,reference].map(bp=>new Engine(bp,{provenance:true}).schedule('data',7,0).run(12));
  const lastComparison = observePair(engine,referenceEngine,{timing:'sequence',ports:['out']});
  const marks = forensicMarks(engine,referenceEngine,lastComparison.first);
  const proofTick = lastComparison.first.observedAt;
  assert.equal(marks.reason,'silent-divergence');
  assert.deepEqual(marks.blockedCells,[{x:1,y:2,type:'hold',waitingSides:[2],missingSides:[3],branch:'b',tick:proofTick}]);
  assert.equal(forensicMarks(engine,referenceEngine,{...lastComparison.first,observedAt:undefined}).blockedCells[0].tick,11);
  const state = {blueprint,engine,referenceEngine,lastComparison,forensicMarks:marks};
  const field = render(state);
  assert.match(field,/>B Blocked</);
  assert.match(field,/stroke="#345e82" stroke-width="1.7" stroke-dasharray="3 3"/);
  assert.ok(chronology(state).hits.some(h=>h.kind==='forensic'&&h.branch==='b'&&h.tick===proofTick&&h.description==='Blocked 1,2'));
});

test('Silent Starvation gives the queued zero, repair frame and open menu separate room in both languages', () => {
  const entry=STAGE_INSTRUMENTS.find(e=>e.stageKind==='silent');
  const replay=blueprint=>new Engine(blueprint,{trace:true,provenance:true}).schedule('data',0,0);
  const engine=replay(entry.blueprint).run(3),referenceEngine=replay(entry.reference).run(3);
  const lastComparison=observePair(engine,referenceEngine,entry.comparison);
  const marks=forensicMarks(engine,referenceEngine,lastComparison.first);
  const gap=(a,b)=>Math.max(a.x-b.x-b.width,b.x-a.x-a.width,a.y-b.y-b.height,b.y-a.y-a.height);
  const paint=(model)=>renderField(new CanvasRecorder(model.width,model.height),model,450).stage.blocked;
  for (const english of [false,true]) for (const width of [390,1024,1440]) {
    const height=844, scale=width===390?28:64;
    const x=width===390?101:width*.41,y=482;
    const quickPartsRect={x:Math.max(8,x-103),y:y+scale*.67+20,width:206,height:43};
    const model={width,height,mode:'stage',entry,blueprint:entry.blueprint,referenceBlueprint:entry.reference,
      engine,referenceEngine,lastComparison,forensicMarks:marks,english,selected:{x:3,y:3},
      camera:{x:x-3.5*scale,y:y-3.5*scale,scale},quickPartsRect};
    const [block]=paint(model);
    const [zero]=block.queueMarks;
    assert.deepEqual([zero.cellX,zero.cellY,zero.side,zero.value,zero.bead.hollow],[3,3,2,0,true]);
    assert.equal(block.waitingValue.text,'0');
    assert.match(block.label.text,english?/Waiting for the other inlet/:/等待另一入口/);
    for (const [a,b] of [[zero.bounds,block.repairRect],[zero.bounds,block.label],[zero.bounds,quickPartsRect],
      [block.repairRect,block.label],[block.repairRect,quickPartsRect],[block.label,quickPartsRect]]) {
      assert.ok(gap(a,b)>=9,`annotation gap ${gap(a,b)}px at ${width}px`);
    }
    assert.deepEqual(paint({...model,engine:replay(entry.blueprint)}),[]);
  }
});

test('selected arbitration arrows follow the executed ingress geometry when rotated', () => {
  for (const rotation of [0,1]) {
    const transform = ({x,y,dir,...props})=>rotation?{...props,x:4-y,y:x,dir:(dir+1)%4}:{...props,x,y,dir};
    const cells = [cell(1,2,'source',0,{label:'west'}),cell(2,1,'source',1,{label:'north'}),
      cell(2,2,'track'),cell(3,2,'sink',0,{label:'out'})];
    const blueprint=board(cells.map(transform));
    const engine=new Engine(blueprint,{provenance:true}).schedule('west',4,0).schedule('north',5,0).run(6);
    const selected=transform(cells[2]), state={blueprint,engine,selected};
    const {x,y}=selected, x0=camera.x+(x+.5)*camera.scale, y0=camera.y+(y+.5)*camera.scale;
    const arrow=rotation
      ? `M${x0+3} ${+(y0-.76*camera.scale).toFixed(4)} L${x0+3} ${+(y0-.42*camera.scale).toFixed(4)}`
      : `M${+(x0-.76*camera.scale).toFixed(4)} ${y0-3} L${+(x0-.42*camera.scale).toFixed(4)} ${y0-3}`;
    const frame=render(state);
    assert.ok(frame.includes(`d="${arrow}"`));
    assert.match(frame,/>A Arbitration · T1</);
    assert.match(frame,/>1</);assert.match(frame,/>2</);
    const order=engine.arbitrations[0].arrivals.map(({x,y})=>`${x},${y}`).join(' → ');
    assert.ok(chronology(state).hits.some(h=>h.kind==='forensic'&&h.tick===1&&h.description.endsWith(order)));
    const reading=inspector(state)['arbitration-reading'];
    assert.equal(reading.hidden,false);
    assert.match(reading.innerHTML,/data-arbitration-branch="a" data-tick="1"/);
    const secondX=rotation?3:1,firstValue=rotation?4:5,secondValue=rotation?5:4;
    assert.match(reading.innerHTML,/data-order="1" data-source-x="2" data-source-y="1"/);
    assert.ok(reading.innerHTML.includes(`data-order="2" data-source-x="${secondX}" data-source-y="2"`));
    assert.deepEqual(engine.outputs.map(output=>output.value),[firstValue,secondValue]);
    assert.equal(inspector({...state,selected:{x:5,y:5}})['arbitration-reading'].hidden,true);
  }
});
