import { materialInfo, canUseProbe, glyph } from './materials.mjs';
import { entryText, errorText, isEnglish, t } from './locale.mjs';
import { createPanels, escapeHTML } from './panels.mjs';
import { createDialogs } from './dialogs.mjs';
import { renderField } from './renderer.mjs';
import { createFoley } from './foley.mjs';
import { measureStudioLayout, studioPlate, splitStudioPlate, fitStudio } from './layout.mjs';
import { createChronograph } from './chronograph.mjs';
import { createStroke } from './strokes.mjs';
import { bindingEvents, phaseReading } from './phase.mjs';
import { availableTargets, reconcileInstrument, renderInstrumentSettings } from './instrument-panel.mjs';
import { campaignTrial } from './trial.mjs';
import { forensicMarks, outputIndexAtOrdinal, outputAncestry, traceOperation, witnessHorizon } from './evidence.mjs';
import { createHome } from './home.mjs';
import { readStudioRoute, workbenchLink } from './routes.mjs';
import { STAGE_INSTRUMENTS } from './stage.mjs';
import { Engine, TYPES, DIRS, metrics, validateBlueprint } from '../engine.mjs';
import { MASTERS, LEVELS } from '../fixtures.mjs';
import { runMaster, runLevel } from '../verify.mjs';
import { ReplaySession, comparisonContract, encodeSpecimen, decodeSpecimen } from '../chronicle.mjs';
import { CASES, runInvestigation } from '../investigations.mjs';
import { boundedProbe } from '../divergence-probe.mjs';
import { observePair } from '../observation.mjs';

const $ = id => document.getElementById(id);
const copy = value => JSON.parse(JSON.stringify(value));
let home, onHome=false, handledHash=null, language;
const speeds=[1,4,8,16,30,60,240];
const field=$('field'),ctx=field.getContext('2d'),timeline=$('timeline'),tctx=timeline.getContext('2d');
let mode='master', entry=null, blueprint=null, engine=null, running=false, currentTool='select', brushDir=0, selected=null, hovered=null;
let camera={x:40,y:40,scale:24}, canvasW=800,canvasH=500, drag=null, lastTime=0, accumulator=0,lastStepAt=0;
let heat=false,labels=true,undoStack=[],redoStack=[],drawDirty=true,uiDirty=true,verifying=false,worker=null,requestSequence=0;
let probes=[],completed={},drafts={},toastTimer=null,gesture=null,pendingDemo=false;
let replay=null,referenceReplay=null,referenceBlueprint=null,experimentInputs=[],comparisonRule={timing:'sequence'},showComparison=true;
let recordA=[],recordB=[],recordThrough=0,lastComparison=null,caseProgress={},experimentDrafts={},evidence=null;
let experimentHorizon=160,lastVerification=null,experimentNote='',customExperimentTitle=null,seekTimer=null,frameMeasurements=[];
let editTransaction=null, comparisonMarks=null, instrument=null, probeJob=null;
let inspectedOutput=null, pinnedOutput=null, syncedAt=null, syncedMarks=null, wasDivergent=false, lastEdit=null, faultCursor=0;
let soundEnabled=true, phasePreference=null, quickSite=null, fixedCampaignCells=new Set();
const parameterTypes=new Set(['delay','sieve','stamp']);
const cursorTick=()=>Math.max(engine?.tick??0,faultCursor);
function cancelProbe() {
  probeJob?.terminate();
  probeJob=null;
  $('probe-divergence').disabled=false;
  $('probe-result').textContent='';
}
try{caseProgress=JSON.parse(localStorage.getItem('rill-cases-v2')||'{}');experimentDrafts=JSON.parse(localStorage.getItem('rill-experiments-v2')||'{}');}catch{}
try{completed=JSON.parse(localStorage.getItem('rill-completed-v1')||'{}');drafts=JSON.parse(localStorage.getItem('rill-drafts-v1')||'{}');}catch{}
const data=globalThis.RILL_DATA||{};
let repairMode=false,modified=false,inputsDirty=false,divergenceAnnounced=false;
let introActive=false,frameAuditActive=false;
let theme='paper',fieldRender={outputHits:[],animationActive:false};
const firstDropGuideKey='rill-first-drop-guide-dismissed';
let firstDropGuideDismissed=false,guideFadeAt=null;
try{firstDropGuideDismissed=localStorage.getItem(firstDropGuideKey)==='true';}catch{}
try{theme=localStorage.getItem('rill-studio-theme')==='dark'?'dark':'paper';}catch{}
const motionPreference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
let reducedMotion=motionPreference?.matches||false;
try{soundEnabled=localStorage.getItem('rill-studio-sound')!=='off';}catch{}
const foley=createFoley({muted:!soundEnabled});
let phaseCache=null;
let paperColor='';
let layout={islands:{},scene:null},cameraFitted=true;
const isFirstDrop=()=>mode==='campaign'&&entry?.id===LEVELS[0].id;
const currentTrial=()=>mode==='campaign'?campaignTrial(engine,blueprint):null;
const experimentTitle=()=>customExperimentTitle??entryText(entry,'title')??t('无题实验','Untitled Experiment');
function studioState(){return {blueprint,engine,referenceEngine:referenceReplay?.engine,referenceBlueprint,camera,width:canvasW,height:canvasH,running,speed:speeds[+$('speed').value],lastStepAt,heat,labels,phaseRect:layout.phaseRect,evidence,inspectedOutput,syncedAt,syncedMarks,drawing:drag?.kind==='stroke',probes,selected,hovered,currentTool,brushDir,mode,entry,showComparison,lastComparison,recordA,recordB,recordThrough,repairMode,theme,english:isEnglish(),reducedMotion,sceneRect:layout.scene,cameraFitted,firstDropGuide:isFirstDrop()&&(!firstDropGuideDismissed&&!blueprint.cells.some(c=>c.type==='track')||guideFadeAt!==null),guideFadeAt,experimentHorizon,experimentInputs,comparisonRule,forensicMarks:comparisonMarks,instrument,completed,caseProgress,modified,inputsDirty,verifying,introActive,placementAllowed:!!hovered&&!locked(hovered.x,hovered.y)&&allowed(currentTool)};}
const panels=createPanels(studioState,{loadEntry,allowed,getBlueprint,notify,toggleProbe,locked,showCaseHint,enterRepair,focusPatch,showCaseReference,restartCase,positionInspector,clearEvidence,showEvidenceDetails,
  traceDivergence,locateDivergenceOperation,dismissDivergence,
  selectTool,changeInput,inspectTrial,rotateBrush:rotate,
  restartLevel(){delete drafts[storageKey()];blueprint=null;loadEntry('campaign',entry,{fresh:true});},
  editCell(c,patch){
    if('p' in patch){changeParameter(c,patch.p);return;}
    if(locked(c.x,c.y))return;
    checkpoint();Object.assign(c,patch);afterEdit();
  },
  replaceCell(c,type){if(locked(c.x,c.y))return;checkpoint();const old=brushDir;brushDir=c.dir??0;const changed=commitCell(c.x,c.y,type);brushDir=old;if(changed)afterEdit();else discardEdit();},
  renamePort(c,name){
    if(locked(c.x,c.y))return;
    if(!name||name.length>100||blueprint.cells.some(v=>v!==c&&v.label===name)){
      notify(t('端口名必须唯一，且不超过 100 字符。','Choose a unique port name up to 100 characters.'));renderSelection();return;
    }
    const old=c.label, previous=instrument;
    checkpoint();
    for(const seed of blueprint.seeds||[])if(seed.port===old)seed.port=name;
    c.label=name;
    if(c.type==='sink')instrument={...previous,bindings:previous.bindings.map(b=>b.port===old?{...b,port:name}:b)};
    if(!afterEdit())instrument=previous;
  },
  setSeed(c,seed){if(locked(c.x,c.y))return;checkpoint();blueprint.seeds=(blueprint.seeds||[]).filter(s=>s.port!==c.label);if(seed)blueprint.seeds.push(seed);afterEdit();}
});
const chronograph=createChronograph({canvas:timeline,getState:studioState,onSeek:seekClock,onTrace:traceOutput,onHover(hit){inspectedOutput=hit;drawDirty=true;},onDirty(){drawDirty=uiDirty=true;},onInputChange(index,at,commit){
  setRunning(false);if(!experimentInputs[index])return;experimentInputs[index].at=at;
  if(commit){resetEngine(true);inputsDirty=true;divergenceAnnounced=false;persist();renderInputs();renderExperimentSummary();notify(t(`输入已移到 T ${at} · 重演对照查看结果`,`Input moved to T ${at}. Replay to compare the result.`));}
}});

const dialogs=createDialogs(()=>({...studioState(),experimentTitle:experimentTitle(),experimentNote}),{
  openModal,closeModal,notify,getBlueprint,acceptSpecimen,
  runtimeReport(){return {clock:engine.tick,replay:replay.stats(),rendering:renderingReport(),audio:foley.stats(),workbench:{mode,id:entry?.id,introActive,running,camera:copy(camera),pendingSourceCount:fieldRender.pendingSourceCount||0}};},
  importBlueprint(bp){checkpoint();blueprint=copy(bp);selected=null;if(!afterEdit())return false;fitView();closeModal();notify(t('蓝图已还原。',"Blueprint imported."));return true;},
  setMetadata(title,note){if(title!==experimentTitle())customExperimentTitle=title;experimentNote=note;$('work-name').textContent=experimentTitle();persist();},
  applySchedule(inputs,budget,run){
    new ReplaySession(blueprint,inputs,{maxTick:100000});
    if(referenceBlueprint)new ReplaySession(referenceBlueprint,inputs,{maxTick:100000});
    experimentInputs=inputs;experimentHorizon=budget;resetEngine(true);inputsDirty=true;
    chronograph.fit();panels.renderStage();persist();closeModal();if(run)runExperiment();
  },
  loadWitness(inputs,horizon){experimentInputs=copy(inputs);experimentHorizon=horizon;resetEngine(true);persist();closeModal();runExperiment();},
  revealReference(){
    checkpoint();blueprint=getBlueprint(entry.referenceFile);repairMode=true;if(!afterEdit())return;
    caseProgress[entry.id]={...(caseProgress[entry.id]||{}),studied:true};saveCaseProgress();
    renderCase();renderToolbelt();closeModal();notify(t('参考结构已载入；实验输入保持原样。',"Reference loaded with your current inputs."));
  },
  revisitEvidence(event){closeModal();seekClock(event.tick+1);selected={x:event.x,y:event.y};focusSelected();renderSelection();},
  newSketch(){closeModal();loadEntry('sketch',null);}
});

function selectTool(type){
  if(type==='probe'&&!canUseProbe(mode,entry))return;
  claimControl();
  currentTool=type==='probe'&&currentTool==='probe'?'select':type;
  if(currentTool==='probe')closeInspector();
  renderToolbelt();
  // The probe hint can widen the dock. Update pointer coordinates before the next click.
  resize();
}
function changeInput(port,index,raw){
  const value=Number(raw);if(String(raw).trim()===''||!Number.isSafeInteger(value)||value<0){notify(t('容量须为非负安全整数。',"Enter a whole number from 0 to 9,007,199,254,740,991."));renderInputs();return;}
  const before=copy(experimentInputs),next=copy(experimentInputs);if(index>=0&&next[index]?.port===port)next[index].value=value;else next.push({port,value,at:0});experimentInputs=next;
  if(!resetEngine(true)){experimentInputs=before;renderInputs();return;}inputsDirty=true;divergenceAnnounced=false;chronograph.fit();persist();renderExperimentSummary();
}
function enterRepair(){
  claimControl();setRunning(false);
  if(evidence?.comparison)clearEvidence();
  repairMode=true;currentTool='select';
  if(mode==='investigation'){
    const editable=entry.editable||[];
    if(!editable.some(p=>p.x===selected?.x&&p.y===selected?.y))selected={...(editable[0]||entry.focus)};
  }
  if(mode==='master')$('description').textContent=t('修改材料后，验证整台机器。',"Edit the tiles, then check the whole machine.");
  renderToolbelt();panels.renderStage();resize();
  if(selected)focusSelected();
  renderSelection();drawDirty=true;
}
function focusPatch(){if(mode!=='investigation')return;const list=entry.editable||[],i=list.findIndex(p=>p.x===selected?.x&&p.y===selected?.y);selected={...(list[(i+1)%list.length]||entry.focus)};enterRepair();focusSelected(true);}
function closeInspector(){selected=null;quickSite=null;pinnedOutput=null;$('quick-parts').hidden=true;$('cell-inspector').hidden=true;document.body.dataset.inspecting='false';drawDirty=true;}
function positionInspector(){
  const panel=$('cell-inspector');
  if(panel.hidden||!selected)return;
  const topEdge=document.querySelector('.work-head').getBoundingClientRect().bottom+8;
  const bottom=$('work-console').getBoundingClientRect().top-8;
  panel.style.setProperty('--inspector-room',Math.max(48,bottom-topEdge)+'px');
  const {width:w,height:h}=panel.getBoundingClientRect();
  const x=camera.x+(selected.x+.5)*camera.scale,y=camera.y+(selected.y+.5)*camera.scale,right=canvasW-18;
  let left=x+camera.scale*.7+16;if(left+w>right)left=x-w-camera.scale*.7-16;
  left=Math.max(18,Math.min(canvasW-w-18,left));
  panel.style.left=left+'px';
  panel.style.top=Math.max(topEdge,Math.min(bottom-h,y-58))+'px';
}
function showCaseReference(){return dialogs.showCaseReference();}

function restartCase(){if(mode!=='investigation')return;checkpoint();blueprint=getBlueprint(entry.file);if(!afterEdit())return;modified=false;repairMode=false;selected=null;renderSelection();renderToolbelt();panels.renderStage();fitView();notify(t('恢复馆藏机器，保留实验与调查记录。',"Original machine restored. Your inputs and case progress are saved."));}
function clearEvidence(){evidence=null;renderEvidence();drawDirty=uiDirty=true;}
function setMobileInspector(open,returnFocus=false){
  const inspector=$('inspector'),toggle=$('inspector-toggle');
  if(inspector.classList.contains('open')===open)return;
  inspector.classList.toggle('open',open);
  toggle.setAttribute('aria-expanded',String(open));
  if(open)$('inspector-close').focus({preventScroll:true});
  else if(returnFocus)toggle.focus({preventScroll:true});
}
function inspectTrial(){
  const trial=currentTrial();
  if(!trial)return;
  setMobileInspector(false,true);
  if(trial.kind==='arrival'){
    if(evidence?.branch==='a'&&evidence.index===trial.index)clearEvidence();
    else traceOutput('a',trial.index,trial.event);
  }else if(trial.cell)focusLocation(trial.gap||trial.cell,true);
}
function showEvidenceDetails(){return dialogs.showEvidenceDetails();}

function showSpecimens(){return dialogs.showSpecimens();}

function applyTheme(){document.documentElement.dataset.theme=theme;paperColor=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();$('theme-toggle').setAttribute('aria-pressed',String(theme==='dark'));$('theme-toggle').title=theme==='paper'?t('切换为深夜观测室',"Switch to dark mode"):t('切换为冷白制图台',"Switch to light mode");$('theme-toggle').setAttribute('aria-label',$('theme-toggle').title);$('theme-toggle').textContent=theme==='paper'?'◐':'◑';drawDirty=uiDirty=true;try{localStorage.setItem('rill-studio-theme',theme);}catch{}}
function claimControl(pause=true){if(!introActive)return;introActive=false;document.body.dataset.intro='false';if(pause)setRunning(false);uiDirty=true;}
function startIntroduction(){if(!['investigation','master'].includes(mode)||!engine||engine.faults.length)return;introActive=true;document.body.dataset.intro='true';$('speed').value='2';$('speed-label').textContent='8 Hz';setRunning(true);}
function syncQuickInputs(){
  const next=copy(experimentInputs);let changed=false;
  for(const input of $('input-controls').querySelectorAll('input')){
    const i=+input.dataset.liveInput,port=input.dataset.port,value=Number(input.value);
    if(!input.value.trim()||!Number.isSafeInteger(value)||value<0){notify(t('容量须为非负安全整数。',"Enter a whole number from 0 to 9,007,199,254,740,991."));input.focus();return false;}
    if(i<0){
      // An unused inlet in an authored experiment stays silent until it is edited.
      if(mode==='sketch'||input.value!==input.defaultValue){next.push({port,value,at:0});changed=true;}
    }else if(next[i]?.port===port&&value!==next[i].value){next[i].value=value;changed=true;}
  }
  if(!changed)return true;const before=experimentInputs;experimentInputs=next;if(!resetEngine(true)){experimentInputs=before;return false;}inputsDirty=true;divergenceAnnounced=false;chronograph.fit();persist();renderExperimentSummary();return true;
}
function primaryAction(){
  foley.unlock();claimControl(false);if(verifying)return;
  if((!repairMode||mode==='sketch')&&!syncQuickInputs())return;
  if(mode==='investigation'){const stage=panels.renderStage();if(stage==='trace'){traceDivergence();return;}if(stage==='solved'){const i=CASES.indexOf(entry);if(i<CASES.length-1)loadEntry('investigation',CASES[i+1]);else showSpecimenExport();}else if(stage==='divergence')enterRepair();else if(repairMode||modified)verifyCurrent();else runExperiment();}
  else if(mode==='campaign'||mode==='master'&&(modified||repairMode))verifyCurrent();
  else if(mode==='sketch'&&referenceBlueprint)runExperiment();
}
function getBlueprint(path){const found=data[path]||data[path?.replace(/^\.\//,'')];if(!found)throw new Error(t(`蓝图文件未装载：${path}`,`Missing blueprint file ${path}`));return copy(found);}
function storageKey(){return `${mode}:${entry?.id||'blank'}`;}
function notify(message,visual=true){
  const toast=$('toast');
  toast.textContent=errorText(message);toast.classList.toggle('visible',visual);
  clearTimeout(toastTimer);
  if(visual)toastTimer=setTimeout(()=>toast.classList.remove('visible'),3300);
}
function persist(){if(mode==='stage')return;try{drafts[storageKey()]=blueprint;localStorage.setItem('rill-drafts-v1',JSON.stringify(drafts));experimentDrafts[storageKey()]={inputs:experimentInputs,reference:mode==='investigation'?null:referenceBlueprint,comparison:comparisonRule,instrument:instrument?.bindings.length||phasePreference!==null?instrument:null,horizon:experimentHorizon,customTitle:customExperimentTitle,note:experimentNote};localStorage.setItem('rill-experiments-v2',JSON.stringify(experimentDrafts));}catch{}}
function saveCaseProgress(){try{localStorage.setItem('rill-cases-v2',JSON.stringify(caseProgress));}catch{}}
function openModal(kicker,html){
  clearTimeout(toastTimer);
  $('toast').classList.remove('visible');
  $('toast').textContent='';
  $('modal-kicker').textContent=kicker;$('modal-content').innerHTML=html;
  if(!onHome&&!$('modal').open)$('modal').showModal();
}
function closeModal(){$('modal').close();}
$('modal-close').onclick=closeModal;
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});

function setRunning(value){
  running=value;
  accumulator=0;
  const play=$('play'),label=running?t('暂停',"Pause"):mode==='campaign'?t('试跑',"Try Run"):t('运行',"Run");
  if(play.getAttribute('aria-label')!==label){
    play.innerHTML=`<span aria-hidden="true">${running?'Ⅱ':'▶'}</span><span>${label}</span>`;
    play.setAttribute('aria-label',label);
    play.title=`${label} · ${t('空格','Space')}`;
  }
  uiDirty=true;
}
function togglePlayback(){
  foley.unlock();
  claimControl(false);
  if(verifying)return;
  if(running){setRunning(false);return;}
  if((!repairMode||mode==='sketch')&&!syncQuickInputs())return;
  if(engine.faults.length){notify(t('请修复断路，或复位后重试。',"Repair the gap, or reset to try again."));return;}
  if(engine.tick>=experimentHorizon){seekClock(0);}
  if(engine.tick>0&&engine.idle()&&(!referenceReplay||referenceReplay.engine.idle())&&!resetEngine(true))return;
  setRunning(true);
}
function dismissFirstDropGuide(){
  if(!isFirstDrop()||firstDropGuideDismissed)return;
  firstDropGuideDismissed=true;
  guideFadeAt=reducedMotion?null:performance.now();
  try{localStorage.setItem(firstDropGuideKey,'true');}catch{}
}
function demoEvents(){
  if(mode==='investigation')return entry?.ordinary||[];
  if(mode!=='campaign')return entry?.demo||[];
  const samples={route:[['in',7,0]],echo:[['in',7,0]],fuse:[['a',6,0],['b',13,11]],carry:[['a',1,0],['b',1,3],['cin',1,7]],gate:[['data',7,0],['control',1,11]],rhythm:[]};
  return (samples[entry.kind]||[]).map(([port,value,at])=>({port,value,at}));
}
function restoreBoundProbes() {
  for (const binding of instrument?.bindings ?? []) {
    if (binding.port === undefined && inGrid(binding) && !probes.some(p=>p.x===binding.x && p.y===binding.y)) probes.push({x:binding.x,y:binding.y});
  }
  document.documentElement.style.setProperty('--probe-space',`${probes.length*15}px`);
}
function syncInstrument() {
  const targets=availableTargets(blueprint,referenceBlueprint,probes);
  // The return puzzle starts with an unfinished loop. Other periodic machines
  // carry their intended periods on the grid, including grids shared as specimens.
  const periodic=entry?.kind==='rhythm'||[blueprint,referenceBlueprint].some(grid=>
    Array.isArray(grid?.meta?.periods)&&grid.meta.periods.length>0);
  instrument=reconcileInstrument(instrument,targets,phasePreference??periodic);
  const button=$('phase-view');
  button.disabled=!targets.length;
  button.classList.toggle('active',instrument.enabled);
  button.setAttribute('aria-pressed',String(instrument.enabled));
  renderInstrumentSettings($('instrument-settings'),instrument,targets,next=>{
    instrument=next;
    syncInstrument();
    persist();
    drawDirty=true;
  });
  phaseCache=null;
}
function currentPhase() {
  if (!instrument?.enabled || !engine) return [];
  const b=referenceReplay?.engine;
  if (!phaseCache || phaseCache.engine!==engine || phaseCache.tick!==engine.tick ||
      phaseCache.reference!==b || phaseCache.referenceTick!==b?.tick || phaseCache.visible!==showComparison) {
    phaseCache={engine,tick:engine.tick,reference:b,referenceTick:b?.tick,visible:showComparison,
      channels:phaseReading(engine,b,instrument.bindings,showComparison)};
  }
  return phaseCache.channels;
}
function resetEngine(useDemo=true){
  cancelProbe();
  introActive=false;document.body.dataset.intro='false';setRunning(false);clearTimeout(seekTimer);
  try{
    const inlets=new Set(blueprint.cells.filter(c=>c.type==='source').map(c=>c.label));
    const inputs=useDemo?experimentInputs:[];
    const missing=inputs.find(e=>!inlets.has(e.port));
    if(missing)throw Error(t(`入口 ${missing.port} 仍有已安排的输入。请先修改输入时序，再移除或重命名入口。`,
      `Inputs are scheduled for ${missing.port}. Update the schedule before removing or renaming that inlet.`));
    if(referenceBlueprint){
      const referenceInlets=new Set(referenceBlueprint.cells.filter(c=>c.type==='source').map(c=>c.label));
      const absent=inputs.find(e=>!referenceInlets.has(e.port));
      if(absent)throw Error(t(`对照中没有入口 ${absent.port}。请调整输入，或重新固定对照。`,
        `The reference has no inlet named ${absent.port}. Adjust the inputs or pin a new reference.`));
    }
    const options={checkpointEvery:Math.min(4096,Math.max(32,Math.ceil(experimentHorizon/12))),maxCheckpoints:14,maxTick:100000,engineOptions:{trace:true,provenance:true,journalLimit:4096}};
    const nextReplay=new ReplaySession(blueprint,inputs,options);
    const nextReference=referenceBlueprint?new ReplaySession(referenceBlueprint,inputs,options):null;
    replay=nextReplay;referenceReplay=nextReference;engine=nextReplay.engine;editTransaction=null;faultCursor=0;
    if(!useDemo)experimentInputs=[];pendingDemo=useDemo&&inputs.length>0;
  }catch(e){notify(e.message);return false;}
  foley.silence();divergenceAnnounced=false;syncInstrument();
  inspectedOutput=null;pinnedOutput=null;syncedAt=null;syncedMarks=null;wasDivergent=false;
  recordA=[];recordB=[];recordThrough=0;lastComparison=null;comparisonMarks=null;evidence=null;lastVerification=null;
  lastStepAt=performance.now();$('fault-banner').hidden=true;drawDirty=uiDirty=true;updateState();renderExperimentSummary();renderEvidence();renderInputs();return true;
}

function cardAbstract(text){text=String(text||'');if(text.length<=56)return text;const first=text.split(/(?<=[。！？])/)[0];return first.length<=56?first:text.slice(0,55)+'…';}
function savedTitle(saved,entry){
  if(!saved)return null;
  if(Object.hasOwn(saved,'customTitle'))return saved.customTitle;
  // Older drafts persisted the built-in Chinese title even when it was untouched.
  return saved.title&&saved.title!==(entry?.title||'无题实验')?saved.title:null;
}
function entryDescription(){
  if(mode==='investigation'){
    if(entry.id==='01-permission')return t('许可到达之后，数据应该原样离开。','After permission arrives, the data should leave with its charge unchanged.');
    const brief=entryText(entry,'brief');
    return isEnglish()?brief:brief.split(/(?<=[。？])/)[0];
  }
  if(mode==='campaign')return entryText(entry,'brief');
  return entryText(entry,'description')||t('铺轨、放置房间，让一滴抵达。','Lay Track and place tiles to give a drop a way through.');
}
function loadEntry(nextMode,nextEntry,{reference=false,fresh=false,updateLocation=true}={}){
  setMobileInspector(false);
  closeInspector();
  if(nextMode==='stage')fresh=true;
  if(blueprint)persist();mode=nextMode;entry=nextEntry;setRunning(false);introActive=false;selected=null;hovered=null;probes=[];guideFadeAt=null;undoStack=[];redoStack=[];repairMode=mode==='campaign'||mode==='sketch';currentTool=repairMode?'track':'select';modified=false;inputsDirty=false;divergenceAnnounced=false;document.body.dataset.inspecting='false';
  document.documentElement.style.removeProperty('--probe-space');
  if(mode==='sketch')blueprint={format:'rill/1',width:64,height:40,cells:[],seeds:[],meta:{id:'sketch',title:t('无题实验','Untitled Experiment')}};
  else if(entry.blueprint)blueprint=copy(entry.blueprint);
  else blueprint=getBlueprint(mode==='campaign'?(reference?entry.solutionFile:entry.starterFile):mode==='investigation'?(reference?entry.referenceFile:entry.file):entry.file);
  fixedCampaignCells=new Set(mode==='campaign'?getBlueprint(entry.starterFile).cells.filter(c=>c.locked||c.type==='source'||c.type==='sink').map(c=>c.x+','+c.y):[]);
  if(!fresh&&!reference&&drafts[storageKey()]){try{validateBlueprint(drafts[storageKey()]);blueprint=copy(drafts[storageKey()]);}catch{}}
  experimentInputs=copy(demoEvents());referenceBlueprint=entry?.referenceFile?getBlueprint(entry.referenceFile):entry?.reference?copy(entry.reference):null;comparisonRule=copy(entry?.initialComparison||entry?.comparison||{timing:'sequence'});experimentHorizon=(mode==='investigation'?entry.ordinaryBudget:entry?.budget)||160;
  const saved=experimentDrafts[storageKey()];
  if(!fresh&&!reference&&saved){if(Array.isArray(saved.inputs))experimentInputs=copy(saved.inputs);if(mode!=='investigation')referenceBlueprint=saved.reference||null;comparisonRule=saved.comparison||comparisonRule;experimentHorizon=saved.horizon||experimentHorizon;}
  instrument=(!fresh&&saved?.instrument)||null;phasePreference=instrument?.enabled??null;restoreBoundProbes();
  showComparison=true;customExperimentTitle=fresh?null:savedTitle(saved,entry);experimentNote=(!fresh&&saved?.note)||'';clearTimeout(seekTimer);
  $('work-kicker').textContent=mode==='stage'?'RILL / LIVE INSTRUMENT':mode==='investigation'?`CASE / ${String(CASES.indexOf(entry)+1).padStart(2,'0')}`:mode==='master'?`MASTER / ${String(MASTERS.indexOf(entry)+1).padStart(2,'0')}`:mode==='campaign'?`CAMPAIGN / ${String(LEVELS.indexOf(entry)+1).padStart(2,'0')}`:'OPEN LAB';
  $('work-name').textContent=experimentTitle();
  $('description').textContent=isEnglish()?entryDescription():cardAbstract(entryDescription());
  if(materialInfo(currentTool)&&!allowed(currentTool))currentTool='select';
  $('stage-switch').hidden=mode!=='stage';
  for(const b of $('stage-switch').querySelectorAll('[data-stage-kind]'))b.setAttribute('aria-pressed',String(b.dataset.stageKind===entry?.stageKind));
  lastEdit=null;
  document.body.dataset.mode=mode;panels.renderInputDisclosure();$('library').classList.remove('open');$('library-toggle').setAttribute('aria-expanded','false');renderCatalog();renderToolbelt();renderInputs();renderMission();renderCase();renderMetrics();renderSelection();resetEngine(true);
  $('undo').disabled=true;$('redo').disabled=true;chronograph.fit();panels.renderStage();fitView();
  if(mode==='stage'){
    const speed=entry.stageKind==='silent'?1:entry.stageKind==='twin'?3:4;
    $('speed').value=speed;$('speed-label').textContent=speeds[speed]+' Hz';
    setRunning(true);
  }else if(!reference)startIntroduction();
  if(updateLocation)writeWorkbenchLocation();
  if(reference)notify(t('参考解已载入，供你研读每一段真实线路。',"Solution loaded. Inspect or run it to follow each part of the route."));
}

function updateLanguageLinks(){
  if(!language)return;
  $('language-link').href=language.href+location.hash;
  home.setLanguageHash(location.hash);
}
function writeWorkbenchLocation(){
  const hash=workbenchLink(mode,entry);
  if(location.hash!==hash)history.pushState(null,'',hash);
  handledHash=location.hash;
  updateLanguageLinks();
}
function applyLocation(){
  const hash=location.hash;
  if(hash===handledHash)return;
  const focus=handledHash!==null;
  handledHash=hash;
  const route=readStudioRoute(hash);
  if(drag||gesture)cancelPointer();
  gesture=null;
  if($('modal').open)closeModal();
  if(route.section){
    const previous=!onHome&&blueprint?{mode,entry}:null;
    if(blueprint)persist();
    claimControl();
    setRunning(false);
    clearTimeout(seekTimer);
    cancelProbe();
    foley.silence();
    onHome=true;
    $('app').hidden=true;
    home.show(route.section,focus,previous);
  }else{
    onHome=false;
    home.hide();
    $('app').hidden=false;
    if(blueprint&&mode===route.mode&&entry===route.entry)resize();
    else loadEntry(route.mode,route.entry,{updateLocation:false});
    if(focus)$('work-name').focus({preventScroll:true});
  }
  updateLanguageLinks();
}

function renderCatalog(){return panels.renderCatalog();}

function allowed(type){return !entry?.allowed||entry.allowed.includes(type);}
function renderToolbelt(){return panels.renderToolbelt();}
function renderMetrics(){return panels.renderMetrics();}
function repairSite(x,y){return entry?.editable?.some(p=>p.x===x&&p.y===y)??false;}
function editableSite(x,y){
  if(mode==='investigation'||mode==='stage')return repairSite(x,y);
  return mode!=='campaign'||!fixedCampaignCells.has(x+','+y);
}
function locked(x,y){return !repairMode||!editableSite(x,y);}
function beginEdit(){editTransaction={blueprint:copy(blueprint),undo:undoStack.slice(),redo:redoStack.slice()};}
function discardEdit(restoreBlueprint=false){
  if(!editTransaction)return;
  if(restoreBlueprint)blueprint=copy(editTransaction.blueprint);
  undoStack=editTransaction.undo;redoStack=editTransaction.redo;editTransaction=null;
  $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
}
function checkpoint(){beginEdit();undoStack.push(editTransaction.blueprint);if(undoStack.length>60)undoStack.shift();redoStack=[];}
function afterEdit({parameter=false,began=performance.now()}={}){
  if(!editTransaction)editTransaction={blueprint:copy(replay?.blueprint||blueprint),undo:undoStack.slice(),redo:redoStack.slice()};
  const rollback=()=>{discardEdit(true);renderMetrics();renderInputs();renderSelection();drawDirty=uiDirty=true;return false;};
  const cursor=cursorTick();
  const through=referenceReplay?Math.max(cursor,recordThrough):cursor;
  const priorMarks=comparisonMarks;
  wasDivergent ||= Boolean(showComparison&&lastComparison?.first);
  try{
    // Never publish a transient T0. Compare up to the established observation
    // boundary, then put both physical frontiers back under the same playhead.
    // Intermediate checkpoints clone the entire journal. During a gesture
    // only the requested cursor and the established evidence window are read.
    const checkpointEvery=Math.min(4096,Math.max(replay.options.checkpointEvery,through+1));
    const next=new ReplaySession(blueprint,experimentInputs,{...replay.options,checkpointEvery});
    const current=next.seek(cursor);
    const referenceAtCursor=referenceReplay?.seek(cursor);
    if(through>cursor&&(!current.idle()||referenceAtCursor&&!referenceAtCursor.idle())){
      recordComparison(next.seek(through),referenceReplay?.seek(through),through);
      engine=next.seek(cursor);referenceReplay?.seek(cursor);
    }else{
      // A drained or starved pair with no scheduled work has a final output
      // prefix. A later observation of that prefix needs no second replay.
      engine=current;recordComparison(current,referenceAtCursor,through);
    }
    replay=next;faultCursor=engine.halted?cursor:0;
    editTransaction=null;
  }catch(e){notify(e.message);return rollback();}
  clearTimeout(seekTimer);cancelProbe();evidence=null;inspectedOutput=null;pinnedOutput=null;lastVerification=null;
  phaseCache=null;lastStepAt=performance.now();pendingDemo=cursor===0&&experimentInputs.length>0;
  if(!parameter)syncInstrument();
  if(wasDivergent&&showComparison&&lastComparison?.equal&&lastComparison.leftCount&&lastComparison.rightCount){
    syncedAt=performance.now();syncedMarks=priorMarks??syncedMarks;wasDivergent=false;
    if(cursor>0)foley.action('repair');
  }else if(lastComparison?.first){
    syncedAt=null;syncedMarks=comparisonMarks;wasDivergent=true;
    if(!divergenceAnnounced)soundDivergence();
  }else if(lastComparison?.equal!==true)syncedAt=null;
  if(!lastComparison?.first)divergenceAnnounced=false;
  if(isFirstDrop()&&blueprint.cells.some(c=>c.type==='track'))dismissFirstDropGuide();
  if(mode==='investigation'&&(caseProgress[entry.id]?.repaired||caseProgress[entry.id]?.solved)){caseProgress[entry.id]={...caseProgress[entry.id],repaired:false,solved:false};saveCaseProgress();renderCase();renderCatalog();}
  modified=true;inputsDirty=false;
  if(!parameter){renderMetrics();renderInputs();}
  if(!drag)persist();
  if(!quickSite&&!$('cell-inspector').hidden)renderSelection();
  renderEvidence();renderExperimentSummary();drawField(performance.now());updateState();
  $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
  drawDirty=uiDirty=false;
  lastEdit={beforeTick:cursor,afterTick:cursorTick(),through,ms:performance.now()-began};
  return true;
}

function commitCell(x,y,type=currentTool,direct=false){
  if(x<0||y<0||x>=blueprint.width||y>=blueprint.height)return false;
  if(direct?!repairSite(x,y):locked(x,y)){notify(mode==='investigation'?t('馆藏结构固定；可以修改虚线框内的检修位置。',"Edit the repair sites marked by dashed outlines."):t('关卡的边界端口固定；请在实验区内接线。',"The ports are fixed. Lay Track between them."));return false;}
  const old=blueprint.cells.find(c=>c.x===x&&c.y===y);
  if(type==='erase'){if(!old)return false;blueprint.cells=blueprint.cells.filter(c=>c!==old);if(old.type==='source')blueprint.seeds=(blueprint.seeds||[]).filter(s=>s.port!==old.label);return true;}
  if(!TYPES.includes(type)||!allowed(type))return false;
  if(old?.type===type&&(old.dir??0)===brushDir)return false;
  if(old?.type==='source')blueprint.seeds=(blueprint.seeds||[]).filter(s=>s.port!==old.label);
  blueprint.cells=blueprint.cells.filter(c=>c!==old);
  const cell={x,y,type,dir:brushDir};if(type==='sieve')cell.p=2;if(type==='delay'||type==='stamp')cell.p=1;
  if(type==='source'||type==='sink'){let i=1;const prefix=type==='source'?'in':'out';while(blueprint.cells.some(c=>c.label===prefix+i))i++;cell.label=prefix+i;}
  blueprint.cells.push(cell);selected={x,y};return true;
}
function undo(){if(!undoStack.length)return;beginEdit();redoStack.push(copy(blueprint));blueprint=undoStack.pop();afterEdit();}
function redo(){if(!redoStack.length)return;beginEdit();undoStack.push(copy(blueprint));blueprint=redoStack.pop();afterEdit();}
function rotate(){
  if(currentTool==='select'&&selected){const c=blueprint.cells.find(c=>c.x===selected.x&&c.y===selected.y);if(c&&!locked(c.x,c.y)){checkpoint();c.dir=((c.dir??0)+1)%4;afterEdit();return;}}
  brushDir=(brushDir+1)%4;renderToolbelt();drawDirty=true;
}
function renderInputs(){return panels.renderInputs();}
function inject(){
  try{
    const values=[...$('input-controls').querySelectorAll('input')].map(i=>({port:i.dataset.port,value:Number(i.value)}));
    if(!values.length)return;
    for(const e of values)if(!Number.isSafeInteger(e.value)||e.value<0)throw new Error(t('请输入非负安全整数。',"Enter a nonnegative whole number in the supported range."));
    const fresh=engine.halted||(engine.tick===0&&pendingDemo),cursor=fresh?0:engine.tick,at=cursor+1;
    if(at>100000)throw Error(t('注入将超出工作台的 100000 拍范围。请先复位或回到更早的时刻。',"This drop would start after T100000. Reset or seek to an earlier tick."));
    const nextInputs=[...(fresh?[]:experimentInputs),...values.map(e=>({...e,at}))];
    const nextReplay=new ReplaySession(blueprint,nextInputs,replay.options);
    const nextReference=referenceBlueprint?new ReplaySession(referenceBlueprint,nextInputs,replay.options):null;
    nextReplay.seek(cursor);if(nextReference)nextReference.seek(cursor);
    setRunning(false);clearTimeout(seekTimer);
    foley.silence();divergenceAnnounced=false;
    experimentInputs=nextInputs;replay=nextReplay;referenceReplay=nextReference;engine=nextReplay.engine;pendingDemo=false;
    recordA=[];recordB=[];recordThrough=0;lastComparison=null;comparisonMarks=null;evidence=null;
    const count=values.length;
    persist();renderInputs();renderExperimentSummary();renderEvidence();updateState();notify(t(`已安排 ${count} 滴信号 · T ${at}`,`Scheduled ${count} ${count===1?'drop':'drops'} at T ${at}.`));drawDirty=uiDirty=true;
  }catch(e){notify(e.message);}
}

function renderMission(){return panels.renderMission();}
function selectedTile(){return selected&&blueprint.cells.find(c=>c.x===selected.x&&c.y===selected.y);}
function renderSelection(){return panels.renderSelection();}
function parameterAt(p){
  const handle=fieldRender.parameterHits?.find(h=>p.x>=h.x&&p.x<=h.x+h.width&&p.y>=h.y&&p.y<=h.y+h.height);
  const g=handle?{x:handle.cellX,y:handle.cellY}:gridAt(p);
  const cell=blueprint.cells.find(c=>c.x===g.x&&c.y===g.y);
  return parameterTypes.has(cell?.type)?cell:null;
}
function changeParameter(cell,requested,saveUndo=true){
  if(!cell||!editableSite(cell.x,cell.y))return false;
  const min=cell.type==='sieve'?2:cell.type==='delay'?1:0;
  const max=cell.type==='delay'?(mode==='investigation'?256:999999999):Number.MAX_SAFE_INTEGER;
  const next=Math.min(max,Math.max(min,requested));
  if(next===(cell.p??(cell.type==='sieve'?2:1)))return false;
  const began=performance.now();
  if(saveUndo)checkpoint();else beginEdit();
  cell.p=next;
  if(!afterEdit({parameter:true,began}))return false;
  if(cursorTick()>0)foley.action('drag-step');
  lastEdit.ms=performance.now()-began;
  return true;
}
function positionParts(){
  if(!quickSite||$('quick-parts').hidden)return;
  const bar=$('quick-parts'),s=camera.scale;
  const x=camera.x+(quickSite.x+.5)*s,y=camera.y+(quickSite.y+.5)*s;
  const left=Math.max(8,Math.min(canvasW-bar.offsetWidth-8,x-bar.offsetWidth/2));
  const top=Math.max(8,Math.min(canvasH-bar.offsetHeight-8,y+s*.67+20));
  bar.style.left=left+'px';bar.style.top=top+'px';
}
function selectOnField(g){
  closeInspector();selected={x:g.x,y:g.y};
  const parts=repairSite(g.x,g.y)?entry.allowed:[];
  if(parts.length<2){renderSelection();return;}
  quickSite=selected;
  const bar=$('quick-parts'),cell=selectedTile();
  bar.hidden=false;
  bar.replaceChildren(...parts.map(type=>{
    const button=document.createElement('button'),name=type==='track'?t('导轨','Track'):materialInfo(type).name;
    button.type='button';button.dataset.replace=type;
    button.setAttribute('aria-pressed',String(cell?.type===type));
    button.innerHTML=glyph(type,cell?.dir??0)+'<span>'+escapeHTML(name)+'</span>';
    button.onclick=()=>{
      if(selectedTile()?.type===type)return;
      checkpoint();const savedDir=brushDir;brushDir=selectedTile()?.dir??0;
      const changed=commitCell(g.x,g.y,type,true);brushDir=savedDir;
      if(changed&&afterEdit()){
        selectOnField(g);bar.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
      }else discardEdit();
    };
    return button;
  }));
  positionParts();drawDirty=true;
}
function updateQueues(){return panels.updateQueues();}
function inGrid({x,y}){return x>=0&&y>=0&&x<blueprint.width&&y<blueprint.height;}
function toggleProbe(x,y){
  if(!canUseProbe(mode,entry)||!inGrid({x,y}))return;
  const i=probes.findIndex(p=>p.x===x&&p.y===y);
  if(i>=0)probes.splice(i,1);
  else{
    if(probes.length>=4){notify(t('最多同时观察四个探针。',"Up to four probes can be active at once."));return;}
    probes.push({x,y});
    if(!$('scope').classList.contains('expanded'))$('scope-toggle').click();
  }
  document.documentElement.style.setProperty('--probe-space',`${probes.length*15}px`);
  if(currentTool!=='probe'){selected={x,y};renderSelection();}
  syncInstrument();persist();resize();
}

function fitView(){cameraFitted=true;resize();}
function zoomAt(factor,x,y){
  const plate=layout.plate||{x:0,y:0,width:canvasW,height:canvasH};
  x??=plate.x+plate.width/2;y??=plate.y+plate.height/2;
  cameraFitted=false;const before=camera.scale;camera.scale=Math.max(.65,Math.min(70,before*factor));const actual=camera.scale/before;camera.x=x-(x-camera.x)*actual;camera.y=y-(y-camera.y)*actual;positionInspector();drawDirty=true;
}
function resize(){
  if(onHome)return;
  const measured=measureStudioLayout(field),dpr=Math.min(devicePixelRatio||1,2);
  canvasW=measured.width;canvasH=measured.height;
  const sheet=studioPlate(measured);
  const {plate,phaseRect}=splitStudioPlate(sheet,Boolean(instrument?.enabled),canvasW);
  if(blueprint&&!drag){
    const extra=showComparison?(referenceBlueprint?.cells||[]):[];
    const fitted=fitStudio(blueprint,measured,extra.concat(entry?.editable||[]),{plate,phaseRect,stage:entry?.stageKind});
    layout={...measured,scene:fitted.scene,plate,phaseRect};
    if(cameraFitted)camera=fitted.camera;
  }
  for(const[canvas,context,width,height]of[[field,ctx,canvasW,canvasH],[timeline,tctx,timeline.clientWidth,timeline.clientHeight]]){
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    context.setTransform(dpr,0,0,dpr,0,0);
  }
  positionInspector();positionParts();drawDirty=uiDirty=true;
}
function localPoint(e){const r=field.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
function onPlate({x,y}){
  const r=layout.phaseRect;
  return x>=0&&y>=0&&x<canvasW&&y<canvasH&&!(r&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
}
function outputAt(p){return fieldRender.outputHits.find(h=>Math.abs(h.x-p.x)<=h.width/2&&Math.abs(h.y-p.y)<=h.height/2);}
function gridAt(p){return {x:Math.floor((p.x-camera.x)/camera.scale),y:Math.floor((p.y-camera.y)/camera.scale)};}
function hitCell(p){if(camera.scale<14){const c=blueprint.cells.find(c=>!['track','cross'].includes(c.type)&&Math.abs(camera.x+(c.x+.5)*camera.scale-p.x)<=8&&Math.abs(camera.y+(c.y+.5)*camera.scale-p.y)<=8);if(c)return{x:c.x,y:c.y};}return gridAt(p);}



function drawField(now){
  const model=studioState();
  model.inspectedOutput=inspectedOutput||pinnedOutput;
  model.phase=currentPhase();
  model.transparentPaper=true;model.paperColor=paperColor;
  if (entry?.stageKind==='silent'&&quickSite&&!$('quick-parts').hidden) {
    const menu=$('quick-parts').getBoundingClientRect(),frame=field.getBoundingClientRect();
    model.quickPartsRect={x:menu.left-frame.left,y:menu.top-frame.top,width:menu.width,height:menu.height};
  }
  if(!cameraFitted)model.sceneRect={x:0,y:0,width:canvasW,height:canvasH};
  if(mode==='campaign'&&engine?.faults.length)model.trial=currentTrial();
  fieldRender=renderField(ctx,model,now);
  $('zoom-label').textContent=`${Math.round(camera.scale/24*100)}%`;
}
function drawTimeline(){chronograph.draw();}

function soundStep(session,branch,lastId,fromTick) {
  if(!soundEnabled || !session || branch==='b'&&!showComparison) return;
  const machine=session.engine;
  const events=[];
  for(let i=machine.journal.length-1;i>=0 && machine.journal[i].id>lastId;i--) events.push(machine.journal[i]);
  const arrivals=instrument.bindings.flatMap(binding=>bindingEvents(machine,binding,{fromTick}));
  foley.consume({engine:machine,events:events.reverse(),branch,instrument:{...instrument,enabled:true},arrivals,clock:replay});
}
function advance(count=1){
  if(!engine)return;for(let i=0;i<count;i++){
    if(engine.tick>=experimentHorizon){setRunning(false);notify(t('已到观察终点。可延长观察窗。','Observation horizon reached. Extend the window to continue.'));break;}
    const beforeCount=engine.outputs.length+(referenceReplay?.engine.outputs.length||0);
    const beforeIdle=engine.idle(),beforeRefIdle=referenceReplay?.engine.idle();
    const fromTick=engine.tick,aId=engine.journal.at(-1)?.id??0,bId=referenceReplay?.engine.journal.at(-1)?.id??0;
    engine=replay.step(1);
    if(referenceReplay)referenceReplay.seek(engine.tick);
    soundStep(replay,'a',aId,fromTick);
    soundStep(referenceReplay,'b',bId,fromTick);
    pendingDemo=false;lastStepAt=performance.now();
    if(referenceReplay&&(engine.outputs.length+referenceReplay.engine.outputs.length!==beforeCount||beforeIdle!==engine.idle()||beforeRefIdle!==referenceReplay.engine.idle()||engine.halted||referenceReplay.engine.halted)){
      recordComparison();soundDivergence();
      renderExperimentSummary();
    }
    if(engine.faults.length||referenceReplay?.engine.faults.length){setRunning(false);break;}
    const twinHold=mode==='stage'&&entry.stageKind==='twin';
    if(!twinHold&&engine.idle()&&(!referenceReplay||referenceReplay.engine.idle())){setRunning(false);finishExperiment();break;}
    if(engine.tick>=experimentHorizon){
      if(mode==='stage'&&entry.stageKind==='tides'&&running){
        if(experimentHorizon<replay.options.maxTick)experimentHorizon=Math.min(replay.options.maxTick,experimentHorizon+entry.budget);
        else{resetEngine(true);setRunning(true);}
        continue;
      }
      setRunning(false);finishExperiment();break;
    }
  }drawDirty=uiDirty=true;
}
function updateState(){
  if(!engine)return;const s=engine.snapshot();$('tick-label').textContent=`T ${String(cursorTick()).padStart(6,'0')}`;
  const label=$('run-state');label.textContent=engine.faults.length?'FAULT':running?'FLOWING':engine.tick===0?'READY':engine.idle()?(s.waiting?t('静止缺流','STARVED'):t('已静止','SETTLED')):'PAUSED';label.className=`state-indicator ${running?'live':''} ${engine.faults.length?'error':''}`;
  const fault=engine.faults[0],banner=$('fault-banner');
  banner.hidden=mode==='campaign'||!fault;
  if(!banner.hidden)banner.textContent=`T ${fault.tick} · ${fault.code}${fault.x!=null?` @ ${fault.x},${fault.y}`:''} — ${fault.message}`;
  const reading=$('trial-reading'),wasHidden=reading.hidden;
  panels.renderTrial(currentTrial(),evidence);
  // Clearing a result changes the fitted view before the next stroke can start.
  if(reading.hidden!==wasHidden)resize();
  const outs=engine.outputs.filter(e=>!e.port.startsWith('_'));$('output-count').textContent=outs.length;const grouped=new Map();for(const e of outs){if(!grouped.has(e.port))grouped.set(e.port,[]);grouped.get(e.port).push(e.value);}
  $('output-readings').innerHTML=grouped.size?[...grouped].slice(0,12).map(([port,values])=>`<div class="reading"><span>${escapeHTML(port)}</span><b title="${values.slice(-30).join(', ')}">${values.slice(-8).join(' · ')}</b></div>`).join(''):`<span class="muted">${t('尚无信号到达','No arrivals yet')}</span>`;
  if(document.activeElement!==$('observation-horizon'))$('observation-horizon').value=experimentHorizon;
  updateQueues();drawTimeline();$('back-step').disabled=cursorTick()===0;$('time-cursor').max=experimentHorizon;$('time-cursor').value=cursorTick();$('cursor-readout').textContent=`T ${cursorTick()}`;panels.renderStage();
  const status=$('stage-status'), first=showComparison&&lastComparison?.first;
  let state='',message='';
  if(first){state=first.reason==='silent-divergence'?'silent':'divergent';message=state==='silent'?t('静默分歧','Silent Divergence'):first.lineage?t('谱系分歧','Lineage Divergence'):t('首次分歧','First Divergence');message+=' · T'+first.observedAt;}
  else if(showComparison&&syncedAt!==null&&lastComparison?.equal){state='synced';message=comparisonContract(comparisonRule).matchLineage?t('谱系已对齐','Lineage Synced'):t('双轨已对齐','Outputs Synced');}
  else if(mode==='stage'){state='observing';message=running?t('观测中','Observing'):t('驻留','Holding');}
  status.hidden=!message;
  if(status.dataset.state!==state)status.dataset.state=state;
  if(status.textContent!==message)status.textContent=message;
}
function frame(now){
  if(onHome){
    lastTime=now;
    if(document.visibilityState==='visible')home.frame(now);
    requestAnimationFrame(frame);
    return;
  }
  const began=performance.now(),rawDelta=now-lastTime,dt=Math.min(rawDelta,100),wasRunning=running,beforeTick=engine?.tick??0;lastTime=now;
  const visible=document.visibilityState==='visible';
  if(running){accumulator+=dt*speeds[+$('speed').value]/1000;let n=Math.min(32,Math.floor(accumulator));if(n){accumulator-=n;advance(n);}}
  if(visible&&(drawDirty||running||fieldRender.animationActive&&!reducedMotion)){drawField(now);drawDirty=false;}if(uiDirty){updateState();uiDirty=false;}
  if((wasRunning||fieldRender.animationActive||frameAuditActive)&&rawDelta>0&&visible){frameMeasurements.push({interval:rawDelta,work:performance.now()-began,ticks:(engine?.tick??0)-beforeTick});if(frameMeasurements.length>2000)frameMeasurements.shift();}
  requestAnimationFrame(frame);
}
function renderingReport(){
  const quantile=(a,q)=>{if(!a.length)return null;const sorted=a.slice().sort((x,y)=>x-y);return Math.round(sorted[Math.floor((sorted.length-1)*q)]*100)/100;};
  const intervals=frameMeasurements.map(x=>x.interval),work=frameMeasurements.map(x=>x.work),median=quantile(intervals,.5);
  return{scope:'recent visible machine frames',frames:intervals.length,simulatedTicks:frameMeasurements.reduce((n,f)=>n+f.ticks,0),medianFrameMs:median,p95FrameMs:quantile(intervals,.95),p95WorkMs:quantile(work,.95),medianFPS:median?Math.round(1000/median*10)/10:null,retainedFrameLimit:2000};
}

function hoverFeedback(g){
  const cell=blueprint?.cells.find(c=>c.x===g?.x&&c.y===g?.y),hint=$('material-hint');
  if(!hint)return;hint.hidden=!cell&&!(repairMode&&g);
  if(cell){hint.textContent=materialInfo(cell.type).hint;hint.dataset.state=locked(cell.x,cell.y)?'fixed':'editable';}
  else if(repairMode&&g){hint.textContent=currentTool==='erase'?t('按住右键或拖动擦除 · 固定端口会保留',"Drag to erase. Fixed ports stay in place."):currentTool==='select'?t('空白处按住拖动，即可铺轨',"Drag across empty cells to lay Track."):materialInfo(currentTool)?.hint||t('在网格上拖动绘制导轨',"Drag across the grid to lay Track.");hint.dataset.state='build';}
  else{hint.textContent='';hint.dataset.state='quiet';}
}
function beginStroke(g,type,p){
  if(type==='track'&&inGrid(g))dismissFirstDropGuide();
  checkpoint();closeInspector();
  const stroke=createStroke(blueprint,{type,dir:brushDir,canEdit:(x,y)=>!locked(x,y),canPlace:t=>allowed(t)});
  stroke.push(g);blueprint=stroke.blueprint;
  drag={kind:'stroke',stroke,type,start:p,startGrid:g,last:g,moved:false,wasRunning:running,originalCell:editTransaction.blueprint.cells.find(c=>c.x===g.x&&c.y===g.y)};
  setRunning(false);drawDirty=true;
}
field.addEventListener('pointerdown',e=>{
  if(![0,1,2].includes(e.button))return;
  const p=localPoint(e);
  if(!onPlate(p))return;
  field.focus({preventScroll:true});const g=gridAt(p);field.setPointerCapture(e.pointerId);
  const cell=blueprint.cells.find(c=>c.x===g.x&&c.y===g.y);
  const param=e.button===0&&!e.altKey&&currentTool!=='probe'&&parameterAt(p);
  if(param&&editableSite(param.x,param.y)){
    claimControl(false);closeInspector();selected={x:param.x,y:param.y};
    drag={kind:'parameter',cell:param,start:p,initial:param.p??(param.type==='sieve'?2:1),moved:false};
    drawDirty=true;return;
  }
  claimControl(false);
  if(e.button===2){e.preventDefault();if(repairMode)beginStroke(g,'erase',p);return;}
  if(e.button===0&&!e.altKey&&currentTool==='probe'){toggleProbe(g.x,g.y);return;}
  const outputHit=e.button===0&&!e.altKey&&outputAt(p);
  if(outputHit||e.button===1||e.altKey||!repairMode||currentTool==='select'&&cell){
    drag={kind:'pan',start:p,cam:{...camera},moved:false,grid:hitCell(p),outputHit};
    return;
  }
  beginStroke(g,currentTool==='select'?'track':currentTool,p);
});
field.addEventListener('pointermove',e=>{
  const p=localPoint(e),g=gridAt(p),atOutput=!drag&&currentTool!=='probe'&&outputAt(p);
  const param=onPlate(p)&&parameterAt(p);
  inspectedOutput=atOutput||null;
  field.style.cursor=drag?.kind==='parameter'||param&&editableSite(param.x,param.y)?'ns-resize':atOutput?'pointer':'';
  hovered=!atOutput&&onPlate(p)&&inGrid(g)?g:null;
  $('coordinates').hidden=!hovered;$('coordinates').textContent=`x ${g.x} / y ${g.y}`;hoverFeedback(hovered);
  if(drag?.kind==='parameter'){
    const steps=Math.trunc((drag.start.y-p.y)/12);
    if(changeParameter(drag.cell,drag.initial+steps,!drag.moved))drag.moved=true;
  }else if(drag?.kind==='pan'){
    const dx=p.x-drag.start.x,dy=p.y-drag.start.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;
    if(drag.moved){cameraFitted=false;camera.x=drag.cam.x+dx;camera.y=drag.cam.y+dy;positionParts();}
  }else if(drag?.kind==='stroke'){
    if(Math.abs(p.x-drag.start.x)+Math.abs(p.y-drag.start.y)>5)drag.moved=true;
    if(onPlate(p)&&(g.x!==drag.last.x||g.y!==drag.last.y)){drag.stroke.push(g);blueprint=drag.stroke.blueprint;drag.last=g;}
  }
  drawDirty=true;
});
function pointerUp(){
  if(!drag)return;const ended=drag;drag=null;
  if(ended.kind==='parameter'){if(ended.moved)persist();else selectOnField(ended.cell);}
  else if(ended.kind==='pan'&&!ended.moved){
    if(ended.outputHit){
      const h=ended.outputHit;
      if(mode==='stage'){closeInspector();pinnedOutput=h;}
      else traceOutput(h.branch,h.index,h.event);
    }else selectOnField(ended.grid);
  }
  else if(ended.kind==='stroke'){
    if(!ended.moved&&ended.originalCell&&ended.type==='track'){discardEdit(true);selected=ended.startGrid;renderSelection();}
    else if(ended.stroke.changed){blueprint=ended.stroke.finish().blueprint;selected=null;afterEdit();renderToolbelt();}
    else{discardEdit(true);if(ended.type!=='erase'&&ended.originalCell){selected=ended.startGrid;renderSelection();}}
    if(ended.wasRunning&&!engine.halted)setRunning(true);
  }
  drawDirty=true;positionInspector();
}
function cancelPointer(){if(drag?.kind==='stroke'){discardEdit(true);if(drag.wasRunning)setRunning(true);}if(drag?.kind==='parameter'&&drag.moved)persist();drag=null;drawDirty=true;}
field.addEventListener('pointerup',pointerUp);field.addEventListener('pointercancel',cancelPointer);
field.addEventListener('pointerleave',()=>{hovered=null;inspectedOutput=null;field.style.cursor='';$('coordinates').hidden=true;hoverFeedback(null);drawDirty=true;});
field.addEventListener('contextmenu',e=>e.preventDefault());
let lastWheelRotation=0;
field.addEventListener('wheel',e=>{
  e.preventDefault();
  const p=localPoint(e),param=onPlate(p)&&parameterAt(p);
  if(param){
    e.stopPropagation();claimControl(false);
    if(e.deltaY&&editableSite(param.x,param.y)){
      selected={x:param.x,y:param.y};
      changeParameter(param,(param.p??(param.type==='sieve'?2:1))-Math.sign(e.deltaY));
    }
    return;
  }
  claimControl();
  if(repairMode&&TYPES.includes(currentTool)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const now=performance.now();if(now-lastWheelRotation>100){brushDir=(brushDir+(e.deltaY<0?3:1))%4;lastWheelRotation=now;renderToolbelt();drawDirty=true;}}
  else{const p=localPoint(e);zoomAt(Math.exp(-e.deltaY*.0015),p.x,p.y);}
},{passive:false});
field.addEventListener('dblclick',e=>{
  const p=localPoint(e),cell=hitCell(p);
  if(currentTool==='probe')return;
  if(repairSite(cell.x,cell.y)){closeInspector();selected=cell;renderSelection();return;}
  if(!repairMode)zoomAt(1.8,p.x,p.y);
});
// Two-finger pinch works in the same coordinate space as wheel zoom.
field.addEventListener('touchstart',e=>{if(e.touches.length===2){cancelPointer();const[a,b]=e.touches,r=field.getBoundingClientRect();gesture={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top};}},{passive:true});
field.addEventListener('touchmove',e=>{if(e.touches.length===2&&gesture){e.preventDefault();const[a,b]=e.touches,r=field.getBoundingClientRect(),dist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),x=(a.clientX+b.clientX)/2-r.left,y=(a.clientY+b.clientY)/2-r.top;zoomAt(dist/gesture.distance,gesture.x,gesture.y);camera.x+=x-gesture.x;camera.y+=y-gesture.y;gesture={distance:dist,x,y};}},{passive:false});field.addEventListener('touchend',()=>gesture=null);

function showTransfer(importing=false){return dialogs.showTransfer(importing);}

async function verifyCurrent(){
  if(mode==='investigation'){verifyInvestigation();return;}
  if(verifying||mode==='sketch')return;setRunning(false);verifying=true;uiDirty=true;const id=entry.id,kind=mode,bp=copy(blueprint),requestId=++requestSequence;let result;
  try{
    if(globalThis.RILL_WORKER_SOURCE&&typeof Worker!=='undefined'){
      result=await new Promise((resolve,reject)=>{const url=URL.createObjectURL(new Blob([globalThis.RILL_WORKER_SOURCE],{type:'text/javascript'}));worker=new Worker(url);URL.revokeObjectURL(url);const timer=setTimeout(()=>{worker?.terminate();reject(new Error(t('验算达到 90 秒预算；请下载 CLI 检查复杂蓝图。',"Verification reached the 90-second limit. Use the CLI for complex blueprints.")));},90000);worker.onmessage=e=>{if(e.data.requestId!==requestId)return;clearTimeout(timer);worker.terminate();worker=null;if(e.data.error)reject(new Error(e.data.error));else resolve(e.data.result);};worker.onerror=e=>{clearTimeout(timer);worker?.terminate();worker=null;reject(new Error(e.message));};worker.postMessage({mode:kind==='campaign'?'level':'master',id,blueprint:bp,requestId});});
    }else{await new Promise(r=>setTimeout(r,30));result=await (kind==='campaign'?runLevel(id,bp):runMaster(id,bp));}
    if(mode!==kind||entry?.id!==id||JSON.stringify(blueprint)!==JSON.stringify(bp)){notify(t('验证已完成，但当前机器已改变；请重新验证。',"The machine changed during verification. Check the current version."));return;}
    showVerification(result,kind,id);
  }catch(e){openModal('VERIFICATION / INTERRUPTED',`<h2>${t('这台机器需要检查。','This machine needs a closer look.')}</h2>
    <p class="fail">${escapeHTML(errorText(e.message))}</p>
    <p>${t('可以先单步运行，检查断路、入口方向和未到达的配对信号。','Step through the run and check for gaps, inlet directions and waiting signals.')}</p>`);}
  finally{verifying=false;uiDirty=true;}
}
function showVerification(result,kind,id){
  const total=result.total??result.cases??0,passed=typeof result.passed==='boolean'?(result.passed?total:0):result.passed??0,success=result.ok??(typeof result.passed==='boolean'?result.passed:passed===total&&!(result.failures?.length));
  if(success){modified=false;panels.renderStage();}if(success&&kind==='campaign'){completed[id]=true;try{localStorage.setItem('rill-completed-v1',JSON.stringify(completed));}catch{}renderCatalog();}
  let onward=null;
  if(success&&kind==='campaign'){
    const next=LEVELS[LEVELS.indexOf(entry)+1];
    onward={
      label:next?t(`下一关 · ${next.title}`,`Next · ${entryText(next,'title')}`):t('去《迟到的证词》','Open Late Testimony'),
      open(){closeModal();if(next)loadEntry('campaign',next);else loadEntry('investigation',CASES[0]);}
    };
  }
  dialogs.showVerification(result,{success,total,passed,metrics:result.metrics||metrics(blueprint),id,onward});
}

function showTrace(){return dialogs.showTrace();}

function showGuide(){return dialogs.showGuide();}

function renderExperimentSummary(){return panels.renderExperimentSummary();}
function renderCase(){return panels.renderCase();}
function focusSelected(force=false){
  if(!selected){notify(t('先选择一个元件。',"Select a tile first."));return;}
  focusLocation(selected,force);
}
function focusLocation(cell,force){
  const r=layout.scene,x=camera.x+(cell.x+.5)*camera.scale,y=camera.y+(cell.y+.5)*camera.scale;
  if(force||camera.scale<26||x<r.x||x>r.x+r.width||y<r.y||y>r.y+r.height){
    cameraFitted=false;
    camera.scale=Math.max(camera.scale,34);
    camera.x=r.x+r.width*.42-(cell.x+.5)*camera.scale;
    camera.y=r.y+r.height*.45-(cell.y+.5)*camera.scale;
  }
  positionInspector();drawDirty=true;
}

function seekClock(tick){
  if(!replay)return;foley.silence();claimControl();setRunning(false);clearTimeout(seekTimer);
  try{
    const target=Math.max(0,Math.min(experimentHorizon,Math.round(tick)));
    engine=replay.seek(target);if(referenceReplay)referenceReplay.seek(target);
    faultCursor=engine.halted?target:0;
    if(mode==='campaign'&&evidence&&engine.tick<=evidence.output.tick)clearEvidence();
    lastStepAt=performance.now();drawDirty=uiDirty=true;updateState();
  }
  catch(e){notify(e.message);}
}
function recordComparison(a=engine,b=referenceReplay?.engine,through=a.tick) {
  recordA=a.outputs.slice();
  recordB=b?.outputs.slice()??[];
  recordThrough=through;
  lastComparison=b?observePair(a,b,comparisonRule):null;
  const first=lastComparison?.first;
  comparisonMarks=first?forensicMarks(a,b,first):null;
}
function soundDivergence(){
  const first=lastComparison?.first;
  if(first && soundEnabled && showComparison && !divergenceAnnounced){
    foley.divergence({tick:first.observedAt,reason:first.reason,evidence:first,engines:{a:engine,b:referenceReplay.engine},clock:replay});
    divergenceAnnounced=true;
  }
}
function finishExperiment(){
  introActive=false;document.body.dataset.intro='false';inputsDirty=false;
  recordComparison();
  if(evidence?.comparison)clearEvidence();
  if(!entry?.comparison?.matchLineage)recordCaseWitness();
  renderExperimentSummary();drawDirty=uiDirty=true;
}
function recordCaseWitness(){
  const first=lastComparison?.first;
  if(mode!=='investigation'||!first||experimentInputs.length>4096)return;
  const rule=comparisonContract(entry.comparison);
  if(rule.matchLineage && (!comparisonContract(comparisonRule).matchLineage || !first.lineage ||
      evidence?.comparison!==first || !evidence.lineage?.complete))return;
  const options={provenance:rule.matchLineage};
  const original=new Engine(getBlueprint(entry.file),options),reference=new Engine(getBlueprint(entry.referenceFile),options);
  for(const input of experimentInputs){
    original.schedule(input.port,input.value,input.at);
    reference.schedule(input.port,input.value,input.at);
  }
  const end=Math.min(recordThrough,experimentHorizon,witnessHorizon(entry,experimentInputs));
  original.run(end);reference.run(end);
  const observed=observePair(original,reference,rule).first;
  if(!observed || rule.matchLineage && (!observed.lineage||observed.port!==first.port||observed.index!==first.index))return;
  const progress=caseProgress[entry.id]||{};
  caseProgress[entry.id]={...progress,witness:{inputs:copy(experimentInputs),tick:observed.observedAt},solved:Boolean(progress.repaired)};
  saveCaseProgress();renderCase();renderCatalog();
}
function runExperiment(audible=true,locate=true){
  if(!replay)return;setRunning(false);clearTimeout(seekTimer);
  try{
    engine=replay.seek(experimentHorizon);
    if(referenceReplay)referenceReplay.seek(experimentHorizon);
    finishExperiment();chronograph.fit();updateState();
    const d=lastComparison?.first;
    if(d){
      if(locate)seekClock((d.lineage||d.reason==='silent-divergence'?d.observedAt:d.tick)+1);
      if(audible)soundDivergence();
      notify(t(`分歧已重现 · ${d.port} 第 ${d.index+1} 滴 · T ${d.tick}`,`Divergence · ${d.port} drop ${d.index+1} at T ${d.tick}`),!showComparison);
    }else if(lastComparison?.blocked)notify(t('有分支执行错误，请检查线路。','A branch stopped with a fault. Check the route.'));
    else if(lastComparison?.reason==='lineage-unavailable')notify(t('来源记录已截断，无法判定这次比较。','The lineage record is incomplete. This comparison is undecided.'));
    else if(lastComparison?.pending)notify(t('输出尚在途中，请延长观察再判断。','Signals are still in flight. Extend the run to see the outcome.'));
    else if(referenceReplay)notify(t(`截至 T ${recordThrough}，当前实验的输出一致。`,`Outputs agree through T ${recordThrough}.`));
    else notify(t(`实验已运行到 T ${engine.tick}。`,`Run complete at T ${engine.tick}.`));
  }
  catch(e){notify(e.message);}
}
function nextActivity(){
  const target=selected||probes.at(-1);
  if(!target){notify(t('先选择一个需要观察的格子。',"Select a cell to observe first."));return;}setRunning(false);const limit=experimentHorizon;
  while(engine.tick<limit&&!engine.halted){
    const before=engine.journal?.at(-1)?.id||0;
    replay.step();engine=replay.engine;if(referenceReplay)referenceReplay.seek(engine.tick);
    const events=engine.journal||[];
    if(events.some(e=>e.id>before&&e.x===target.x&&e.y===target.y)){
      drawDirty=uiDirty=true;updateState();
      notify(t(`停在选中格的真实活动之后 · T ${engine.tick}`,`Paused just after the next event at this cell · T ${engine.tick}`));
      return;
    }
    if(engine.idle()&&(!referenceReplay||referenceReplay.engine.idle()))break;
  }
  drawDirty=uiDirty=true;notify(t('预算内未观察到该格的新活动。',"No further events at this cell within the run limit."));
}
function showSchedule(){return dialogs.showSchedule();}

function showCaseHint(){return dialogs.showCaseHint();}

async function verifyInvestigation(){
  if(verifying)return;setRunning(false);verifying=true;uiDirty=true;const id=entry.id,bp=copy(blueprint);
  try{
    let result;
    if(globalThis.RILL_WORKER_SOURCE&&typeof Worker!=='undefined')result=await new Promise((resolve,reject)=>{const url=URL.createObjectURL(new Blob([globalThis.RILL_WORKER_SOURCE],{type:'text/javascript'})),w=new Worker(url);URL.revokeObjectURL(url);const timer=setTimeout(()=>{w.terminate();reject(Error(t('验证超过预算。请用 CLI 检查。',"Verification reached its time limit. Use the CLI to check the repair.")));},90000);w.onmessage=e=>{clearTimeout(timer);w.terminate();e.data.error?reject(Error(e.data.error)):resolve(e.data.result);};w.onerror=e=>{clearTimeout(timer);w.terminate();reject(Error(e.message));};w.postMessage({mode:'investigation',id,blueprint:bp});});
    else{await new Promise(r=>setTimeout(r,20));result=runInvestigation(id,bp);}
    if(mode!=='investigation'||entry?.id!==id||JSON.stringify(blueprint)!==JSON.stringify(bp)){notify(t('验证已完成，但机器已改变；请验证当前结构。',"The machine changed during verification. Check the current structure."));return;}
    lastVerification=copy(result);if(result.ok){modified=false;inputsDirty=false;repairMode=false;closeInspector();renderToolbelt();}const progress=caseProgress[id]||{};caseProgress[id]={...progress,repaired:result.ok,solved:Boolean(result.ok&&progress.witness)};saveCaseProgress();renderCase();renderCatalog();
    dialogs.showRepairVerification(result,{witness:progress.witness,bp,id,entry});
  }catch(e){notify(e.message);}finally{verifying=false;uiDirty=true;}
}
function traceOutput(branch,index,ev){
  const first=showComparison&&lastComparison?.first;
  if(first&&index>=0&&index===outputIndexAtOrdinal(branch==='b'?recordB:recordA,first)){
    traceDivergence(branch);
    return;
  }
  seekClock(ev.tick+1);
  const traced=outputAncestry(branch==='b'?referenceReplay?.engine:engine,branch,index,ev);
  if(!traced){
    notify(t('该输出没有可用的溯源记录。',"The event log has no trace for this output."));
    return;
  }
  evidence=traced;
  if(mode==='campaign')closeInspector();
  else{
    const capture=traced.events.find(e=>e.id===traced.id)||traced.events.at(-1);
    selected=capture?{x:capture.x,y:capture.y}:null;
    renderSelection();
  }
  renderEvidence();drawDirty=uiDirty=true;
}
function traceDivergence(branch){
  const first=lastComparison?.first;
  if(!showComparison||!first)return;
  branch??=first.left?'a':'b';
  const output=branch==='a'?first.left:first.right;
  if(!output)return;
  const index=outputIndexAtOrdinal(branch==='a'?recordA:recordB,first);
  // At capture time fewer upstream events have aged out of the journal.
  seekClock(output.tick+1);
  const traced=outputAncestry(branch==='b'?referenceReplay?.engine:engine,branch,index,output);
  const observedCursor=first.observedAt+1;
  if(engine.tick!==observedCursor)seekClock(observedCursor);
  closeInspector();
  setMobileInspector(false);
  const path=traced??{branch,index,output,events:[],complete:false};
  const rejoin=comparisonMarks?.operations?.[branch];
  evidence={...path,comparison:first,operation:rejoin?{event:rejoin,inputs:[]}:traceOperation(path.events),revealedAt:performance.now()};
  if(mode==='investigation'&&entry.comparison.matchLineage)recordCaseWitness();
  if(!$('scope').classList.contains('expanded'))$('scope-toggle').click();
  renderEvidence();drawDirty=uiDirty=true;
}
function locateDivergenceOperation(){
  const event=evidence?.operation?.event;
  if(!event)return;
  closeInspector();
  setMobileInspector(false);
  focusLocation(event,true);
}
function dismissDivergence(){
  clearEvidence();
  ($('scope').classList.contains('expanded')?$('jump-divergence'):$('scope-toggle')).focus({preventScroll:true});
}
function renderEvidence(){return panels.renderEvidence();}



function showSpecimenExport(){return dialogs.showSpecimenExport();}

function acceptSpecimen(text){
  let code=text.trim();
  if(code.startsWith('{')){
    const raw=JSON.parse(code);
    if(raw.title==null)raw.title=t('无题实验','Untitled Experiment');
    code=encodeSpecimen(raw);
  }
  const spec=decodeSpecimen(code);
  const effectiveHorizon=spec.horizon??Math.max(32,spec.cursor||0,...spec.inputs.map(e=>e.at+64));
  if(spec.cursor>100000||effectiveHorizon>100000||spec.inputs.some(e=>e.at>100000))throw Error(t('这份标本超过工作台 100000 拍范围，请使用 CLI 保留完整实验。',"This specimen runs beyond the 100,000-tick limit. Use the CLI for the full experiment."));
  loadEntry('sketch',null,{fresh:true});blueprint=copy(spec.blueprint);referenceBlueprint=spec.reference?copy(spec.reference):null;experimentInputs=copy(spec.inputs);comparisonRule=copy(spec.comparison);instrument=spec.instrument??null;restoreBoundProbes();experimentHorizon=effectiveHorizon;customExperimentTitle=spec.title;experimentNote=spec.note;
  phasePreference=spec.instrument?.enabled??null;
  $('work-name').textContent=experimentTitle();$('description').textContent=spec.note?cardAbstract(spec.note):t('一份可重演的实验标本。每条轨迹都将由保存的网格重新产生。','Replay this specimen to regenerate its traces from the saved grid.');renderMetrics();renderInputs();renderSelection();resetEngine(true);fitView();persist();closeModal();runExperiment(false);seekClock(spec.cursor);
}

$('back-step').onclick=()=>seekClock(Math.max(0,engine.tick-1));$('time-cursor').oninput=e=>{const target=+e.target.value;clearTimeout(seekTimer);if(experimentHorizon>1500){$('cursor-readout').textContent=`${target} / ${experimentHorizon}`;seekTimer=setTimeout(()=>seekClock(target),60);}else seekClock(target);};
$('edit-schedule').onclick=showSchedule;$('focus-cell').onclick=()=>{if(quickSite){quickSite=null;$('quick-parts').hidden=true;renderSelection();}focusSelected(true);};$('next-activity').onclick=nextActivity;
$('jump-divergence').onclick=()=>{if(evidence?.comparison)dismissDivergence();else traceDivergence();};
$('pin-reference').onclick=()=>{
  const tick=cursorTick();
  referenceBlueprint=copy(blueprint);referenceReplay=new ReplaySession(referenceBlueprint,experimentInputs,replay.options);
  referenceReplay.seek(tick);showComparison=true;divergenceAnnounced=wasDivergent=false;syncedAt=null;syncedMarks=null;
  clearEvidence();recordComparison();syncInstrument();renderExperimentSummary();fitView();persist();
  notify(t('已将当前蓝图固定为对照 B。','Current grid pinned as reference B.'),false);
};
for(const input of $('comparison-contract').querySelectorAll('[data-match]')){
  input.onchange=()=>{
    notify('',false);cancelProbe();
    comparisonRule={...comparisonContract(comparisonRule),[input.dataset.match]:input.checked};
    divergenceAnnounced=false;evidence=null;syncedAt=null;syncedMarks=null;wasDivergent=false;
    const cursor=cursorTick(),through=Math.max(recordThrough,cursor);
    recordComparison(replay.seek(through),referenceReplay?.seek(through),through);
    engine=replay.seek(cursor);referenceReplay?.seek(cursor);
    renderEvidence();renderExperimentSummary();drawDirty=uiDirty=true;
    persist();
  };
}
function applyProbeResult(result) {
  probeJob=null;$('probe-divergence').disabled=false;
  if(result.found){
    experimentInputs=result.witness.inputs;
    experimentHorizon=result.witness.cursor;
    resetEngine(true);persist();runExperiment();
  }
  const summary=result.found?t(`最早见证 T${result.witness.cursor-1}`,`Earliest witness T${result.witness.cursor-1}`)
    :t('范围内未见分歧','No witness in this domain');
  const unknown=result.inconclusive?t(` · ${result.inconclusive} 项未定`,` · ${result.inconclusive} inconclusive`):'';
  $('probe-result').textContent=t(`${summary} · ${result.checked} 组输入 · 上限 ${result.end} 拍${unknown}`,`${summary} · ${result.checked} schedules · ${result.end}-tick bound${unknown}`);
}
$('probe-divergence').onclick=()=>{
  if(!referenceBlueprint||probeJob)return;
  claimControl();setRunning(false);
  const experiment={blueprint,reference:referenceBlueprint,inputs:experimentInputs,comparison:comparisonRule,horizon:experimentHorizon};
  $('probe-divergence').disabled=true;$('probe-result').textContent=t('正在试探输入…','Testing schedules…');
  const failed=()=>{cancelProbe();$('probe-result').textContent=t('探针未能完成。请检查双机的输入端口。','Probe interrupted. Check both inlet schedules.');};
  if(!globalThis.RILL_WORKER_SOURCE||typeof Worker==='undefined'){
    try{applyProbeResult(boundedProbe(experiment));}catch{failed();}
    return;
  }
  const url=URL.createObjectURL(new Blob([RILL_WORKER_SOURCE],{type:'text/javascript'}));
  try{
    const job=new Worker(url);probeJob=job;
    job.onmessage=event=>{
      if(job!==probeJob)return;
      job.terminate();
      if(event.data.error)failed();else applyProbeResult(event.data.result);
    };
    job.onerror=()=>{if(job===probeJob)failed();};
    job.postMessage({mode:'probe',experiment});
  }catch{failed();}finally{URL.revokeObjectURL(url);}
};
$('compare-toggle').onclick=()=>{
  foley.silence();showComparison=!showComparison;
  if(!showComparison&&(evidence?.comparison||evidence?.branch==='b'))evidence=null;
  renderEvidence();renderExperimentSummary();resize();
};
$('specimen-export').onclick=showSpecimenExport;
$('pack-specimen').onclick=showSpecimenExport;
const horizonControl=$('observation-horizon');
horizonControl.onchange=()=>{
  const next=horizonControl.valueAsNumber;
  if(!Number.isInteger(next)||next<1||next>100000){
    horizonControl.value=experimentHorizon;
    notify(t('观察终点须为 1 至 100000 的整数。','Choose a whole observation horizon from 1 to 100000.'));return;
  }
  if(next===experimentHorizon)return;
  claimControl();cancelProbe();foley.silence();clearEvidence();
  experimentHorizon=next;divergenceAnnounced=false;
  runExperiment(false,false);persist();
};
horizonControl.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();horizonControl.blur();}};

$('play').onclick=togglePlayback;
$('step').onclick=()=>{if(verifying)return;claimControl();setRunning(false);advance();};
$('reset').onclick=()=>{if(!verifying)resetEngine(true);};
$('inject').onclick=inject;
$('speed').oninput=()=>{$('speed-label').textContent=`${speeds[+$('speed').value]} Hz`;accumulator=0;};$('fit').onclick=fitView;$('zoom-in').onclick=()=>zoomAt(1.3);$('zoom-out').onclick=()=>zoomAt(1/1.3);$('heat').onclick=()=>{heat=!heat;$('heat').classList.toggle('active',heat);$('heat').setAttribute('aria-pressed',heat);drawDirty=true;};$('labels').onclick=()=>{labels=!labels;$('labels').classList.toggle('active',labels);$('labels').setAttribute('aria-pressed',labels);drawDirty=true;};
$('phase-view').onclick=()=>{
  if(!instrument?.bindings.length)return;
  instrument={...instrument,enabled:!instrument.enabled};
  phasePreference=instrument.enabled;
  syncInstrument();fitView();persist();
};
function renderSound(){
  const button=$('sound-toggle');
  button.classList.toggle('active',soundEnabled);
  button.setAttribute('aria-pressed',String(soundEnabled));
  button.title=soundEnabled?t('声景已开启 · 点击静音','Sound on · Mute'):t('声景已静音 · 点击开启','Sound muted · Enable');
}
$('sound-toggle').onclick=()=>{
  soundEnabled=!soundEnabled;foley.setMuted(!soundEnabled);
  if(soundEnabled)foley.unlock();
  try{localStorage.setItem('rill-studio-sound',soundEnabled?'on':'off');}catch{}
  renderSound();
};
$('undo').onclick=undo;$('redo').onclick=redo;$('guide').onclick=showGuide;$('import').onclick=()=>showTransfer(true);$('export').onclick=()=>showTransfer(false);$('trace-table').onclick=showTrace;$('new-sketch').onclick=()=>loadEntry('sketch',null);
$('inspector-toggle').onclick=()=>setMobileInspector(!$('inspector').classList.contains('open'),true);
$('inspector-close').onclick=()=>setMobileInspector(false,true);
document.addEventListener('keydown',e=>{
  if(onHome||e.target.closest('input,textarea,select')||$('modal').open)return;
  const cmd=e.ctrlKey||e.metaKey;
  if(cmd&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if(e.code==='Space'){
    if(e.target.closest('button,a,summary'))return;
    e.preventDefault();
    if(!e.repeat)togglePlayback();
  }else if(e.key==='.'){e.preventDefault();$('step').click();}
  else if(e.key===','){e.preventDefault();seekClock(Math.max(0,engine.tick-1));}
  else if(e.key.toLowerCase()==='r')rotate();
  else if(e.key.toLowerCase()==='f')fitView();
  else if(e.key.toLowerCase()==='h')$('heat').click();
  else if((e.key==='Delete'||e.key==='Backspace')&&selected){e.preventDefault();checkpoint();if(commitCell(selected.x,selected.y,'erase'))afterEdit();else discardEdit();}
  else if(e.target===field&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();
    const param=selectedTile();
    if(!e.shiftKey&&parameterTypes.has(param?.type)&&editableSite(param.x,param.y)&&['ArrowUp','ArrowDown'].includes(e.key)){
      changeParameter(param,(param.p??(param.type==='sieve'?2:1))+(e.key==='ArrowUp'?1:-1));
      return;
    }
    selected=selected||{x:0,y:0};
    const d={ArrowRight:0,ArrowDown:1,ArrowLeft:2,ArrowUp:3}[e.key];
    selected={x:Math.max(0,Math.min(blueprint.width-1,selected.x+DIRS[d][0])),y:Math.max(0,Math.min(blueprint.height-1,selected.y+DIRS[d][1]))};
    if(currentTool!=='probe')renderSelection();
    drawDirty=true;
  }else if(e.target===field&&e.key==='Enter'&&selected){
    e.preventDefault();
    if(currentTool==='probe')toggleProbe(selected.x,selected.y);
    else{checkpoint();if(commitCell(selected.x,selected.y))afterEdit();else discardEdit();}
  }
});

export function bootStudio(){
  panels.bindActions();
  applyTheme();renderSound();
  const alternate=$('language-link');
  if(alternate)language={href:alternate.getAttribute('href'),lang:alternate.hreflang,label:alternate.getAttribute('aria-label'),text:alternate.textContent};
  const toggleTheme=()=>{theme=theme==='paper'?'dark':'paper';applyTheme();home.updateTheme();};
  home=createHome($('home-root'),{language,getBlueprint,getProgress:()=>({completed,caseProgress}),
    getTheme:()=>theme,switchTheme:toggleTheme,prefersReducedMotion:()=>reducedMotion});
  $('work-name').tabIndex=-1;
  $('studio-home').setAttribute('aria-label',t('回到 RILL 首页','RILL Home'));
  $('studio-home').title=t('返回首页','Home');
  motionPreference?.addEventListener('change',e=>{
    reducedMotion=e.matches;
    if(reducedMotion)guideFadeAt=null;
    drawDirty=true;
  });
  $('primary-action').onclick=primaryAction;
  $('repair-toggle').onclick=()=>{if(repairMode){repairMode=false;currentTool='select';if(mode==='master')$('description').textContent=isEnglish()?entryDescription():cardAbstract(entryDescription());closeInspector();renderToolbelt();panels.renderStage();resize();}else enterRepair();};
  $('close-cell').onclick=closeInspector;
  $('theme-toggle').onclick=toggleTheme;
  document.addEventListener('pointerdown',e=>{
    if(onHome)return;
    if(soundEnabled)foley.unlock();
    const settings=$('instrument-settings');
    if(settings.open&&!settings.contains(e.target))settings.open=false;
    claimControl(!e.target.closest('#primary-action,#play,#field,#quick-parts,#cell-inspector,#comparison-contract'));
  },{passive:true,capture:true});
  document.addEventListener('keydown',e=>{if(onHome)return;if(soundEnabled)foley.unlock();if(e.code!=='Space'&&e.key!=='Tab')claimControl(!e.target.closest('#primary-action,#play,#field,#quick-parts,#cell-inspector,#comparison-contract'));if(e.key==='Escape'&&!$('modal').open){closeInspector();setMobileInspector(false,true);$('library').classList.remove('open');$('library-toggle').setAttribute('aria-expanded','false');}});
  globalThis.addEventListener('pagehide',()=>foley.silence());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)foley.silence();});
  $('tab-specimens').onclick=showSpecimens;
  $('tab-stage').onclick=()=>loadEntry('stage',STAGE_INSTRUMENTS[0]);
  for(const button of $('stage-switch').querySelectorAll('[data-stage-kind]')){
    button.onclick=()=>loadEntry('stage',STAGE_INSTRUMENTS.find(s=>s.stageKind===button.dataset.stageKind));
  }
  $('tab-sketch').onclick=()=>loadEntry('sketch',null);
  for(const[id,nextMode,entries]of[['tab-investigations','investigation',CASES],['tab-campaign','campaign',LEVELS],['tab-masters','master',MASTERS]])$(id).onclick=()=>{
    if(mode!==nextMode){loadEntry(nextMode,entries[0]);return;}
    $('library').classList.add('open');$('library-toggle').setAttribute('aria-expanded','true');
  };
  $('library-toggle').onclick=()=>{const open=$('library').classList.toggle('open');$('library-toggle').setAttribute('aria-expanded',String(open));};
  $('modal').addEventListener('close',()=>{$('tab-specimens').classList.remove('active');$('tab-specimens').setAttribute('aria-selected','false');if(blueprint)renderCatalog();});
  chronograph.bindNavigator({start:$('timeline-window-start'),end:$('timeline-window-end'),label:$('timeline-window')});
  $('timeline-fit').onclick=()=>chronograph.fit();$('timeline-zoom-in').onclick=()=>chronograph.zoom(.75);$('timeline-zoom-out').onclick=()=>chronograph.zoom(1.333);$('timeline-pan-left').onclick=()=>chronograph.pan(-.25);$('timeline-pan-right').onclick=()=>chronograph.pan(.25);
  $('scope-toggle').onclick=()=>{const expanded=$('scope').classList.toggle('expanded');$('scope-toggle').setAttribute('aria-expanded',String(expanded));$('scope-toggle').textContent=expanded?'⌄':'⌃';resize();};
  $('demo').onclick=()=>{experimentInputs=copy(demoEvents());experimentHorizon=(mode==='investigation'?entry.ordinaryBudget:entry?.budget)||160;inputsDirty=false;divergenceAnnounced=false;resetEngine(true);chronograph.fit();persist();renderExperimentSummary();notify(t('常规输入已复原。',"Sample inputs restored."));};
  $('scope-empty').hidden=true;
  const observer=new ResizeObserver(resize);
  for(const element of document.querySelectorAll('#viewport,#timeline,#scope,#divergence-reading,#inspector,#transport,#toolbelt,#edit-bar,.work-title,.stage-readout,#comparison-contract,.observation-tools'))observer.observe(element);
  globalThis.addEventListener('hashchange',applyLocation);
  globalThis.addEventListener('popstate',applyLocation);
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest('a[href="#home"],a[href="#play"],a[href="#explore"]');
    if(!link)return;
    // #play is also the transport button. Keep site navigation out of native fragment focus.
    event.preventDefault();
    if(location.hash===link.hash)return;
    history.pushState(null,'',link.hash);
    applyLocation();
  });
  applyLocation();
  requestAnimationFrame(frame);
  // A read-only snapshot, never a backdoor for editing or simulated results.
  globalThis.RILL_INSPECT=()=>({view:onHome?'home':'studio',mode,id:entry?.id,tick:cursorTick(),outputs:copy(engine?.outputs||[]),referenceOutputs:copy(referenceReplay?.engine.outputs||[]),cellsDetail:copy(blueprint?.cells||[]),faults:copy(engine?.faults||[]),cells:blueprint?.cells.length,selected:copy(selected),tool:currentTool,verifying,history:undoStack.length,inputs:copy(experimentInputs),horizon:experimentHorizon,cursor:cursorTick(),comparison:copy(lastComparison),instrument:copy(instrument),phase:copy(currentPhase()),contract:comparisonContract(comparisonRule),forensicMarks:copy(comparisonMarks),reference:Boolean(referenceBlueprint),caseProgress:copy(caseProgress[entry?.id]||{}),evidence:evidence?{complete:evidence.complete,count:evidence.events.length}:null,lastVerification:copy(lastVerification),replay:replay?.stats?.(),rendering:renderingReport(),studio:{version:globalThis.RILL_VERSION,stageKind:entry?.stageKind,lastEdit:copy(lastEdit),rendered:copy({stage:fieldRender.stage,phase:fieldRender.phase,lineages:fieldRender.lineages,droplets:fieldRender.droplets,frames:fieldRender.frames,syncFlash:fieldRender.syncFlash,parameterHits:fieldRender.parameterHits,circuitBounds:fieldRender.circuitBounds}),introActive,running,trial:copy(currentTrial()),firstDropGuide:fieldRender.firstDropGuide,cameraFitted,pendingSourceCount:fieldRender.pendingSourceCount||0,theme,stage:document.body.dataset.stage,repairMode,muted:!soundEnabled,timelineWindow:chronograph.window(),timelineHits:chronograph.hits(),timelineRows:chronograph.rows(),camera:copy(camera),sceneRect:copy(layout.scene),layout:copy(layout),outputHits:copy(fieldRender.outputHits),portLabels:copy(fieldRender.portLabels||[]),audio:foley.stats()}});
}
