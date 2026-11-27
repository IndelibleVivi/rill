#!/usr/bin/env node
/**
 * Studio's deterministic fallback audit. This executes production geometry,
 * chronograph and Canvas code; it does not claim CSS layout, browser interaction,
 * audio perception or display frame-rate equivalence with a real browser.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { Script } from 'node:vm';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from '../src/engine.mjs';
import { CASES } from '../src/investigations.mjs';
import { observePair } from '../src/observation.mjs';
import { studioLayout, fitCamera, coveredArea } from '../src/studio/layout.mjs';
import { renderField } from '../src/studio/renderer.mjs';
import { PALETTES } from '../src/studio/themes.mjs';
import { createFoley } from '../src/studio/foley.mjs';
import { timeDomain, tickToX, xToTick, createChronograph, renderChronograph } from '../src/studio/chronograph.mjs';
import { CanvasRecorder } from './canvas-recorder.mjs';
import { parseCSS, styleFor, fixedRect } from './studio-css-audit.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(root,'reports/studio');
await mkdir(out,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=path=>readFile(resolve(root,path),'utf8');
const checks=[],geometry=[],frames=[];
function check(name,fn){const detail=fn();checks.push({name,ok:true,...(detail||{})});}
const lock=JSON.parse(await read('reports/studio/baseline/lock.json'));
const frozenJSON={};
for(const [file,expected] of Object.entries(lock.protectedFiles)){
  const bytes=await readFile(resolve(root,file)),actual=hash(bytes);
  if(file.endsWith('.json'))frozenJSON[file]=JSON.parse(bytes.toString('utf8'));
  check(`hard freeze: ${file}`,()=>assert.equal(actual,expected));
}

// These are the same rectangle formulas applied to the workbench's CSS vars.
const first=JSON.parse(await read(CASES[0].file)),reference=JSON.parse(await read(CASES[0].referenceFile));
check('first observation window is T0–16, independent of 180-tick execution budget',()=>assert.deepEqual(timeDomain(CASES[0].ordinary),{start:0,end:16}));
check('actual recorded output expands the window to T0–32',()=>assert.deepEqual(timeDomain(CASES[0].ordinary,[{tick:28}],[]),{start:0,end:32}));
check('chronograph coordinate conversion round-trips exact integer ticks',()=>{
  for(const width of[944,1104])for(const view of[{start:0,end:16},{start:8,end:40},{start:5000,end:10000}])for(let t=Math.ceil(view.start);t<=view.end;t+=Math.max(1,Math.floor((view.end-view.start)/35)))assert.equal(xToTick(tickToX(t,view,width),view,width),t);
});
for(const [width,height]of[[1280,720],[1440,900]])for(const repairMode of[false,true]){
  const layout=studioLayout(width,height,{repairMode});
  const fraction=1-coveredArea(Object.values(layout.islands),width,height)/(width*height),camera=fitCamera(first,layout.scene);
  check(`uncovered fixed-island canvas ${width}×${height} ${repairMode?'repair':'observe'}`,()=>{
    assert.ok(fraction>.60,`Only ${fraction*100}% of the viewport remains unobscured`);
    for(const [name,r]of Object.entries(layout.islands)){
      assert.ok(r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=width&&r.y+r.height<=height,`${name} is outside viewport`);
    }
    assert.ok(camera.scale>=30,'First investigation is too small to manipulate');
    for(const c of first.cells){const x=camera.x+(c.x+.5)*camera.scale,y=camera.y+(c.y+.5)*camera.scale;assert.ok(x>=layout.scene.x&&x<=layout.scene.x+layout.scene.width&&y>=layout.scene.y&&y<=layout.scene.y+layout.scene.height,'Occupied cell is outside fitted scene');}
  });
  geometry.push({width,height,repairMode,interactiveFraction:fraction,pixelsPerCell:camera.scale,scene:layout.scene,islands:layout.islands});
}
check('rectangle union does not double-count overlapping panels',()=>{
  assert.equal(coveredArea([{x:0,y:0,width:10,height:10},{x:5,y:0,width:10,height:10}],20,20),150);
  assert.equal(coveredArea([{x:-10,y:-10,width:20,height:20}],20,20),100);
});

const html=await read('index.html'),css=await read('style.css');
const cssRules=parseCSS(css),cssGeometry=[];
for(const [width,height]of[[1280,720],[1440,900]]){
  const variables=styleFor(cssRules,':root',width,height),layout=studioLayout(width,height);
  const selectors={brand:'.brand',nav:'.top-nav',utilities:'.header-utilities',title:'.work-title',card:'.inspector',scope:'.scope',transport:'.transport',toggles:'.field-toggles'};
  const rects={};
  for(const [name,selector]of Object.entries(selectors)){
    rects[name]=fixedRect(styleFor(cssRules,selector,width,height),width,height,variables,{height:layout.islands.card.height});
    check(`actual stylesheet agrees with fixed geometry: ${selector} ${width}`,()=>assert.deepEqual(rects[name],layout.islands[name]));
  }
  cssGeometry.push({width,height,rects,intrinsicCardHeightBound:layout.islands.card.height});
}
check('full-window Canvas and progressive materials are enforced by CSS',()=>{
  const viewport=styleFor(cssRules,'.viewport',1280,720),tray=styleFor(cssRules,'.toolbelt',1280,720),editing=styleFor(cssRules,'body[data-editing="true"] .toolbelt',1280,720);
  assert.equal(viewport.position,'fixed');assert.equal(viewport.inset,'0');assert.equal(tray.display,'none');assert.equal(editing.display,'flex');
  assert.equal(styleFor(cssRules,'[hidden]',1280,720).display,'none!important');
});
check('modal dialogs explicitly escape the noninteractive floating root',()=>{
  assert.equal(styleFor(cssRules,'#app',1280,720)['pointer-events'],'none');
  assert.equal(styleFor(cssRules,'dialog',1280,720)['pointer-events'],'auto');
  for(const selector of['.viewport','.inspector','.scope','.cell-inspector','.top-nav'])assert.equal(styleFor(cssRules,selector,1280,720)['pointer-events'],'auto',`${selector} inherits a noninteractive root`);
});
check('two deliberately authored high-contrast Canvas palettes',()=>{
  const luminance=color=>{const v=color.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2];};
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  for(const palette of Object.values(PALETTES)){assert.ok(contrast(palette.ink,palette.bg)>=7);for(const key of['muted','red','blue'])assert.ok(contrast(palette[key],palette.bg)>=4.5,`${key} text pigment fails 4.5:1`);}
  assert.notEqual(PALETTES.paper.bg,PALETTES.dark.bg);assert.notEqual(PALETTES.paper.drop,PALETTES.dark.drop);
});
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
check('DOM shell contains unique element IDs',()=>assert.equal(new Set(ids).size,ids.length));
for(const id of['tab-investigations','tab-campaign','tab-masters','tab-specimens','field','timeline','primary-action','toolbelt','inspector','cell-inspector','theme-toggle','sound-toggle'])check(`reachable Studio DOM target: ${id}`,()=>assert.ok(ids.includes(id)));
const offline=await read('dist/RILL-Studio.html');
const bundle=offline.match(/<script>\s*([\s\S]*?)<\/script>/i)?.[1];
assert.ok(bundle,'Single-file artifact must inline its JavaScript');
check('single-file JavaScript parses',()=>{new Script(bundle,{filename:'RILL-Studio.html'});});
const data=JSON.parse(bundle.match(/globalThis\.RILL_DATA = (.*);\n/)?.[1]||'null');
check('all 28 built program objects equal frozen JSON files',()=>{
  assert.equal(Object.keys(data).length,28);
  for(const [file,value]of Object.entries(frozenJSON))assert.deepEqual(data[file],value,`${file} differs in offline build`);
});
check('single file has no external script or stylesheet',()=>{
  assert.doesNotMatch(offline,/<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(offline,/<link\b[^>]*rel=["']stylesheet["'][^>]*href=/i);
  assert.doesNotMatch(bundle,/^\s*import\s/m);
});
const worker=JSON.parse(bundle.match(/globalThis\.RILL_WORKER_SOURCE = (.*);\n/)?.[1]||'null');
check('offline verification Worker parses',()=>{assert.equal(typeof worker,'string');new Script(worker,{filename:'embedded-worker.js'});});

// Optional raster export uses a tool-only native Canvas already installed in the
// host. SVG inspection always runs with zero additional project dependencies.
let createCanvas=null;
try{
  const require=createRequire(import.meta.url),where=require.resolve('@napi-rs/canvas',{paths:[process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES||root]});
  createCanvas=require(where).createCanvas;
}catch{}
function machine(bp,inputs,ticks){const engine=new Engine(bp,{trace:true,provenance:true,journalLimit:4096});for(const e of inputs)engine.schedule(e.port,e.value,e.at);engine.run(ticks);return engine;}
function baseModel(bp,a,b,width,height,theme,extra={}){
  const layout=studioLayout(width,height,{repairMode:!!extra.repairMode});
  return{blueprint:bp,engine:a,referenceEngine:b,referenceBlueprint:b?reference:null,camera:fitCamera(bp,layout.scene),width,height,
    running:false,speed:24,lastStepAt:0,heat:false,labels:true,phaseView:false,phasePalimpsest:false,evidence:null,
    probes:[],selected:null,hovered:null,currentTool:'select',brushDir:0,mode:'investigation',entry:CASES[0],showComparison:true,
    lastComparison:b?observePair(a,b,CASES[0].comparison):null,recordA:[],recordB:[],recordThrough:0,repairMode:false,theme,
    reducedMotion:false,sceneRect:layout.scene,experimentHorizon:180,...extra};
}
async function frame(name,m,now=1000){
  const before=JSON.stringify(m.engine.exportState()),referenceBefore=m.referenceEngine?JSON.stringify(m.referenceEngine.exportState()):null;
  const recorder=new CanvasRecorder(m.width,m.height),result=renderField(recorder,m,now),svg=recorder.toSVG(`RILL Studio · ${name} · T${m.engine.tick}`);
  check(`renderer is read-only: ${name}`,()=>{assert.equal(JSON.stringify(m.engine.exportState()),before);if(m.referenceEngine)assert.equal(JSON.stringify(m.referenceEngine.exportState()),referenceBefore);});
  const path=`reports/studio/${name}.svg`;await writeFile(resolve(root,path),svg);
  const info={name,staticFrame:true,browserScreenshot:false,svg:path,width:m.width,height:m.height,theme:m.theme,tick:m.engine.tick,
    outputs:m.engine.outputs,referenceOutputs:m.referenceEngine?.outputs||[],waitingCells:result.waitingCount,outputBadges:result.outputHits.length,operations:recorder.operations};
  if(createCanvas){
    const canvas=createCanvas(m.width,m.height),ctx=canvas.getContext('2d');renderField(ctx,m,now);
    info.png=`reports/studio/${name}.png`;await writeFile(resolve(root,info.png),canvas.toBuffer('image/png'));
  }
  frames.push(info);return{result,svg,recorder};
}
const ordinary=CASES[0].ordinary;
const listeners=new Map(),timelineRecorder=new CanvasRecorder(944,78),timelineState={blueprint:first,engine:machine(first,ordinary,0),referenceEngine:machine(reference,ordinary,0),experimentInputs:structuredClone(ordinary),experimentHorizon:180,theme:'paper'};
const inputChanges=[],seeks=[],traces=[];
const mockCanvas={style:{},getContext:()=>timelineRecorder,getBoundingClientRect:()=>({left:0,top:0,width:944,height:78}),addEventListener:(name,fn)=>listeners.set(name,fn),setPointerCapture(){}};
const chronograph=createChronograph({canvas:mockCanvas,getState:()=>timelineState,onSeek:t=>seeks.push(t),onInputChange:(index,at,commit)=>{inputChanges.push({index,at,commit});timelineState.experimentInputs[index].at=at;},onTrace:(...args)=>traces.push(args)});
chronograph.fit();
check('production Chronograph starts fitted without far-away budget compression',()=>{
  assert.deepEqual(chronograph.window(),{start:0,end:16,automatic:true});
  const hits=chronograph.hits().filter(h=>h.kind==='input');assert.equal(hits.length,2);
  assert.ok(Math.abs(hits[1].x-hits[0].x)>(944-83)*.5);
});
const releaseHit=chronograph.hits().find(h=>h.event.port==='release');
listeners.get('pointerdown')({button:0,clientX:releaseHit.x,clientY:releaseHit.y,pointerId:1});
listeners.get('pointermove')({clientX:tickToX(12,chronograph.window(),944),clientY:releaseHit.y});
listeners.get('pointerup')({});
check('dragging a real input diamond commits its clock exactly once',()=>{
  assert.equal(inputChanges.filter(e=>e.commit).length,1);assert.equal(inputChanges.at(-1).at,12);assert.equal(timelineState.experimentInputs[releaseHit.index].at,12);
});
chronograph.setWindow(8,40);chronograph.pan(.25);chronograph.zoom(.5);
check('manual pan and zoom preserve a stable selected window',()=>{assert.deepEqual(chronograph.window(),{start:24,end:40,automatic:false});chronograph.draw();assert.equal(chronograph.window().start,24);});
const nav={start:{},end:{},label:{}};chronograph.bindNavigator(nav);chronograph.setWindow(0,32);nav.start.value=4;nav.start.oninput();nav.end.value=16;nav.end.oninput();
check('range handles adjust endpoints while retaining a usable minimum span',()=>assert.deepEqual(chronograph.window(),{start:4,end:16,automatic:false}));
const timelineSVG=new CanvasRecorder(944,78);renderChronograph(timelineSVG,{width:944,height:78,state:{...timelineState,experimentInputs:ordinary},view:{start:0,end:16},theme:'paper'});
await writeFile(resolve(out,'chronograph-T0-16.svg'),timelineSVG.toSVG('Production Chronograph: T0–16, inputs at 0 and 9'));
for(const [width,height]of[[1280,720],[1440,900]])for(const theme of['paper','dark']){
  await frame(`permission-${theme}-${width}`,baseModel(first,machine(first,ordinary,0),machine(reference,ordinary,0),width,height,theme));
}
const witness=ordinary.map(e=>({...e,value:e.port==='release'?5:e.value}));
const a=machine(first,witness,180),b=machine(reference,witness,180),evidence=a.ancestry(a.outputEvidence[0]);
check('rendered divergence comes from actual independent engine runs',()=>{
  assert.equal(observePair(a,b,CASES[0].comparison).equal,false);
  assert.equal(a.outputs[0].value,12);assert.equal(b.outputs[0].value,7);assert.equal(evidence.complete,true);
  for(const e of evidence.events.filter(e=>e.kind==='emit'))assert.equal(Math.abs(e.x-e.nx)+Math.abs(e.y-e.ny),1);
});
for(const theme of['paper','dark']){
  const {result,svg}=await frame(`permission-evidence-${theme}`,baseModel(first,a,b,1280,720,theme,{evidence:{...evidence,branch:'a'}}));
  check(`actual output badges and ancestry visible: ${theme}`,()=>{assert.equal(result.outputHits.length,2);assert.ok(svg.includes('A 12'));assert.ok(svg.includes('B 7'));assert.ok(svg.includes(PALETTES[theme].red));});
}
const waiting=machine(reference,ordinary,10);
check('waiting visual has real queued state',()=>assert.ok(waiting.snapshot().waiting>0));
const waitFrame=await frame('permission-waiting-paper',baseModel(reference,waiting,null,1280,720,'paper'),1000);
check('waiting cells animate only while actual queued droplets exist',()=>{assert.ok(waitFrame.result.waitingCount>0);assert.equal(waitFrame.result.animationActive,true);});
const flying=machine(first,ordinary,3),flyModel=baseModel(first,flying,null,1280,720,'paper',{running:true,lastStepAt:1000});
check('flight state contains true adjacent emit paths',()=>{assert.ok(flying.flights.length>0);for(const f of flying.flights)assert.equal(Math.abs(f.x-f.nx)+Math.abs(f.y-f.ny),1);});
const early=new CanvasRecorder(1280,720),late=new CanvasRecorder(1280,720);
renderField(early,flyModel,1000);renderField(late,flyModel,1000+1000/24);
check('subframe interpolation moves existing flights without advancing clock',()=>{assert.notEqual(early.toSVG(),late.toSVG());assert.equal(flying.tick,3);});

// Purely scheduled Web Audio evidence; no claim is made about subjective sound.
let clock=0;
class MockAudioContext{
  constructor(){this.state='running';this.currentTime=0;this.destination={};}
  createGain(){const p={value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(){}};return{gain:p,connect(){},disconnect(){}};}
  createOscillator(){const p={value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}};return{frequency:p,detune:{value:0},connect(){},disconnect(){},start(){},stop(){}};}
  async resume(){this.state='running';} close(){this.state='closed';}
}
const foley=createFoley({AudioContextClass:MockAudioContext,now:()=>clock});
check('foley defaults enabled and awaits a gesture unlock',()=>{assert.equal(foley.stats().enabled,true);assert.equal(foley.stats().unlocked,false);});
await foley.unlock();
foley.consume({engine:flying,events:flying.journal,speed:24,running:true});
const firstAudio=foley.stats().emitted;
check('actual engine emits schedule subtle tones',()=>assert.ok(firstAudio>0));
clock+=100;foley.consume({engine:flying,events:flying.journal,speed:24,running:true});
check('the same journal IDs never schedule duplicate tones',()=>assert.equal(foley.stats().emitted,firstAudio));
clock+=100;flying.step();foley.consume({engine:flying,events:flying.journal,speed:240,running:true});
check('fast-forward over 30 Hz is silent',()=>assert.equal(foley.stats().emitted,firstAudio));
foley.setMuted(true);clock+=100;flying.step();foley.consume({engine:flying,events:flying.journal,speed:24,running:true});
check('mute suppresses further event audio',()=>assert.equal(foley.stats().emitted,firstAudio));
const audio=foley.stats();foley.dispose();

const report={schema:'rill-studio-static-audit/1',generatedAt:new Date().toISOString(),ok:true,checks,geometry,cssGeometry,frames,audio,
  protectedFiles:lock.protectedCount,blueprints:lock.blueprintCount,artifact:{path:'dist/RILL-Studio.html',sha256:hash(offline),bytes:Buffer.byteLength(offline)},
  coverage:['byte-identical frozen language and programs','production viewport rectangle formulas','production occupied-grid camera fit','unique DOM shell controls','syntax of final offline app and Worker','embedded programs','production Canvas static frames and read-only engine snapshots','real divergence and ancestry drawings','real flight interpolation','real waiting-state breathing','event-backed audio de-duplication and fast-forward mute'],
  limitations:['Fixed-position CSS declarations are parsed and compared with production geometry. Intrinsic text/card height is conservatively bounded, not measured by a browser CSS engine. Actual rendered DOM measurements are separate in browser-smoke.py.','SVG font widths are conservative estimates; optional PNGs use the installed native Canvas renderer.','Static frame exports are not browser screenshots. No browser interaction or FPS pass is inferred.']};
await writeFile(resolve(out,'static-audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ok:true,checks:checks.length,viewports:geometry.length,frames:frames.length,nativePNG:Boolean(createCanvas),report:'reports/studio/static-audit.json'},null,2));

