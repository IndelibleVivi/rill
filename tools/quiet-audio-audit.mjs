#!/usr/bin/env node
/** Web Audio scheduling tests, explicitly separate from subjective listening. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {Engine} from '../src/engine.mjs';
import {CASES} from '../src/investigations.mjs';
import {createFoley} from '../src/studio/foley.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),checks=[];
function check(name,fn){const detail=fn();checks.push({name,ok:true,...(detail||{})});}
class Param{
  constructor(value=0){this.value=value;this.targets=[];}
  setValueAtTime(v,t){this.value=v;this.targets.push({type:'set',v,t});}
  exponentialRampToValueAtTime(v,t){this.value=v;this.targets.push({type:'exponential',v,t});}
  setTargetAtTime(v,t,c){this.value=v;this.targets.push({type:'target',v,t,c});}
  cancelScheduledValues(){}
}
class Node{
  constructor(kind){this.kind=kind;this.connections=[];this.gain=new Param();this.frequency=new Param();this.detune=new Param();this.Q=new Param();this.started=false;this.stopped=false;}
  connect(destination){this.connections.push(destination);return destination;}
  disconnect(){this.disconnected=true;}
  start(){this.started=true;}
  stop(){this.stopped=true;}
}
class AudioContextMock{
  static instances=[];
  constructor(){this.state='running';this.currentTime=0;this.sampleRate=48000;this.destination={kind:'destination'};this.nodes=[];this.buffers=[];AudioContextMock.instances.push(this);}
  node(kind){const n=new Node(kind);this.nodes.push(n);return n;}
  createGain(){return this.node('gain');}createOscillator(){return this.node('oscillator');}createBufferSource(){return this.node('buffer-source');}createBiquadFilter(){return this.node('biquad');}
  createBuffer(channels,frames,rate){const values=new Float32Array(frames);const buffer={channels,frames,rate,getChannelData:i=>{assert.equal(i,0);return values;}};this.buffers.push(buffer);return buffer;}
  async resume(){this.state='running';}close(){this.state='closed';}
}
let now=0;const foley=createFoley({AudioContextClass:AudioContextMock,now:()=>now});
check('sound defaults enabled but creates no audio context before a user unlock',()=>{assert.equal(foley.stats().enabled,true);assert.equal(foley.stats().unlocked,false);assert.equal(AudioContextMock.instances.length,0);});
await foley.unlock();const context=AudioContextMock.instances[0];
check('ambient air uses one generated buffer and two slow modulation sources',()=>{
  assert.equal(context.buffers.length,1);assert.equal(context.nodes.filter(n=>n.kind==='buffer-source').length,1);assert.equal(context.nodes.filter(n=>n.kind==='oscillator').length,2);
  const buffer=context.buffers[0],samples=buffer.getChannelData(0);assert.equal(buffer.frames,12*context.sampleRate);assert.equal(buffer.channels,1);assert.ok(samples.some(x=>Math.abs(x)>1e-5));assert.ok(samples.every(Number.isFinite));
  assert.equal(foley.stats().ambientSource,'independent procedural filtered air; not an engine event');assert.equal(foley.stats().emitted,0);
});
const master=context.nodes.find(n=>n.kind==='gain'&&n.connections.includes(context.destination));
const airGate=context.nodes.find(n=>n.kind==='gain'&&n.connections.includes(master));
check('the atmosphere switch gates air after modulation and leaves event audio enabled',()=>{
  foley.setAtmosphereEnabled(false);assert.equal(airGate.gain.value,0);assert.equal(foley.stats().ambientAudible,false);assert.equal(foley.stats().enabled,true);
  foley.setAtmosphereEnabled(true);assert.equal(airGate.gain.value,1);assert.equal(foley.stats().ambientAudible,true);
});
check('global mute silences both air and events, and repeated toggles allocate no new buffer',()=>{
  for(let i=0;i<100;i++){foley.setMuted(true);assert.equal(master.gain.value,0);assert.equal(airGate.gain.value,0);foley.setMuted(false);}
  assert.equal(context.buffers.length,1);assert.equal(foley.stats().ambientStarts,1);assert.equal(foley.stats().ambientBufferCount,1);
});
const bp=JSON.parse(await readFile(resolve(root,CASES[0].file),'utf8')),engine=new Engine(bp,{trace:true,provenance:true,journalLimit:4096});
for(const event of CASES[0].ordinary)engine.schedule(event.port,event.value,event.at);engine.run(3);
foley.consume({engine,events:engine.journal,speed:8,running:true});const emitted=foley.stats().emitted;
check('real frozen-engine journal events schedule the foreground ceramic foley',()=>{assert.ok(emitted>0);assert.equal(foley.stats().eventSource,'real engine journal IDs');});
check('re-reading the same journal cannot replay a physical sound',()=>{now+=100;foley.consume({engine,events:engine.journal,speed:8,running:true});assert.equal(foley.stats().emitted,emitted);});
check('faster than 30Hz suppresses new physical-event sounds',()=>{now+=100;engine.step();foley.consume({engine,events:engine.journal,speed:240,running:true});assert.equal(foley.stats().emitted,emitted);});
check('muted live events cannot schedule foreground tones',()=>{foley.setMuted(true);now+=100;engine.step();foley.consume({engine,events:engine.journal,speed:8,running:true});assert.equal(foley.stats().emitted,emitted);foley.setMuted(false);});
check('event voices are bounded even when a test host never delivers onended',()=>{
  for(let i=0;i<100;i++){now+=200;foley.success();}
  assert.ok(foley.stats().activeVoices<=8);assert.equal(foley.stats().maxVoices,8);assert.equal(context.buffers.length,1);
});
foley.dispose();
check('disposal stops all ambient sources and closes the audio context',()=>{
  assert.equal(context.state,'closed');assert.equal(foley.stats().ambientBufferCount,0);assert.equal(foley.stats().activeVoices,0);
  for(const n of context.nodes.filter(n=>n.kind==='oscillator'||n.kind==='buffer-source'))assert.equal(n.stopped,true);
  // Real browsers may deliver ended callbacks after stop/close. Each callback
  // must be harmless even when repeated after disposal cleared the voice set.
  for(const n of context.nodes)if(typeof n.onended==='function'){n.onended();n.onended();}
  assert.equal(foley.stats().activeVoices,0);
});
const report={schema:'rill-quiet-audio-audit/1',generatedAt:new Date().toISOString(),ok:true,checks,stats:foley.stats(),scope:'actual production scheduling with an instrumented Web Audio interface; no claim about perceived timbre or loudness'};
await mkdir(resolve(root,'reports/quiet'),{recursive:true});await writeFile(resolve(root,'reports/quiet/audio-audit.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({ok:true,checks:checks.length,report:'reports/quiet/audio-audit.json'},null,2));
