/**
 * A separate, deterministic courtyard. These bodies are never RILL droplets.
 * Units: metres, seconds, kilograms; y is height above the local floor.
 * Semi-implicit Euler at 120 Hz; sphere impulses and floor/wall restitution.
 * Tilt changes the components of gravity in the floor's local frame slowly.
 */
const TAU=Math.PI*2;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const copy=value=>JSON.parse(JSON.stringify(value));
export const ATMOSPHERE_STYLE=Object.freeze({foliageAlpha:.035,sphereAlpha:.26,shadowAlpha:.045,layer:'below the independent RILL drawing plane',signal:false});
const DEFAULT_BODIES=[
  {x:-3.55,y:.50,z:-1.15,vx:.22,vy:0,vz:.028,r:.39,m:1},
  {x:-2.52,y:.43,z:-1.02,vx:-.065,vy:0,vz:.015,r:.36,m:.79},
  {x:2.62,y:.70,z:1.34,vx:-.11,vy:0,vz:-.04,r:.44,m:1.43},
  {x:3.70,y:.40,z:1.27,vx:-.22,vy:0,vz:.018,r:.37,m:.85}
];

export class QuietPhysics {
  constructor({bodies=DEFAULT_BODIES,gravity=9.81,damping=.18,restitution=.78,tilt=.009,fixedStep=1/120,bounds={x:5.6,z:2.9,ceiling:4}}={}) {
    this.gravity=gravity;this.damping=damping;this.restitution=clamp(restitution,0,1);this.tilt=tilt;this.fixedStep=fixedStep;
    this.bounds={x:5.6,z:2.9,ceiling:4,...bounds};this.time=0;this.accumulator=0;this.steps=0;this.collisions=0;this.floorContacts=0;this.wallCollisions=0;this.dampedEnergy=0;this.discardedSeconds=0;
    this.bodies=bodies.map((body,i)=>({id:i,x:0,y:.4,z:0,vx:0,vy:0,vz:0,r:.4,m:1,rx:0,rz:0,...copy(body)}));
    for(const b of this.bodies) {
      if(!['x','y','z','vx','vy','vz','r','m'].every(k=>Number.isFinite(b[k]))||b.r<=0||b.m<=0)throw new Error('Invalid atmospheric body');
      b.y=Math.max(b.r,b.y);
    }
  }
  kineticEnergy(){return this.bodies.reduce((sum,b)=>sum+.5*b.m*(b.vx*b.vx+b.vy*b.vy+b.vz*b.vz),0);}
  _step(dt){
    this.time+=dt;this.steps++;
    const tiltX=this.tilt*Math.cos(this.time/21),tiltZ=this.tilt*.63*Math.sin(this.time/27+.8);
    const gx=this.gravity*Math.sin(tiltX),gz=this.gravity*Math.sin(tiltZ),gy=-this.gravity*Math.cos(tiltX)*Math.cos(tiltZ);
    const decay=Math.exp(-Math.max(0,this.damping)*dt),edge=this.bounds;
    for(const b of this.bodies){
      b.vx+=gx*dt;b.vy+=gy*dt;b.vz+=gz*dt;
      const before=.5*b.m*(b.vx*b.vx+b.vy*b.vy+b.vz*b.vz);
      b.vx*=decay;b.vy*=decay;b.vz*=decay;
      this.dampedEnergy+=before*(1-decay*decay);
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;
      if(b.y<b.r){b.y=b.r;if(b.vy<0){this.floorContacts++;b.vy=Math.abs(b.vy)<Math.abs(gy)*dt*1.6?0:-b.vy*this.restitution;}}
      if(b.y>edge.ceiling-b.r){b.y=edge.ceiling-b.r;if(b.vy>0){b.vy=-b.vy*this.restitution;this.wallCollisions++;}}
      for(const[axis,velocity,limit]of[['x','vx',edge.x],['z','vz',edge.z]]){
        if(b[axis]>limit-b.r){b[axis]=limit-b.r;if(b[velocity]>0){if(Math.abs(b[velocity])<.015)b[velocity]=0;else{b[velocity]=-b[velocity]*this.restitution;this.wallCollisions++;}}}
        else if(b[axis]<-limit+b.r){b[axis]=-limit+b.r;if(b[velocity]<0){if(Math.abs(b[velocity])<.015)b[velocity]=0;else{b[velocity]=-b[velocity]*this.restitution;this.wallCollisions++;}}}
      }
      // No-slip rolling orientation on the supporting plane, not a decorative clock.
      b.rx=(b.rx+b.vz*dt/b.r)%TAU;b.rz=(b.rz-b.vx*dt/b.r)%TAU;
    }
    for(let pass=0;pass<3;pass++)for(let i=0;i<this.bodies.length;i++)for(let j=i+1;j<this.bodies.length;j++){
      const a=this.bodies[i],b=this.bodies[j],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,rr=a.r+b.r;
      const distance2=dx*dx+dy*dy+dz*dz;if(distance2>=rr*rr)continue;
      const distance=Math.sqrt(distance2),nx=distance>1e-10?dx/distance:1,ny=distance>1e-10?dy/distance:0,nz=distance>1e-10?dz/distance:0;
      const inverseA=1/a.m,inverseB=1/b.m,total=inverseA+inverseB,overlap=Math.max(0,rr-distance);
      a.x-=nx*overlap*inverseA/total;a.y-=ny*overlap*inverseA/total;a.z-=nz*overlap*inverseA/total;
      b.x+=nx*overlap*inverseB/total;b.y+=ny*overlap*inverseB/total;b.z+=nz*overlap*inverseB/total;
      const normal=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny+(b.vz-a.vz)*nz;
      if(normal<0){
        const restitution=Math.abs(normal)<.015?0:this.restitution,impulse=-(1+restitution)*normal/total;
        a.vx-=impulse*nx*inverseA;a.vy-=impulse*ny*inverseA;a.vz-=impulse*nz*inverseA;
        b.vx+=impulse*nx*inverseB;b.vy+=impulse*ny*inverseB;b.vz+=impulse*nz*inverseB;
        if(Math.abs(normal)>=.015)this.collisions++;
      }
      a.y=Math.max(a.r,a.y);b.y=Math.max(b.r,b.y);
    }
    // Sphere separation may touch a wall. Enforce its unilateral constraint last.
    for(const b of this.bodies){b.x=clamp(b.x,-edge.x+b.r,edge.x-b.r);b.z=clamp(b.z,-edge.z+b.r,edge.z-b.r);b.y=clamp(b.y,b.r,edge.ceiling-b.r);}
  }
  step(seconds){
    if(!Number.isFinite(seconds)||seconds<=0)return this.snapshot();
    const accepted=Math.min(seconds,.1);this.discardedSeconds+=seconds-accepted;this.accumulator+=accepted;
    while(this.accumulator+1e-12>=this.fixedStep){this._step(this.fixedStep);this.accumulator=Math.max(0,this.accumulator-this.fixedStep);}
    return this.snapshot();
  }
  stats(){return {time:this.time,steps:this.steps,collisions:this.collisions,floorContacts:this.floorContacts,wallCollisions:this.wallCollisions,kineticEnergy:this.kineticEnergy(),dampedEnergy:this.dampedEnergy,discardedSeconds:this.discardedSeconds,fixedStep:this.fixedStep,bodyCount:this.bodies.length};}
  snapshot(){return {type:'quiet-courtyard/1',bodies:copy(this.bodies),bounds:{...this.bounds},...this.stats(),gravity:this.gravity,damping:this.damping,restitution:this.restitution,tilt:this.tilt,foliagePhase:this.time/31,style:ATMOSPHERE_STYLE};}
}

export function createAtmosphere({enabled=true,reducedMotion=false,...physicsOptions}={}){
  const physics=new QuietPhysics(physicsOptions);let active=Boolean(enabled),reduced=Boolean(reducedMotion);
  return {
    update(seconds){if(active&&!reduced)physics.step(seconds);return active&&!reduced;},
    setEnabled(value){active=Boolean(value);},
    setReducedMotion(value){reduced=Boolean(value);},
    snapshot(){return {...physics.snapshot(),enabled:active,reducedMotion:reduced};},
    stats(){return {...physics.stats(),enabled:active,reducedMotion:reduced,foliagePhase:physics.time/31,source:'independent 3D classical mechanics; not RILL',style:ATMOSPHERE_STYLE,rendering:atmosphereRenderingStats()};}
  };
}

function ellipse(ctx,x,y,rx,ry,fill=true){const k=.55228475;ctx.beginPath();ctx.moveTo(x+rx,y);ctx.bezierCurveTo(x+rx,y+ry*k,x+rx*k,y+ry,x,y+ry);ctx.bezierCurveTo(x-rx*k,y+ry,x-rx,y+ry*k,x-rx,y);ctx.bezierCurveTo(x-rx,y-ry*k,x-rx*k,y-ry,x,y-ry);ctx.bezierCurveTo(x+rx*k,y-ry,x+rx,y-ry*k,x+rx,y);ctx.closePath();fill?ctx.fill():ctx.stroke();}


// Small cached pigments only. Every body's world position still comes from the
// current physical snapshot; no frame or scene trajectory is cached.
const SPRITE_CACHE_LIMIT=4,SPRITE_DPR_LIMIT=2,spriteCache=new Map();
let spriteBuilds=0;
export function atmosphereRenderingStats(){return{cachedSets:spriteCache.size,cacheLimit:SPRITE_CACHE_LIMIT,spritesPerSet:3,builds:spriteBuilds,dprLimit:SPRITE_DPR_LIMIT,liveCanvasBlur:false};}
function rgba(hex,alpha){const s=hex.slice(1);return `rgba(${parseInt(s.slice(0,2),16)},${parseInt(s.slice(2,4),16)},${parseInt(s.slice(4,6),16)},${alpha})`;}
function makeSprite(width,height,dpr,paint){
  try{
    const canvas=typeof globalThis.OffscreenCanvas==='function'?new globalThis.OffscreenCanvas(width*dpr,height*dpr):globalThis.document?.createElement?.('canvas');
    if(!canvas)return null;canvas.width=width*dpr;canvas.height=height*dpr;
    const ctx=canvas.getContext('2d');if(!ctx)return null;ctx.setTransform(dpr,0,0,dpr,0,0);paint(ctx,width,height);return canvas;
  }catch{return null;}
}
function foliagePath(ctx){
  ctx.beginPath();
  for(let i=0;i<17;i++){
    const x=52+(i%5)*44,y=49+Math.floor(i/5)*53,angle=i*.355,rx=18+(i%4)*5,ry=6+(i%3)*2,c=Math.cos(angle),s=Math.sin(angle);
    const point=(a,b)=>[x+a*c-b*s,y+a*s+b*c];
    ctx.moveTo(...point(-rx,0));ctx.quadraticCurveTo(...point(0,-ry*2),...point(rx,0));ctx.quadraticCurveTo(...point(0,ry*2),...point(-rx,0));ctx.closePath();
  }
  ctx.fill();
}
function spherePigment(ctx,x,y,radius,p,dark){
  if(ctx.createRadialGradient){const light=ctx.createRadialGradient(x-radius*.34,y-radius*.4,radius*.08,x+radius*.12,y+radius*.15,radius*1.1);light.addColorStop(0,p.atmosphereLight);light.addColorStop(.66,dark?'#6f818e':'#eef2f3');light.addColorStop(1,dark?'#354b5c':'#c3cdd2');ctx.fillStyle=light;}else ctx.fillStyle=dark?'#6f818e':'#e7edef';
  ellipse(ctx,x,y,radius,radius);
}
function shadowPigment(ctx,x,y,rx,ry,p){
  if(ctx.createRadialGradient){ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const shade=ctx.createRadialGradient(0,0,.08,0,0,1);shade.addColorStop(0,rgba(p.atmosphereShade,.65));shade.addColorStop(.45,rgba(p.atmosphereShade,.36));shade.addColorStop(1,rgba(p.atmosphereShade,0));ctx.fillStyle=shade;ellipse(ctx,0,0,1,1);ctx.restore();}
  else{ctx.fillStyle=p.atmosphereShade;ellipse(ctx,x,y,rx,ry);}
}
function cachedSprites(ctx,p,dark){
  if(typeof ctx.drawImage!=='function')return null;
  const dpr=Math.max(1,Math.min(SPRITE_DPR_LIMIT,Math.ceil(globalThis.devicePixelRatio||1))),key=`${p.bg}/${p.atmosphereShade}/${dpr}`;
  if(spriteCache.has(key)){const hit=spriteCache.get(key);spriteCache.delete(key);spriteCache.set(key,hit);return hit;}
  const foliage=makeSprite(320,280,dpr,(s)=>{s.fillStyle=p.atmosphereShade;if('filter'in s)s.filter='blur(7px)';foliagePath(s);});
  const sphere=makeSprite(128,128,dpr,(s)=>{if('filter'in s)s.filter='blur(.65px)';spherePigment(s,64,64,48,p,dark);});
  const shadow=makeSprite(128,80,dpr,(s)=>shadowPigment(s,64,40,60,27,p));
  if(!foliage||!sphere||!shadow)return null;
  if(spriteCache.size>=SPRITE_CACHE_LIMIT)spriteCache.delete(spriteCache.keys().next().value);
  const value={foliage,sphere,shadow};spriteCache.set(key,value);spriteBuilds++;return value;
}

/** Read-only projection, drawn before all sharp foreground marks and labels. */
export function drawAtmosphere(ctx,snapshot,width,height,palette,dark=false){
  if(!snapshot?.enabled)return;
  const p=palette,phase=snapshot.foliagePhase||0,sprites=cachedSprites(ctx,p,dark);
  // Cached leaf light drifts with this separate scene's clock, never a RILL tick.
  for(let side=0;side<2;side++){
    const scale=Math.min(width/1280,height/720),w=320*scale,h=280*scale;
    const x=(side?width*.98:width*.03)+Math.sin(phase+side)*8,y=height*.95+Math.cos(phase*.7+side)*5;
    ctx.save();ctx.globalAlpha=ATMOSPHERE_STYLE.foliageAlpha;ctx.translate(x,y);ctx.rotate(Math.sin(phase*.7+side)*.018);ctx.scale(side?-1:1,1);
    if(sprites)ctx.drawImage(sprites.foliage,-w*.2,-h*.5,w,h);
    else{ctx.translate(-w*.2,-h*.5);ctx.scale(scale,scale);ctx.fillStyle=p.atmosphereShade;foliagePath(ctx);}
    ctx.restore();
  }
  const unit=Math.min(width/25,height/17),cx=width*.69,cy=height*.9;
  const project=(x,y,z)=>{const rx=x*.966+z*.259,depth=-x*.259+z*.966,scale=18/(18+depth*.42);return{x:cx+rx*unit*scale,y:cy+depth*unit*.46*scale-y*unit*.77*scale,scale};};
  const bodies=[...snapshot.bodies].sort((a,b)=>a.z-b.z);
  for(const b of bodies){
    const q=project(b.x,b.y,b.z),floor=project(b.x,0,b.z),radius=b.r*unit*q.scale;
    ctx.save();ctx.globalAlpha=ATMOSPHERE_STYLE.shadowAlpha*(dark?1.6:1);
    const shadowX=floor.x+radius*.65,shadowY=floor.y+radius*.15;
    if(sprites)ctx.drawImage(sprites.shadow,shadowX-radius*2.2,shadowY-radius*.9,radius*4.4,radius*1.8);
    else shadowPigment(ctx,shadowX,shadowY,radius*2.05,radius*.72,p);
    ctx.restore();
    ctx.save();ctx.globalAlpha=ATMOSPHERE_STYLE.sphereAlpha*(dark?.28:1);
    if(sprites){const size=radius*128/48;ctx.drawImage(sprites.sphere,q.x-size/2,q.y-size/2,size,size);}
    else spherePigment(ctx,q.x,q.y,radius,p,dark);
    ctx.strokeStyle=p.atmosphereShade;ctx.globalAlpha=dark?.028:.055;ctx.lineWidth=.5;ellipse(ctx,q.x,q.y,radius,radius,false);
    ctx.restore();
  }
}
