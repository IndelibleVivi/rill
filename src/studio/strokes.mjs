/** Editor gestures compile only to ordinary adjacent RILL cells. No simulation here. */
const clone = value => JSON.parse(JSON.stringify(value));
const key = point => `${point.x},${point.y}`;
const direction = (a,b) => b.x>a.x?0:b.y>a.y?1:b.x<a.x?2:3;

/** Fill skipped pointer samples with an orthogonal path, following the sampled gesture. */
export function gridSegment(from, to) {
  const result=[];let x=from.x,y=from.y;
  const distance=Math.abs(to.x-x)+Math.abs(to.y-y);
  if(![x,y,to.x,to.y].every(Number.isSafeInteger)||distance>8192)return result;
  while(x!==to.x||y!==to.y){const dx=to.x-x,dy=to.y-y;if(dx&&Math.abs(dx)>=Math.abs(dy))x+=Math.sign(dx);else y+=Math.sign(dy);result.push({x,y});}
  return result;
}

/**
 * A transaction owns a clone; the supplied blueprint remains unchanged.
 * push({x,y}) updates .blueprint for live preview. finish() returns an ordinary
 * {blueprint, changed, path} result. canEdit(x,y,originalCell) protects anchors;
 * canPlace(type,x,y) is the existing lesson material permission.
 */
export function createStroke(source,{type='track',dir=0,canEdit=()=>true,canPlace=()=>true}={}) {
  const blueprint=clone(source),original=new Map(source.cells.map(c=>[key(c),clone(c)])),path=[];
  const originalJSON=JSON.stringify(source);let changed=false;
  const inside=p=>Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y)&&p.x>=0&&p.y>=0&&p.x<source.width&&p.y<source.height;
  const make=(p,cells)=>{
    const cell={x:p.x,y:p.y,type,dir};
    if(type==='sieve')cell.p=2;if(type==='delay'||type==='stamp')cell.p=1;
    if(type==='source'||type==='sink'){const prefix=type==='source'?'in':'out';let n=1;while([...cells.values()].some(c=>c.label===prefix+n))n++;cell.label=prefix+n;}
    return cell;
  };
  function rebuild(){
    const cells=new Map([...original].map(([k,c])=>[k,{...c}]));
    for(let i=0;i<path.length;i++){
      const p=path[i],k=key(p),old=original.get(k);
      if(!canEdit(p.x,p.y,old))continue;
      if(type==='erase'){cells.delete(k);continue;}
      if(!canPlace(type,p.x,p.y))continue;
      // Drawing through a room connects to it; replacing a room is an explicit material edit.
      if(type==='track'&&old&&!['track'].includes(old.type))continue;
      const next=path[i+1],previous=path[i-1];
      const cell=old?.type===type?{...old,dir}:{...make(p,cells)};
      if(type==='track')cell.dir=next?direction(p,next):previous?direction(previous,p):dir;
      cells.set(k,cell);
    }
    blueprint.cells=[...cells.values()];
    const sources=new Set(blueprint.cells.filter(c=>c.type==='source').map(c=>c.label));
    if('seeds' in source)blueprint.seeds=(source.seeds||[]).filter(s=>sources.has(s.port)).map(s=>({...s}));
    changed=JSON.stringify(blueprint)!==originalJSON;
  }
  function push(point){
    if(!inside(point))return false;
    const additions=path.length?gridSegment(path.at(-1),point):[{...point}];
    if(!additions.length)return false;
    for(const p of additions){
      if(type==='track'){const old=path.findIndex(c=>c.x===p.x&&c.y===p.y);if(old>=0){path.splice(old+1);continue;}}
      if(path.length<8192)path.push(p);
    }
    rebuild();return changed;
  }
  return {blueprint,push,finish:()=>({blueprint,changed,path:path.map(p=>({...p}))}),get changed(){return changed;},get path(){return path.map(p=>({...p}));}};
}
