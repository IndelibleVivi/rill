const HEADER_ISLANDS = ['masthead','brand','navigation','utilities','stage-switch','stage-status','observation-controls','comparison-contract'];
const FIT_OBSTACLES = new Set([...HEADER_ISLANDS,'title','case-card','transport','chronograph','materials','editing']);

export function measureStudioLayout(field) {
  const fieldRect = field.getBoundingClientRect();
  const islands = {};
  for (const panel of field.ownerDocument.querySelectorAll('[data-audit-occluder]')) {
    const name = panel.dataset.auditOccluder;
    // The small-screen inspector and the other drawers intentionally open over the field.
    if (!FIT_OBSTACLES.has(name) || name === 'case-card' && fieldRect.width <= 700) continue;
    const rect = panel.getBoundingClientRect();
    if (rect.width && rect.height) {
      islands[name] = {x:rect.left-fieldRect.left,y:rect.top-fieldRect.top,width:rect.width,height:rect.height};
    }
  }
  return {width:fieldRect.width,height:fieldRect.height,islands};
}

export function studioPlate({width,height,islands}) {
  const compact=width<=700, edge=compact?10:width<=999?12:20;
  const top=Math.max(...[...HEADER_ISLANDS,'title'].map(name=>islands[name]).filter(Boolean).map(r=>r.y+r.height),0)+12;
  const bottom=Math.min(...['transport','chronograph','materials','editing'].map(name=>islands[name]).filter(Boolean).map(r=>r.y),height-edge)-12;
  const plate={x:edge,y:top,width:width-edge*2,height:bottom-top};
  return plate.width>=140&&plate.height>=90?plate:null;
}

/** The phase instrument keeps a separate right-hand plate, including at compact widths. */
export function splitStudioPlate(sheet, phaseEnabled, viewportWidth) {
  if (!sheet || !phaseEnabled) return {plate:sheet,phaseRect:null};
  const gap=sheet.width<520?8:14;
  const compact=viewportWidth<=1024;
  const preferred=Math.max(compact?166:236,Math.min(compact?190:258,Math.round(sheet.width*.255)));
  const width=Math.min(preferred,Math.floor((sheet.width-gap)*.49));
  const height=Math.min(sheet.height,compact?width+80:336);
  const plate={...sheet,width:sheet.width-width-gap};
  return {plate,phaseRect:{x:plate.x+plate.width+gap,y:Math.round(sheet.y+(sheet.height-height)/2),width,height}};
}

export function occupiedBounds(blueprint, extraCells = []) {
  const cells = extraCells.length ? blueprint.cells.concat(extraCells) : blueprint.cells;
  if (!cells.length) return {minX:0,minY:0,maxX:blueprint.width-1,maxY:blueprint.height-1};
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for (const {x,y} of cells) {
    minX=Math.min(minX,x); minY=Math.min(minY,y);
    maxX=Math.max(maxX,x); maxY=Math.max(maxY,y);
  }
  return {minX,minY,maxX,maxY};
}

/** Select the largest usable scale, then prefer the roomier of equal-scale rectangles. */
export function fitStudio(blueprint, {width,height,islands}, extraCells = [], {plate,phaseRect,stage=false} = {}) {
  const bounds = occupiedBounds(blueprint,extraCells);
  const frame=plate??{x:0,y:0,width,height};
  const boardW=bounds.maxX-bounds.minX+(stage?4.10:3), boardH=bounds.maxY-bounds.minY+(stage?4.45:3);
  const inset=Math.min(14,frame.width*.035,frame.height*.10),gap=10;
  const leftEdge=frame.x+inset, topEdge=frame.y+inset, right=frame.x+frame.width-inset, bottom=frame.y+frame.height-inset;
  const allObstacles=plate?[]:Object.values(islands);
  if (phaseRect) allObstacles.push(phaseRect);
  const obstacles = allObstacles.map(r=>({
    left:Math.max(leftEdge,r.x-gap), right:Math.min(right,r.x+r.width+gap),
    top:Math.max(topEdge,r.y-gap), bottom:Math.min(bottom,r.y+r.height+gap),
  })).filter(r=>r.left<r.right&&r.top<r.bottom).sort((a,b)=>a.top-b.top);
  const edges = [...new Set([leftEdge,right,...obstacles.flatMap(r=>[r.left,r.right])])].sort((a,b)=>a-b);
  let best;
  function consider(left,top,w,h) {
    if (w <= 0 || h <= 0) return;
    const scale = Math.min(stage?64:46,w/boardW,h/boardH);
    const area = w*h;
    if (!best || scale>best.scale || scale===best.scale&&area>best.area) {
      best = {scale,area,scene:{x:left,y:top,width:w,height:h}};
    }
  }
  // Rectangle edges can only grow until they meet the field edge or an island.
  for (let i=0;i<edges.length-1;i++) for (let j=i+1;j<edges.length;j++) {
    const left=edges[i], rightEdge=edges[j];
    let top=topEdge;
    for (const obstacle of obstacles) {
      if (obstacle.right<=left || obstacle.left>=rightEdge) continue;
      consider(left,top,rightEdge-left,obstacle.top-top);
      top=Math.max(top,obstacle.bottom);
    }
    consider(left,top,rightEdge-left,bottom-top);
  }
  const scene = best?.scene || frame;
  const scale = best?.scale || Math.min(scene.width/boardW,scene.height/boardH);
  return {scene,camera:{
    scale,
    x:scene.x+scene.width/2-(bounds.minX+bounds.maxX+1)*scale/2,
    y:scene.y+scene.height/2-(bounds.minY+bounds.maxY+1)*scale/2,
  }};
}

/** Exact rectangle-union area, useful for conservative visible-field measurement. */
export function coveredArea(rectangles,width,height){
  const clipped=rectangles.map(r=>({x:Math.max(0,r.x),y:Math.max(0,r.y),right:Math.min(width,r.x+r.width),bottom:Math.min(height,r.y+r.height)})).filter(r=>r.right>r.x&&r.bottom>r.y);
  const xs=[...new Set(clipped.flatMap(r=>[r.x,r.right]))].sort((a,b)=>a-b);let area=0;
  for(let i=1;i<xs.length;i++){const intervals=clipped.filter(r=>r.x<xs[i]&&r.right>xs[i-1]).map(r=>[r.y,r.bottom]).sort((a,b)=>a[0]-b[0]);let length=0,start=0,end=0;for(const[a,b]of intervals){if(a>end){length+=end-start;start=a;end=b;}else end=Math.max(end,b);}length+=end-start;area+=(xs[i]-xs[i-1])*length;}
  return area;
}
