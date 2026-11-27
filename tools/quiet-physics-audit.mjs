#!/usr/bin/env node
/** Independent scene mechanics tests. No RILL semantics are supplied here. */
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {QuietPhysics,createAtmosphere,drawAtmosphere,ATMOSPHERE_STYLE,atmosphereRenderingStats} from '../src/studio/atmosphere.mjs';
import {PALETTES} from '../src/studio/themes.mjs';
import {CanvasRecorder} from './canvas-recorder.mjs';
import {contrast,composite,parseColour} from './quiet-contrast.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(root,'reports/quiet'),checks=[];
await mkdir(out,{recursive:true});
function check(name,fn){const detail=fn();checks.push({name,ok:true,...(detail||{})});}
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b} within ${t}`);
const momentum=p=>['vx','vy','vz'].map(k=>p.bodies.reduce((s,b)=>s+b.m*b[k],0));
let longRun;
check('fixed substeps give the same physical trajectory under different frame partitions',()=>{
  const a=new QuietPhysics(),b=new QuietPhysics();
  for(let i=0;i<1200;i++)a.step(1/120);for(let i=0;i<600;i++)b.step(1/60);
  assert.deepEqual(a.snapshot(),b.snapshot());
});
check('positions respond to explicit velocity rather than decorative clock offsets',()=>{
  const p=new QuietPhysics({gravity:0,tilt:0,damping:0,bodies:[{x:0,y:1,z:0,vx:.6,vy:.3,vz:-.2,r:.2,m:1}]});
  for(let i=0;i<120;i++)p.step(1/120);
  near(p.bodies[0].x,.6);near(p.bodies[0].y,1.3);near(p.bodies[0].z,-.2);
});
check('floor collision is a real vertical impulse',()=>{
  const p=new QuietPhysics({gravity:0,tilt:0,damping:0,restitution:.8,bodies:[{x:0,y:.21,z:0,vx:0,vy:-1,vz:0,r:.2,m:1}]});
  for(let i=0;i<3;i++)p.step(1/120);
  assert.ok(p.stats().floorContacts>0);near(p.bodies[0].vy,.8);assert.ok(p.bodies[0].y>=.2);
});
check('elastic sphere collision preserves isolated three-dimensional momentum and energy',()=>{
  const p=new QuietPhysics({gravity:0,tilt:0,damping:0,restitution:1,bodies:[
    {x:-.395,y:1,z:0,vx:1,vy:0,vz:0,r:.4,m:1},
    {x:.395,y:1,z:0,vx:-1,vy:0,vz:0,r:.4,m:1}
  ]});
  const before=momentum(p),energy=p.kineticEnergy();p.step(1/120);
  assert.equal(p.stats().collisions,1);momentum(p).forEach((v,i)=>near(v,before[i]));near(p.kineticEnergy(),energy);
  near(p.bodies[0].vx,-1);near(p.bodies[1].vx,1);
});
check('unequal-mass inelastic collision obeys the impulse and restitution equations',()=>{
  const e=.6,p=new QuietPhysics({gravity:0,tilt:0,damping:0,restitution:e,bodies:[
    {x:-.395,y:1,z:0,vx:1.2,vy:0,vz:0,r:.4,m:2},
    {x:.395,y:1,z:0,vx:-.5,vy:0,vz:0,r:.4,m:1}
  ]});
  const before=momentum(p),energy=p.kineticEnergy();p.step(1/120);
  momentum(p).forEach((v,i)=>near(v,before[i]));near(p.bodies[1].vx-p.bodies[0].vx,e*1.7);
  assert.ok(p.kineticEnergy()<energy);
});
check('with external forces removed, damping reduces energy by its exact exponential law',()=>{
  const p=new QuietPhysics({gravity:0,tilt:0,damping:.4,bodies:[{x:0,y:1,z:0,vx:.2,vy:.1,vz:.1,r:.2,m:1}]});
  const initial=p.kineticEnergy();for(let i=0;i<120;i++)p.step(1/120);
  near(p.kineticEnergy(),initial*Math.exp(-.8));assert.ok(p.stats().dampedEnergy>0);
});
check('10,000 consecutive physical substeps keep exactly four finite bodies inside the courtyard',()=>{
  const p=new QuietPhysics();let maxSpeed=0;
  for(let i=0;i<10000;i++){
    const s=p.step(1/120);assert.equal(s.bodies.length,4);
    for(const b of s.bodies){
      for(const key of['x','y','z','vx','vy','vz','rx','rz','r','m'])assert.ok(Number.isFinite(b[key]),`${key} at step ${i}`);
      assert.ok(Math.abs(b.x)+b.r<=s.bounds.x+1e-7);assert.ok(Math.abs(b.z)+b.r<=s.bounds.z+1e-7);
      assert.ok(b.y>=b.r-1e-7&&b.y+b.r<=s.bounds.ceiling+1e-7);maxSpeed=Math.max(maxSpeed,Math.hypot(b.vx,b.vy,b.vz));
    }
  }
  longRun=p.stats();assert.equal(longRun.steps,10000);assert.ok(longRun.collisions>0);assert.ok(longRun.wallCollisions>0);
  return{steps:longRun.steps,bodies:4,maxSpeed,collisions:longRun.collisions,wallCollisions:longRun.wallCollisions};
});
check('a delayed browser frame has bounded catch-up, with discarded time explicitly counted',()=>{
  const p=new QuietPhysics();p.step(10);assert.equal(p.stats().steps,12);near(p.stats().discardedSeconds,9.9);
});
check('the atmosphere switch and reduced-motion mode halt scene updates',()=>{
  const a=createAtmosphere();a.update(1/60);assert.ok(a.stats().steps>0);a.setEnabled(false);const stopped=a.snapshot();
  a.update(.1);assert.deepEqual(a.snapshot(),stopped);a.setEnabled(true);a.setReducedMotion(true);const reduced=a.snapshot();a.update(.1);assert.deepEqual(a.snapshot(),reduced);
});
check('plant light phase follows the separate physical scene clock',()=>{
  const a=createAtmosphere(),before=a.snapshot();a.update(.1);const after=a.snapshot();assert.ok(after.foliagePhase>before.foliagePhase);near(after.foliagePhase,after.time/31);
  assert.ok(ATMOSPHERE_STYLE.foliageAlpha>=.03&&ATMOSPHERE_STYLE.foliageAlpha<=.05);assert.equal(ATMOSPHERE_STYLE.signal,false);
});
check('projection is read-only and disabled scenery emits no drawing commands',()=>{
  const a=createAtmosphere();for(let i=0;i<60;i++)a.update(1/60);const snapshot=a.snapshot(),before=JSON.stringify(snapshot),ctx=new CanvasRecorder(1280,720);
  drawAtmosphere(ctx,snapshot,1280,720,PALETTES.paper);assert.equal(JSON.stringify(snapshot),before);assert.ok(Object.values(ctx.operations).reduce((a,b)=>a+b,0)>0);
  const none=new CanvasRecorder(1280,720);drawAtmosphere(none,{...snapshot,enabled:false},1280,720,PALETTES.paper);assert.equal(Object.keys(none.operations).length,0);
});
check('background porcelain stays far below the contrast of foreground signal droplets',()=>{
  for(const [name,p]of Object.entries(PALETTES)){
    const shade=name==='dark'?'#354b5c':'#c3cdd2',alpha=ATMOSPHERE_STYLE.sphereAlpha*(name==='dark'?.28:1),c=parseColour(shade);c[3]=alpha;
    const ballContrast=contrast(composite(c,p.bg),p.bg),signalContrast=contrast(p.drop,p.bg);
    assert.ok(ballContrast<1.5);assert.ok(signalContrast>7);assert.ok(signalContrast>ballContrast*5);
  }
});
check('cached pigments never blur the live canvas, reuse frames, and retain at most twelve bounded sprites',()=>{
  const previousOffscreen=globalThis.OffscreenCanvas,previousDPR=globalThis.devicePixelRatio,allocated=[];
  class MockOffscreenCanvas{
    constructor(width,height){this.width=width;this.height=height;this.context=new CanvasRecorder(width,height);this.context.filter='none';allocated.push(this);}
    getContext(){return this.context;}
  }
  try{
    globalThis.OffscreenCanvas=MockOffscreenCanvas;globalThis.devicePixelRatio=1;
    const live=new CanvasRecorder(1280,720),draws=[];
    Object.defineProperty(live,'filter',{get:()=> 'none',set:value=>{assert.equal(value,'none','Live canvas must not allocate full-frame blur');}});
    live.drawImage=(canvas,...coordinates)=>{assert.ok(canvas instanceof MockOffscreenCanvas);assert.ok(coordinates.every(Number.isFinite));draws.push(coordinates);};
    const scene=createAtmosphere(),beforeBuilds=atmosphereRenderingStats().builds;
    drawAtmosphere(live,scene.snapshot(),1280,720,PALETTES.paper);const first=structuredClone(draws);
    assert.equal(draws.length,10);assert.equal(allocated.length,3);
    for(let i=0;i<240;i++){
      scene.update(1/120);draws.length=0;live.elements.length=0;
      drawAtmosphere(live,scene.snapshot(),1280,720,PALETTES.paper);
      assert.equal(draws.length,10);assert.equal(allocated.length,3);
    }
    assert.notDeepEqual(draws,first,'Cached pigment must still project current physical coordinates');
    assert.equal(atmosphereRenderingStats().builds,beforeBuilds+1);
    globalThis.devicePixelRatio=8;
    for(let i=0;i<8;i++)drawAtmosphere(live,scene.snapshot(),1280+i*10,720,{...PALETTES.paper,atmosphereShade:'#'+(0x778890+i).toString(16)});
    const stats=atmosphereRenderingStats();assert.equal(stats.cacheLimit,4);assert.equal(stats.spritesPerSet,3);assert.ok(stats.cachedSets<=4);assert.equal(stats.liveCanvasBlur,false);
    for(const canvas of allocated){assert.ok(canvas.width<=640);assert.ok(canvas.height<=560);}
    return{cachedSets:stats.cachedSets,maxRetainedSprites:stats.cacheLimit*stats.spritesPerSet,maxSpriteWidth:640,maxSpriteHeight:560,liveCanvasBlur:false};
  }finally{
    if(previousOffscreen===undefined)delete globalThis.OffscreenCanvas;else globalThis.OffscreenCanvas=previousOffscreen;
    if(previousDPR===undefined)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=previousDPR;
  }
});
const atmosphere=createAtmosphere(),sceneFrames=[];
for(const tick of[0,600]){
  if(tick)for(let i=0;i<tick;i++)atmosphere.update(1/120);
  const recorder=new CanvasRecorder(1280,720),snapshot=atmosphere.snapshot();drawAtmosphere(recorder,snapshot,1280,720,PALETTES.paper);
  const path=`reports/quiet/courtyard-step-${tick}.svg`;await writeFile(resolve(root,path),recorder.toSVG(`Separate courtyard, step ${tick}`));sceneFrames.push({path,step:tick,staticFrame:true,browserScreenshot:false,phase:snapshot.foliagePhase});
}
const report={schema:'rill-quiet-physics-audit/1',generatedAt:new Date().toISOString(),ok:true,checks,longRun,sceneFrames,scope:'independent classical scene, separate from the frozen RILL engine; no browser frame-rate claim'};
await writeFile(resolve(out,'physics-audit.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({ok:true,checks:checks.length,steps:longRun.steps,bodies:longRun.bodyCount,report:'reports/quiet/physics-audit.json'},null,2));
