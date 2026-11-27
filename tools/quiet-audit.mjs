#!/usr/bin/env node
/**
 * Quiet Architecture's deterministic source / rendering / packaging gate.
 * This is not a browser layout or frame-rate claim. Rendered DOM geometry,
 * real pointer playthroughs and Chrome screenshots are separate evidence.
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
import { fitStudio, coveredArea } from '../src/studio/layout.mjs';
import { renderField } from '../src/studio/renderer.mjs';
import { createAtmosphere } from '../src/studio/atmosphere.mjs';
import { PALETTES } from '../src/studio/themes.mjs';
import { campaignTrial } from '../src/studio/trial.mjs';
import { timeDomain, tickToX, xToTick, createChronograph, renderChronograph, chronographRows } from '../src/studio/chronograph.mjs';
import { CanvasRecorder } from './canvas-recorder.mjs';
import { parseCSS, styleFor } from './studio-css-audit.mjs';
import { contrast } from './quiet-contrast.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(root,'reports/quiet');
const sourceOnly=process.argv.includes('--source-only');
await mkdir(out,{recursive:true});
const read=path=>readFile(resolve(root,path),'utf8');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const checks=[],geometry=[],contrasts=[],frames=[];
function check(name,fn){const detail=fn();checks.push({name,ok:true,...(detail||{})});}
const lock=JSON.parse(await read('reports/quiet/baseline/lock.json')),frozenJSON={};
assert.equal(Object.keys(lock.protectedFiles).length,35);
for(const [file,expected]of Object.entries(lock.protectedFiles)){
  const bytes=await readFile(resolve(root,file));
  check(`frozen bytes: ${file}`,()=>assert.equal(hash(bytes),expected));
  if(file.endsWith('.json'))frozenJSON[file]=JSON.parse(bytes.toString('utf8'));
}

const first=JSON.parse(await read(CASES[0].file)),reference=JSON.parse(await read(CASES[0].referenceFile));
const starter=JSON.parse(await read('campaign/01-channel.starter.json'));
const html=await read('index.html'),css=await read('style.css'),cssRules=parseCSS(css);
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
check('unique shell element IDs',()=>assert.equal(new Set(ids).size,ids.length));
check('four real modes; archive stays an action outside navigation',()=>{
  const nav=html.match(/<nav class="top-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1]||'';
  assert.deepEqual([...nav.matchAll(/<button\b[^>]*id="([^"]+)"/g)].map(m=>m[1]),['tab-campaign','tab-investigations','tab-masters','tab-sketch']);
  assert.ok(!nav.includes('tab-specimens'));assert.match(html,/<div class="header-utilities"[\s\S]*?id="tab-specimens"/);
});
check('the transport owns the playback shell and stage action',()=>{
  assert.match(html,/<div id="transport"[\s\S]*?id="primary-action"/);
  for(const id of['play','reset','back-step','step','speed'])assert.ok(ids.includes(id));
  for(const id of['verify','run-experiment'])assert.match(html,new RegExp(`<button\\b[^>]*id="${id}"[^>]*\\bhidden\\b`));
});
check('one visible timeline cursor; window handles are hidden compatibility state',()=>{
  assert.match(html,/<div class="timeline-navigator"[^>]*\bhidden\b[\s\S]*?id="timeline-window-start"[\s\S]*?id="timeline-window-end"/);
  assert.equal((html.match(/id="time-cursor"/g)||[]).length,1);
  for(const id of['timeline-pan-left','timeline-pan-right','timeline-zoom-in','timeline-zoom-out','timeline-fit'])assert.ok(ids.includes(id));
});
check('first-contact entry, material affordance and atmosphere are shell targets',()=>{
  for(const id of['tab-campaign','tab-investigations','toolbelt','material-hint','build-hint','atmosphere-toggle','theme-toggle','sound-toggle'])assert.ok(ids.includes(id));
  assert.match(html,/<body[^>]*data-editing="true"[^>]*data-mode="campaign"/);
  assert.match(html,/按住拖动铺轨/);
  assert.equal(styleFor(cssRules,'.entry-portals',1280,720).display,'none');
});
check('full-window field, visible building dock and observation concealment',()=>{
  const v=styleFor(cssRules,'.viewport',1280,720),tools=styleFor(cssRules,'.toolbelt',1280,720);
  assert.equal(v.position,'fixed');assert.equal(v.inset,'0');assert.equal(tools.display,'flex');
  assert.equal(styleFor(cssRules,'[hidden]',1280,720).display,'none!important');
  assert.equal(styleFor(cssRules,'.timeline-navigator',1280,720).display,'none!important');
  assert.equal(styleFor(cssRules,'.play-button',1280,720).display,'inline-flex');
});
check('floating root preserves interactive dialogs, scene and controls',()=>{
  assert.equal(styleFor(cssRules,'#app',1280,720)['pointer-events'],'none');
  for(const selector of['dialog','.viewport','.inspector','.scope','.cell-inspector','.top-nav','.toolbelt','.transport'])
    assert.equal(styleFor(cssRules,selector,1280,720)['pointer-events'],'auto',selector);
});
check('square architectural controls; no large card shadow',()=>{
  assert.equal(styleFor(cssRules,'button',1280,720)['border-radius'],'0');
  assert.equal(styleFor(cssRules,':root',1280,720)['--shadow'],'none');
  assert.equal(styleFor(cssRules,'.tool-button span',1280,720).font,'14px/1.2 var(--sans)');
  assert.equal(styleFor(cssRules,'.machine-description',1280,720)['font-size'],'16px');
});

// Contrast is measured from the authored source pigments; computed browser
// backgrounds/occlusion are audited separately by quiet-dom-geometry.mjs.
for(const [theme,p]of Object.entries(PALETTES)){
  const values={};
  check(`Canvas signal and label contrast: ${theme}`,()=>{
    for(const k of['ink','drop','rail','zero']){values[k]=contrast(p[k],p.bg);assert.ok(values[k]>=7,`${k} ${values[k]}`);}
    for(const k of['muted','red','blue','brassText','signal']){values[k]=contrast(p[k],p.bg);assert.ok(values[k]>=4.5,`${k} ${values[k]}`);}
    values.locked=contrast(p.locked,p.bg);assert.ok(values.locked>=3);
    assert.ok(contrast(p.ink,p.badge)>=7);assert.ok(contrast(p.blue,p.coolPlate)>=4.5);
  });
  contrasts.push({source:'Canvas palette',theme,ratios:values});
}
for(const theme of['paper','dark']){
  const variables={...styleFor(cssRules,':root',1280,720),...(theme==='dark'?styleFor(cssRules,'html[data-theme="dark"]',1280,720):{})},ratios={};
  check(`CSS text, primary action and state contrast: ${theme}`,()=>{
    for(const surface of['--bg','--panel'])for(const pigment of['--ink','--muted','--faint','--blue','--coral']){
      const v=contrast(variables[pigment],variables[surface]);ratios[`${pigment}/${surface}`]=v;
      assert.ok(v>=(pigment==='--ink'?7:4.5),`${pigment} on ${surface}: ${v}`);
    }
    ratios.primary=contrast(variables['--accent-ink'],variables['--accent']);assert.ok(ratios.primary>=7);
  });
  contrasts.push({source:'CSS variables',theme,ratios});
}
// Synthetic panel dimensions let the source audit vary intrinsic heights. The
// browser audit reads real DOM rectangles for the same geometry contract.
function layoutFixture(width,height,repairMode){
  const r=(x,y,width,height)=>({x,y,width,height});
  const islands={
    header:r(20,14,width-40,42),title:r(28,98,340,repairMode?84:130),
    card:r(width-270,104,250,repairMode?250:320),
    transport:r(width-270,height-138,250,120),scope:r(20,height-146,width-320,128),
  };
  if(repairMode)islands.dock=r(28,height-260,345,98);
  return {width,height,islands};
}
const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
for(const [width,height]of[[1024,768],[1280,720],[1440,900]])for(const repairMode of[false,true]){
  const layout=layoutFixture(width,height,repairMode),obstacles=Object.values(layout.islands);
  const fraction=1-coveredArea(obstacles,width,height)/(width*height);
  const {camera,scene}=fitStudio(first,layout,reference.cells),{camera:campaignCamera,scene:campaignScene}=fitStudio(starter,layout);
  check(`measured-island camera fit ${width}×${height} ${repairMode?'build':'observe'}`,()=>{
    assert.ok(fraction>.60);
    assert.ok(camera.scale>=(width>=1280&&!repairMode?30:25));assert.ok(campaignCamera.scale>=25);
    for(const [cells,c,r]of[[first.cells.concat(reference.cells),camera,scene],[starter.cells,campaignCamera,campaignScene]]){
      assert.ok(obstacles.every(island=>!overlap(island,r)));
      for(const cell of cells){
        const x=c.x+cell.x*c.scale,y=c.y+cell.y*c.scale;
        assert.ok(x>=r.x&&x+c.scale<=r.x+r.width&&y>=r.y&&y+c.scale<=r.y+r.height);
      }
    }
  });
  geometry.push({width,height,repairMode,interactiveFraction:fraction,pixelsPerCell:camera.scale,campaignPixelsPerCell:campaignCamera.scale,scene,islands:layout.islands});
}
check('fit reacts to a title that grows across the work plane',()=>{
  const layout=layoutFixture(1024,768,true),before=fitStudio(starter,layout);
  const title=layout.islands.title;
  title.width=layout.islands.card.x-title.x;
  title.height=before.scene.y+45-title.y;
  const after=fitStudio(starter,layout);
  assert.notDeepEqual(after.camera,before.camera);
  assert.ok(!overlap(after.scene,title));
});
check('rectangle union counts overlap once and clips outside bounds',()=>{
  assert.equal(coveredArea([{x:0,y:0,width:10,height:10},{x:5,y:0,width:10,height:10}],20,20),150);
  assert.equal(coveredArea([{x:-10,y:-10,width:20,height:20}],20,20),100);
});

check('first observation window fits T0–16 rather than the execution budget',()=>assert.deepEqual(timeDomain(CASES[0].ordinary),{start:0,end:16}));
check('real later output expands the time window',()=>assert.deepEqual(timeDomain(CASES[0].ordinary,[{tick:28}],[]),{start:0,end:32}));
check('chronograph integer tick coordinate round trip',()=>{
  for(const width of[938,1098])for(const view of[{start:0,end:16},{start:8,end:40},{start:5000,end:10000}])for(let t=Math.ceil(view.start);t<=view.end;t+=Math.max(1,Math.floor((view.end-view.start)/35)))assert.equal(xToTick(tickToX(t,view,width),view,width),t);
});
function machine(bp,inputs,ticks){const e=new Engine(bp,{trace:true,provenance:true,journalLimit:4096});for(const input of inputs)e.schedule(input.port,input.value,input.at);e.run(ticks);return e;}
const ordinary=CASES[0].ordinary,listeners=new Map(),timelineRecorder=new CanvasRecorder(938,64);
const timelineState={blueprint:first,engine:machine(first,ordinary,0),referenceEngine:machine(reference,ordinary,0),experimentInputs:structuredClone(ordinary),experimentHorizon:180,theme:'paper'};
check('single outputs are unprefixed and active probes keep separate real-event rows',()=>{
  const engine=machine(first,ordinary,32),probes=[{x:2,y:8},{x:3,y:8}];
  const state={...timelineState,engine,probes,showComparison:false};
  const single=chronographRows(state);
  assert.deepEqual(single.filter(r=>r.kind==='output').map(r=>r.label),['out']);
  assert.deepEqual(chronographRows({...state,showComparison:true}).filter(r=>r.kind==='output').map(r=>r.label),['A · out','B · out']);
  const rows=chronographRows(state,4).filter(r=>r.kind==='probe');
  assert.deepEqual(rows.map(r=>[r.label,r.active]),[['P 2,8',false],['P 3,8',true]]);
  assert.ok(rows[1].events.length>0);
  assert.deepEqual(rows[1].events,engine.history.filter(e=>e.x===3&&e.y===8));
});
const changes=[];
const mockCanvas={style:{},getContext:()=>timelineRecorder,getBoundingClientRect:()=>({left:0,top:0,width:938,height:64}),addEventListener:(name,fn)=>listeners.set(name,fn),setPointerCapture(){}};
const chronograph=createChronograph({canvas:mockCanvas,getState:()=>timelineState,onSeek(){},onTrace(){},onInputChange:(i,at,commit)=>{changes.push({i,at,commit});timelineState.experimentInputs[i].at=at;}});
chronograph.fit();
check('fitted timeline gives ordinary input diamonds over half the axis',()=>{
  assert.deepEqual(chronograph.window(),{start:0,end:16,automatic:true});
  const hits=chronograph.hits().filter(h=>h.kind==='input');assert.equal(hits.length,2);assert.ok(Math.abs(hits[1].x-hits[0].x)>(938-83)*.5);
});
const release=chronograph.hits().find(h=>h.event.port==='release');
listeners.get('pointerdown')({button:0,clientX:release.x,clientY:release.y,pointerId:1});
listeners.get('pointermove')({clientX:tickToX(12,chronograph.window(),938),clientY:release.y});listeners.get('pointerup')({});
check('dragging a timeline diamond changes a real input clock with one commit',()=>{assert.equal(changes.filter(c=>c.commit).length,1);assert.equal(changes.at(-1).at,12);});
chronograph.setWindow(8,40);chronograph.pan(.25);chronograph.zoom(.5);
check('ruler zoom and pan maintain the selected time domain',()=>{assert.deepEqual(chronograph.window(),{start:24,end:40,automatic:false});chronograph.draw();assert.equal(chronograph.window().start,24);});
const tl=new CanvasRecorder(938,64);renderChronograph(tl,{width:938,height:64,state:{...timelineState,experimentInputs:ordinary},view:{start:0,end:16},theme:'paper'});
await writeFile(resolve(out,'chronograph-T0-16.svg'),tl.toSVG('Quiet Chronograph — current observation T0–16'));

let createCanvas=null;
try{const require=createRequire(import.meta.url);createCanvas=require(require.resolve('@napi-rs/canvas',{paths:[process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES||root]})).createCanvas;}catch{}
const atmosphere=createAtmosphere();for(let i=0;i<300;i++)atmosphere.update(1/60);
function base(bp,a,b,width,height,theme,extra={}){
  const {scene,camera}=fitStudio(bp,layoutFixture(width,height,!!extra.repairMode),b?reference.cells:[]);
  return{blueprint:bp,engine:a,referenceEngine:b,referenceBlueprint:b?reference:null,camera,width,height,running:false,speed:8,lastStepAt:0,heat:false,labels:true,phaseView:false,phasePalimpsest:false,evidence:null,probes:[],selected:null,hovered:null,currentTool:'select',brushDir:0,mode:'investigation',entry:CASES[0],showComparison:true,lastComparison:b?observePair(a,b,CASES[0].comparison):null,recordA:[],recordB:[],recordThrough:0,repairMode:false,theme,reducedMotion:false,sceneRect:scene,cameraFitted:true,experimentHorizon:180,atmosphere:atmosphere.snapshot(),atmosphereEnabled:true,...extra};
}
check('campaign diagnostics and their rendered marks use the actual engine fault and arrival',()=>{
  const board={...starter,cells:[...starter.cells,{x:4,y:5,type:'track',dir:0}]};
  const input=[{port:'in',at:0,value:7}];
  const halted=machine(board,input,8),fault=campaignTrial(halted,board);
  assert.deepEqual(fault,{kind:'fault',code:'OPEN_CHANNEL',tick:1,cell:{x:4,y:5},gap:{x:5,y:5},outside:false});
  assert.equal(halted.outputs.length,0);
  const surface=new CanvasRecorder(1280,720);
  renderField(surface,base(board,halted,null,1280,720,'paper',{mode:'campaign',trial:fault}),0);
  assert.match(surface.toSVG(),/断口/);
  const route=frozenJSON['campaign/01-channel.solution.json'],arrived=machine(route,input,32);
  const trial=campaignTrial(arrived,route);
  assert.deepEqual(trial,{kind:'arrival',event:{port:'out',value:7,tick:21},index:0});
  assert.ok(arrived.ancestry(arrived.outputEvidence[0]).complete);
});
async function frame(name,m,now=1000){
  const state=JSON.stringify(m.engine.exportState()),b=m.referenceEngine?JSON.stringify(m.referenceEngine.exportState()):null,ambient=JSON.stringify(m.atmosphere);
  const recorder=new CanvasRecorder(m.width,m.height),info=renderField(recorder,m,now),svg=recorder.toSVG(`RILL Quiet — ${name} · T${m.engine.tick}`);
  check(`rendering preserves both machines and independent atmosphere: ${name}`,()=>{assert.equal(JSON.stringify(m.engine.exportState()),state);if(b)assert.equal(JSON.stringify(m.referenceEngine.exportState()),b);assert.equal(JSON.stringify(m.atmosphere),ambient);});
  const file=`reports/quiet/${name}.svg`;await writeFile(resolve(root,file),svg);
  const entry={name,staticFrame:true,browserScreenshot:false,svg:file,width:m.width,height:m.height,theme:m.theme,tick:m.engine.tick,outputs:m.engine.outputs,referenceOutputs:m.referenceEngine?.outputs||[],waitingCells:info.waitingCount,pendingSources:info.pendingSourceCount,outputBadges:info.outputHits.length,operations:recorder.operations};
  if(createCanvas){const canvas=createCanvas(m.width,m.height);renderField(canvas.getContext('2d'),m,now);entry.png=`reports/quiet/${name}.png`;await writeFile(resolve(root,entry.png),canvas.toBuffer('image/png'));}
  frames.push(entry);return{info,svg};
}
for(const [width,height]of[[1280,720],[1440,900]])for(const theme of['paper','dark']){
  const pending=new Engine(starter,{trace:true,provenance:true});pending.schedule('in',7,0);
  const model=base(starter,pending,null,width,height,theme,{mode:'campaign',entry:null,repairMode:true,currentTool:'track',hovered:{x:4,y:5},placementAllowed:true,firstDropGuide:true});
  const result=await frame(`first-drop-${theme}-${width}`,model);
  check(`first contact shows a drafted guide and a genuinely scheduled drop: ${theme} ${width}`,()=>{
    assert.equal(result.info.pendingSourceCount,1);assert.equal(pending.tick,0);assert.equal(pending.flights.length,0);assert.match(result.svg,/7 · 待发/);
    assert.ok(result.info.firstDropGuide);assert.match(result.svg,/stroke-dasharray="4 6"/);
    assert.equal(renderField(new CanvasRecorder(width,height),{...model,guideFadeAt:1000},1180).firstDropGuide,false);
  });
}
const witness=ordinary.map(e=>({...e,value:e.port==='release'?5:e.value}));
const a=machine(first,witness,180),b=machine(reference,witness,180),evidence=a.ancestry(a.outputEvidence[0]);
check('first divergence and spatial ancestry arise from actual independent engine runs',()=>{
  assert.equal(observePair(a,b,CASES[0].comparison).equal,false);assert.equal(a.outputs[0].value,12);assert.equal(b.outputs[0].value,7);assert.equal(evidence.complete,true);
  for(const e of evidence.events.filter(e=>e.kind==='emit'))assert.equal(Math.abs(e.x-e.nx)+Math.abs(e.y-e.ny),1);
});
for(const theme of['paper','dark']){
  const result=await frame(`permission-evidence-${theme}`,base(first,a,b,1280,720,theme,{evidence:{...evidence,branch:'a'}}));
  check(`real branch values and causal pigment are drawn: ${theme}`,()=>{assert.equal(result.info.outputHits.length,2);assert.match(result.svg,/A 12/);assert.match(result.svg,/B 7/);assert.ok(result.svg.includes(PALETTES[theme].red));});
}
const waiting=machine(reference,ordinary,10);
const wf=await frame('permission-waiting-paper',base(reference,waiting,null,1280,720,'paper',{atmosphereEnabled:false}));
check('waiting breath is backed by queued engine state',()=>{assert.ok(waiting.snapshot().waiting>0);assert.ok(wf.info.waitingCount>0);assert.ok(wf.info.animationActive);});
const flying=machine(first,ordinary,3),fm=base(first,flying,null,1280,720,'paper',{running:true,lastStepAt:1000,atmosphereEnabled:false});
const early=new CanvasRecorder(1280,720),late=new CanvasRecorder(1280,720);renderField(early,fm,1000);renderField(late,fm,1125);
check('true adjacent flight interpolation changes the drawing without stepping engine time',()=>{
  assert.ok(flying.flights.length>0);for(const f of flying.flights)assert.equal(Math.abs(f.x-f.nx)+Math.abs(f.y-f.ny),1);
  assert.notEqual(early.toSVG(),late.toSVG());assert.equal(flying.tick,3);
});
check('locked structure and allowed/forbidden placement previews remain view-only',()=>{
  const engine=new Engine(first),before=JSON.stringify(engine.exportState());
  const valid=new CanvasRecorder(1280,720),invalid=new CanvasRecorder(1280,720);
  renderField(valid,base(first,engine,null,1280,720,'paper',{repairMode:true,currentTool:'hold',hovered:{x:9,y:8},placementAllowed:true}),0);
  renderField(invalid,base(first,engine,null,1280,720,'paper',{repairMode:true,currentTool:'hold',hovered:{x:3,y:8},placementAllowed:false}),0);
  assert.notEqual(valid.toSVG(),invalid.toSVG());assert.ok(valid.toSVG().includes(PALETTES.paper.locked));assert.ok(invalid.toSVG().includes(PALETTES.paper.red));assert.equal(JSON.stringify(engine.exportState()),before);
});

let artifact=null;
if(!sourceOnly){
  const offline=await read('dist/RILL-Studio.html'),alias=await read('dist/RILL.html');
  const english=await read('dist/RILL-Studio-en.html'),webEnglish=await read('dist/en.html');
  const bundle=offline.match(/<script>\s*([\s\S]*?)<\/script>/i)?.[1];
  check('both offline filenames are byte-identical',()=>assert.equal(offline,alias));
  check('single-file app JavaScript parses',()=>{assert.ok(bundle);new Script(bundle,{filename:'RILL-Studio.html'});});
  const data=JSON.parse(bundle.match(/globalThis\.RILL_DATA = (.*);\n/)?.[1]||'null');
  check('28 offline blueprints equal the original frozen JSON objects',()=>{assert.equal(Object.keys(data).length,28);for(const[file,value]of Object.entries(frozenJSON))assert.deepEqual(data[file],value);});
  check('new code is actually packaged, not only present in source',()=>{for(const file of['src/studio/strokes.mjs','src/studio/atmosphere.mjs','src/studio/foley.mjs','src/studio/renderer.mjs'])assert.ok(bundle.includes(`__registry["${file}"]`),file);assert.ok(offline.includes('id="atmosphere-toggle"'));assert.ok(offline.includes('id="tab-sketch"'));});
  const webCSS=await read('dist/style.css');
  const offlineCSS=css.replaceAll('</style','<\\/style');
  check('offline and web use the same self-contained stylesheet',()=>{
    assert.equal(offline.match(/<style>\n([\s\S]*?)\n<\/style>/)?.[1],offlineCSS);
    assert.equal(webCSS,css);
    assert.doesNotMatch(css,/\burl\(/);
  });
  check('no external runtime script, stylesheet or module import',()=>{assert.doesNotMatch(offline,/<script\b[^>]*\bsrc\s*=/i);assert.doesNotMatch(offline,/<link\b[^>]*rel=["']stylesheet["'][^>]*href=/i);assert.doesNotMatch(bundle,/^\s*import\s/m);});
  check('English shell shares the frozen offline runtime and opens directly in English',()=>{
    assert.match(english,/<html lang="en"/);
    assert.match(english,/<h1 id="work-name">The First Drop<\/h1>/);
    assert.equal(english.match(/<script>\s*([\s\S]*?)<\/script>/i)?.[1],bundle);
    assert.equal(english.match(/<style>\n([\s\S]*?)\n<\/style>/)?.[1],offlineCSS);
    assert.doesNotMatch(english.replace(/<script>[\s\S]*?<\/script>/i,''),/\p{Script=Han}/u);
    assert.doesNotMatch(english,/<script\b[^>]*\bsrc\s*=/i);
    assert.match(webEnglish,/<html lang="en"/);
    assert.match(webEnglish,/<a id="language-link"[^>]+href="index.html"/);
  });
  const worker=JSON.parse(bundle.match(/globalThis\.RILL_WORKER_SOURCE = (.*);\n/)?.[1]||'null');
  check('offline verification worker parses with real frozen verification code',()=>{assert.equal(typeof worker,'string');new Script(worker,{filename:'embedded-worker.js'});assert.ok(worker.includes('__registry["src/verify.mjs"]'));assert.ok(worker.includes('__registry["src/investigations.mjs"]'));});
  artifact={path:'dist/RILL-Studio.html',sha256:hash(offline),bytes:Buffer.byteLength(offline),
    english:{path:'dist/RILL-Studio-en.html',sha256:hash(english),bytes:Buffer.byteLength(english)}};
}
const report={schema:'rill-quiet-static-audit/1',generatedAt:new Date().toISOString(),ok:true,sourceOnly,checks,geometry,contrasts,frames,protectedFiles:35,blueprints:28,artifact,
  coverage:['35 frozen hashes','authored signal and UI pigment contrast','production geometry and occupied-cell camera fit','single execution group and timeline cursor source contract','real drag-input chronograph callbacks','production rendering of real scheduled inputs, waiting queues, flights, divergence and ancestry','renderer preserves both engine snapshots and independent backdrop snapshot',...(artifact?['final offline aliases, current stylesheet, real modules, embedded programs and Worker']:[])],
  limitations:['Geometry exercises the production fitter with synthetic panel rectangles. Real DOM dimensions, text layout and pointer interactions must be measured separately.','Static SVG/native Canvas exports are not browser screenshots. They do not establish displayed frame rate or audio perception.','Source-only development mode deliberately omits artifact checks and cannot serve as the final release gate.']};
await writeFile(resolve(out,sourceOnly?'source-audit.json':'static-audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({ok:true,checks:checks.length,sourceOnly,viewports:geometry.length,frames:frames.length,nativePNG:Boolean(createCanvas),report:`reports/quiet/${sourceOnly?'source-audit':'static-audit'}.json`},null,2));
