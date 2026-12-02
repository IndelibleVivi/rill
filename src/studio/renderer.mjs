/** RILL Studio: a view of executed state. No simulation, DOM, timers or mutations. */
import { DIRS } from '../engine.mjs';
import { getPalette } from './themes.mjs';
import { phaseReading } from './phase.mjs';
import { occupiedBounds } from './layout.mjs';
import { t } from './locale.mjs';
import { selectedArbitration } from './evidence.mjs';

const TAU = Math.PI * 2;
const MONO = '"SFMono-Regular", Consolas, "Liberation Mono", "Noto Sans CJK SC", "PingFang SC", monospace';
const SANS = '"Avenir Next", "Segoe UI", "PingFang SC", sans-serif';
const key = (x, y) => `${x},${y}`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const circular = new Set(['source', 'sink', 'delay', 'stamp']);
const pairedInputs = new Set(['fuse','hold','gate','clash']);

export function binaryIngress(cell,queues) {
  if (!pairedInputs.has(cell?.type)) return [];
  const dir=cell.dir??0;
  return ['main','side'].map((role,i)=>{
    const side=(dir+2+i)&3;
    return {role,side,count:queues?.[side]?.length??0};
  });
}

function line(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
  ctx.stroke();
}
function circle(ctx, x, y, r, fill = false) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, TAU); fill ? ctx.fill() : ctx.stroke();
}
function roundBox(ctx, x, y, w, h, radius, fill = true, stroke = false) {
  const r = 0; // Architectural plates and evidence tags have square corners.
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  if (fill) ctx.fill(); if (stroke) ctx.stroke();
}
function diamond(ctx, x, y, r, fill = false) {
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
  fill ? ctx.fill() : ctx.stroke();
}
function outputDirs(c) {
  if (!c || c.type === 'sink') return [];
  if (c.type === 'cross') return [0, 1, 2, 3];
  const d = c.dir ?? 0;
  return ['echo', 'sieve', 'clash', 'gate'].includes(c.type) ? [d, (d + 1) % 4] : [d];
}

/** Material marks are the same twelve physical primitives, newly engraved. */
export function drawMaterial(ctx, type, x, y, size, dir, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((dir || 0) * Math.PI / 2); ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.35; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const l = p => line(ctx, p), c = (r, fill = false) => circle(ctx, 0, 0, r, fill);
  switch (type) {
    case 'source': c(6); c(1.5, true); l([[6,0],[12,0]]); break;
    case 'sink': c(6); l([[-12,0],[-6,0]]); l([[-2,-3],[-2,3]]); l([[2,-3],[2,3]]); break;
    case 'track': l([[-12,0],[12,0]]); l([[6,-3],[10,0],[6,3]]); break;
    case 'cross': l([[-12,0],[-4,0]]); l([[4,0],[12,0]]); l([[0,-12],[0,12]]); ctx.beginPath();ctx.arc(0,0,4,Math.PI,0);ctx.stroke();break;
    case 'echo': l([[-12,0],[-6,0],[0,-6],[6,0],[0,6],[-6,0]]); l([[6,0],[12,0]]); l([[0,6],[0,12]]); break;
    case 'fuse': l([[-12,0],[-5,0],[0,-5],[0,-12]]); l([[-5,0],[0,5],[6,0],[12,0]]); c(1.8); break;
    case 'sieve': l([[-12,0],[-6,0]]); l([[6,0],[12,0]]); l([[-6,-7],[-6,5],[6,5],[6,-7]]); l([[-3,-4],[3,-4]]); l([[-3,0],[3,0]]); l([[0,5],[0,12]]); break;
    case 'clash': l([[-12,0],[-6,0]]); l([[0,-12],[0,-6]]); l([[6,0],[12,0]]); l([[0,6],[0,12]]); l([[-6,-6],[0,0],[-6,6]]); l([[6,-6],[0,0],[6,6]]); break;
    case 'gate': l([[-12,0],[-5,0]]); l([[0,-12],[0,-6]]); l([[5,0],[12,0]]); l([[0,5],[0,12]]); l([[-5,3],[5,-3]]); c(1, true); break;
    case 'hold': l([[-12,0],[-6,0]]); l([[0,-12],[0,-6]]); l([[6,0],[12,0]]); l([[-6,-4],[-6,6],[6,6],[6,-4]]); l([[-3,2],[3,2]]); break;
    case 'delay': l([[-12,0],[-7,0]]); l([[7,0],[12,0]]); c(7); l([[0,-5],[0,0],[3,2]]); break;
    case 'stamp': l([[-12,0],[-7,0]]); l([[7,0],[12,0]]); c(7); c(3, true); break;
  }
  ctx.restore();
}

function drawGrid(ctx, m, p, bounds) {
  const { camera: c, blueprint: bp, width: w, height: h } = m, s = c.scale;
  if (s < 9) return;
  const minX = Math.max(0, bounds.minX - 3, Math.floor(-c.x / s));
  const maxX = Math.min(bp.width - 1, bounds.maxX + 3, Math.ceil((w - c.x) / s));
  const minY = Math.max(0, bounds.minY - 3, Math.floor(-c.y / s));
  const maxY = Math.min(bp.height - 1, bounds.maxY + 3, Math.ceil((h - c.y) / s));
  ctx.save();
  if (s>=15) {
    const x = c.x + minX * s, y = c.y + minY * s;
    const right = c.x + (maxX + 1) * s, bottom = c.y + (maxY + 1) * s;
    ctx.strokeStyle=p.grid;ctx.globalAlpha=.42;ctx.lineWidth=.7;ctx.beginPath();
    const interval=m.repairMode?5:1;
    for(let gx=Math.ceil(minX/interval)*interval;gx<=maxX+1;gx+=interval){
      const px=c.x+gx*s;ctx.moveTo(px,y);ctx.lineTo(px,bottom);
    }
    for(let gy=Math.ceil(minY/interval)*interval;gy<=maxY+1;gy+=interval){
      const py=c.y+gy*s;ctx.moveTo(x,py);ctx.lineTo(right,py);
    }
    ctx.stroke();
  }
  if (m.repairMode) {
    const x = c.x + bounds.minX * s, y = c.y + bounds.minY * s;
    const width = (bounds.maxX - bounds.minX + 1) * s, height = (bounds.maxY - bounds.minY + 1) * s;
    ctx.strokeStyle = p.outline; ctx.fillStyle = p.grid; ctx.lineWidth = 1;
    ctx.globalAlpha = .09; ctx.fillRect(x,y,width,height);
    ctx.globalAlpha = .31; ctx.strokeRect(x,y,width,height);
  }
  ctx.fillStyle = p.grid; ctx.globalAlpha = m.repairMode ? .80 : .62;
  ctx.beginPath();
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = Math.round(c.x + (x + .5) * s), py = Math.round(c.y + (y + .5) * s);
    if (m.repairMode && x>=bounds.minX && x<=bounds.maxX && y>=bounds.minY && y<=bounds.maxY) {
      const major=x%5===0&&y%5===0;
      const arm=s>=18?(major?3.7:2.25):1.5;
      ctx.moveTo(px-arm,py);ctx.lineTo(px+arm,py);
      ctx.moveTo(px,py-arm);ctx.lineTo(px,py+arm);
    } else ctx.fillRect(px,py,1,1);
  }
  ctx.strokeStyle=p.outline;ctx.lineWidth=1;ctx.stroke();
  // Four small registration marks frame the occupied specimen, not the empty board.
  const left = c.x + (bounds.minX - 1) * s, top = c.y + (bounds.minY - 1) * s;
  const right = c.x + (bounds.maxX + 2) * s, bottom = c.y + (bounds.maxY + 2) * s;
  ctx.strokeStyle = p.outline; ctx.lineWidth = .8; ctx.globalAlpha = .45;
  for (const [x, y, dx, dy] of [[left,top,1,1],[right,top,-1,1],[left,bottom,1,-1],[right,bottom,-1,-1]]) {
    line(ctx, [[x,y + dy * 7],[x,y],[x + dx * 7,y]]);
  }
  ctx.restore();
}

function railPath(ctx, cell, x, y, s, map) {
  if (cell.type === 'cross') {
    ctx.beginPath();ctx.moveTo(x - s / 2,y);ctx.lineTo(x + s / 2,y);ctx.moveTo(x,y - s / 2);ctx.lineTo(x,y + s / 2);return;
  }
  const d = cell.dir || 0, [dx,dy] = DIRS[d];
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x + dx * s / 2,y + dy * s / 2);
  let incoming = 0;
  for (let k = 0; k < 4; k++) {
    const [ix,iy] = DIRS[k];
    if (outputDirs(map.get(key(cell.x + ix,cell.y + iy))).includes((k + 2) % 4)) {
      ctx.moveTo(x,y);ctx.lineTo(x + ix * s / 2,y + iy * s / 2);incoming++;
    }
  }
  if (!incoming) {ctx.moveTo(x,y);ctx.lineTo(x - dx * s / 2,y - dy * s / 2);}
}

function drawRail(ctx, cell, x, y, s, map, p, hovered) {
  ctx.lineCap = 'butt';ctx.lineJoin = 'miter';
  ctx.strokeStyle = p.railEdge;ctx.lineWidth = Math.max(3.2,s * .12);
  railPath(ctx,cell,x,y,s,map);ctx.stroke();
  ctx.strokeStyle = p.rail;ctx.lineWidth = Math.max(1.7,s * .072);
  railPath(ctx,cell,x,y,s,map);ctx.stroke();
  if (cell.type === 'cross' && s >= 13) {
    ctx.fillStyle = p.bg;ctx.fillRect(x - 5,y - 4,10,8);
    ctx.strokeStyle = p.rail;ctx.lineWidth = Math.max(1.6,s * .055);
    line(ctx,[[x,y - 4],[x,y + 4]]);
    ctx.strokeStyle = p.bg;ctx.lineWidth = 5;ctx.beginPath();ctx.arc(x,y,4,Math.PI,0);ctx.stroke();
    ctx.strokeStyle = p.rail;ctx.lineWidth = 1.5;ctx.beginPath();ctx.arc(x,y,4,Math.PI,0);ctx.stroke();
  } else if (hovered && s>=22) {
    const [dx,dy]=DIRS[cell.dir||0],tx=x+dx*s*.32,ty=y+dy*s*.32;
    ctx.lineWidth=1.3;
    line(ctx,[[tx-dx*4-dy*3,ty-dy*4+dx*3],[tx,ty],[tx-dx*4+dy*3,ty-dy*4-dx*3]]);
  }
}

function drawPlate(ctx, cell, x, y, s, p) {
  const size = Math.max(13,s * .78), radius = size * .48;
  ctx.fillStyle = p.plate;ctx.strokeStyle = p.outline;ctx.lineWidth = 1;
  if (circular.has(cell.type)) {
    circle(ctx,x,y,radius,true);circle(ctx,x,y,radius);
  } else {
    roundBox(ctx,x-size/2,y-size/2,size,size,0,true,true);
  }
  drawMaterial(ctx,cell.type,x,y,Math.max(12,s * .73),cell.dir || 0,p.ink);
  if (cell.p != null && s >= 23) {
    const text = String(cell.p), fs = clamp(s * .25,9,12);ctx.font = `${fs}px ${MONO}`;
    const w = ctx.measureText(text).width + 7, bx = x + size * .20, by = y + size * .27;
    ctx.fillStyle = p.badge;ctx.strokeStyle = p.outline;ctx.lineWidth = .7;
    roundBox(ctx,bx - w / 2,by - 7,w,14,4,true,true);
    ctx.fillStyle = p.ink;ctx.textAlign = 'center';ctx.textBaseline = 'middle';ctx.fillText(text,bx,by + .3);
  }
}

function label(ctx, text, x, y, align, p, color = p.ink, size = 12, scene = null) {
  ctx.font = `${size}px ${MONO}`;ctx.textAlign = align;ctx.textBaseline = 'middle';
  const measured=ctx.measureText(text).width,w=scene?Math.min(measured,Math.max(1,scene.width-10)):measured;
  const offset=align==='right'?w:align==='center'?w/2:0;
  if (scene) {
    x=clamp(x,scene.x+5+offset,scene.x+scene.width-5-w+offset);
    y=clamp(y,scene.y+9,scene.y+scene.height-9);
  }
  const left=x-offset;
  ctx.fillStyle = p.bg;ctx.globalAlpha = .96;ctx.fillRect(left - 5,y - 9,w + 10,18);
  ctx.globalAlpha = 1;ctx.fillStyle = color;
  if(w<measured)ctx.fillText(text,x,y,w);else ctx.fillText(text,x,y);
  return {text,x:left-5,y:y-9,width:w+10,height:18};
}

function drawPortLabel(ctx, cell, x, y, s, p, scene) {
  if (!cell.label || cell.label.startsWith('_')) return;
  const d = cell.dir || 0, offset = Math.max(23,s * .76), fs = clamp(s * .35,12,14);
  // Labelling outside the incoming/outgoing rail avoids writing over a signal.
  const vertical = d % 2 !== 0;
  if (vertical) return label(ctx,cell.label,x + offset,y,'left',p,p.muted,fs,scene);
  return label(ctx,cell.label,x,y - offset,'center',p,p.muted,fs,scene);
}

function point(m, x, y) {return {x:m.camera.x + (x + .5) * m.camera.scale,y:m.camera.y + (y + .5) * m.camera.scale};}

function drawFirstDropGuide(ctx,m,p,now){
  if(!m.firstDropGuide)return false;
  const fade=m.guideFadeAt==null?1:clamp(1-(now-m.guideFadeAt)/180,0,1);
  if(!fade)return false;
  const source=m.blueprint.cells.find(c=>c.type==='source'),sink=m.blueprint.cells.find(c=>c.type==='sink');
  if(!source||!sink)return false;
  const [dx,dy]=DIRS[source.dir||0],a=point(m,source.x,source.y),b=point(m,sink.x,sink.y),s=m.camera.scale;
  const mid=point(m,Math.round((source.x+sink.x)/2),source.y).x;
  ctx.save();
  ctx.strokeStyle=p.locked;ctx.globalAlpha=.51*fade;ctx.lineWidth=1.45;ctx.lineCap='round';
  ctx.setLineDash([4,6]);ctx.lineDashOffset=m.reducedMotion?0:-now*.009;
  line(ctx,[[a.x+dx*s*.85,a.y+dy*s*.85],[mid,a.y],[mid,b.y],[b.x-s*.48,b.y]]);
  ctx.restore();
  return true;
}

function drawEvidence(ctx, m, p, now) {
  if (!m.evidence?.events?.length) return false;
  const s = m.camera.scale, events = m.evidence.events;
  const comparison = m.evidence.comparison, operation = m.evidence.operation?.event;
  const color = m.mode==='campaign'?p.signal:comparison&&m.evidence.branch==='b'?p.blue:p.red;
  ctx.save();ctx.lineCap = 'round';ctx.lineJoin = 'round';
  // Only recorded emit events have a spatial edge. Missing ancestry stays missing.
  ctx.strokeStyle=color;ctx.lineWidth=Math.max(2.2,s*.089);ctx.beginPath();
  for (const e of events) {
    if (e.kind !== 'emit' || e.nx == null || e.ny == null) continue;
    const a=point(m,e.x,e.y), b=point(m,e.nx,e.ny);ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const e of events) {
    if (!['input','capture','wait'].includes(e.kind)) continue;
    const q = point(m,e.x,e.y);ctx.strokeStyle = color;ctx.fillStyle = p.bg;ctx.lineWidth = 1.3;
    circle(ctx,q.x,q.y,Math.max(5,s * .31));
    if (s >= 26 && e.kind === 'input') label(ctx,`T${e.tick} · ${e.value}`,q.x,q.y + s * .80,'center',p,color,10,m.cameraFitted?m.sceneRect:null);
  }
  const reveal = operation&&!m.reducedMotion?clamp(1-(now-m.evidence.revealedAt)/680,0,1):0;
  if (operation) {
    const q = point(m,operation.x,operation.y), edge = s*.68;
    ctx.fillStyle = color;ctx.globalAlpha = .08 + .16*reveal;
    ctx.fillRect(q.x-edge/2,q.y-edge/2,edge,edge);
    ctx.strokeStyle = color;ctx.globalAlpha = .88;ctx.lineWidth = 1.4;
    ctx.strokeRect(q.x-edge/2,q.y-edge/2,edge,edge);
    ctx.globalAlpha = 1;
    if (s >= 22) label(ctx,`T${operation.tick}`,q.x,q.y - s*.63,'center',p,color,10,m.cameraFitted?m.sceneRect:null);
  }
  ctx.restore();
  return reveal>0;
}

function drawForensicMarks(ctx,m,p) {
  if (m.drawing) return;
  const paired = m.showComparison && m.referenceEngine;
  const marks = paired ? m.forensicMarks : null;
  const selected = m.selected || m.probes.at(-1);
  const selection = [selectedArbitration(m.engine,selected), paired && selectedArbitration(m.referenceEngine,selected)];
  if (!marks && !selection.some(Boolean)) return;
  const s = m.camera.scale, badges = [];
  ctx.save();ctx.globalAlpha=1;ctx.lineCap='round';ctx.lineJoin='round';
  for (const [i,branch] of ['a','b'].entries()) {
    const sign = i ? 1 : -1, color = i ? p.blue : p.red, tag = branch.toUpperCase();
    const roots = marks?.roots[branch] ?? [], operation = marks?.operations[branch];
    const seen = new Set();
    ctx.strokeStyle=color;ctx.globalAlpha=.68;ctx.lineWidth=clamp(s*.059,1.3,3);
    ctx.beginPath();
    for (const event of marks?.paths[branch] ?? []) {
      if (event.kind !== 'emit' || event.nx == null || event.ny == null) continue;
      const k=`${event.x},${event.y}>${event.nx},${event.ny}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const a=point(m,event.x,event.y),b=point(m,event.nx,event.ny);
      const offset=sign*ctx.lineWidth,dx=event.nx===event.x?offset:0,dy=event.ny===event.y?offset:0;
      ctx.moveTo(a.x+dx,a.y+dy);ctx.lineTo(b.x+dx,b.y+dy);
    }
    ctx.stroke();ctx.globalAlpha=1;ctx.lineWidth=1.7;
    const rootSites = new Map();
    for (const root of roots) {
      const k = key(root.x,root.y), site = rootSites.get(k) ?? [];
      site.push(root);rootSites.set(k,site);
    }
    for (const site of rootSites.values()) {
      const q=point(m,site[0].x,site[0].y);
      circle(ctx,q.x,q.y,s*(i?.49:.37));
      badges.push({q,sign,color,text:`${tag} ${site.map(root=>`${root.origin} · T${root.tick}`).join(' / ')}`});
    }
    if (operation) {
      const q=point(m,operation.x,operation.y),edge=s*(i?.94:.71);
      ctx.strokeRect(q.x-edge/2,q.y-edge/2,edge,edge);
      badges.push({q,sign,color,text:`${tag} ${t('合流','Merge',m.english)} · T${operation.tick} → T${marks.later[branch].tick}`});
    }
    for (const blocked of marks?.blockedCells ?? []) {
      if (blocked.branch !== branch) continue;
      const q=point(m,blocked.x,blocked.y),edge=s*.87;
      ctx.setLineDash([3,3]);ctx.strokeRect(q.x-edge/2,q.y-edge/2,edge,edge);ctx.setLineDash([]);
      for (const side of blocked.missingSides ?? []) {
        const [dx,dy]=DIRS[side],x=q.x+dx*s*.42,y=q.y+dy*s*.42;
        line(ctx,[[x-dy*s*.13,y+dx*s*.13],[x+dy*s*.13,y-dx*s*.13]]);
      }
      badges.push({q,sign,color,text:`${tag} ${t('等不到输入','Blocked',m.english)}`});
    }
    const arbitrations = new Set([...(marks?.arbitrations[branch] ?? []),selection[i]]);
    for (const arbitration of arbitrations) {
      if (!arbitration) continue;
      const q=point(m,arbitration.x,arbitration.y),approaches=new Map();
      for (const [rank,arrival] of arbitration.arrivals.entries()) {
        const k=key(arrival.x,arrival.y),approach=approaches.get(k) ?? {arrival,ranks:[]};
        approach.ranks.push(rank+1);approaches.set(k,approach);
      }
      for (const {arrival,ranks} of approaches.values()) {
        const from=point(m,arrival.x,arrival.y),dx=q.x-from.x,dy=q.y-from.y;
        const lane=sign*3, x=q.x-dx*.42-dy/s*lane, y=q.y-dy*.42+dx/s*lane;
        line(ctx,[[q.x-dx*.76-dy/s*lane,q.y-dy*.76+dx/s*lane],[x,y]]);
        line(ctx,[[x-dx*.13-dy*.12,y-dy*.13+dx*.12],[x,y],[x-dx*.13+dy*.12,y-dy*.13-dx*.12]]);
        if (s>=17) badges.push({q:from,sign,color,text:ranks.join('/')});
      }
      badges.push({q,sign,color,text:`${tag} ${t('仲裁','Arbitration',m.english)} · T${arbitration.tick}`});
    }
  }
  const scene=m.sceneRect ?? {x:0,y:0,width:m.width,height:m.height}, placed=[];
  ctx.font=`10px ${MONO}`;
  for (const {q,sign,color,text} of badges) {
    if (q.x<scene.x || q.x>scene.x+scene.width || q.y<scene.y || q.y>scene.y+scene.height) continue;
    const w=Math.min(ctx.measureText(text).width+10,scene.width),x=clamp(q.x,scene.x+w/2,scene.x+scene.width-w/2);
    for (let distance=Math.max(16,s*.65);distance<Math.max(100,s*2);distance+=19) {
      const y=clamp(q.y+sign*distance,scene.y+9,scene.y+scene.height-9);
      if (placed.some(box=>Math.abs(box.y-y)<18&&Math.abs(box.x-x)<(box.w+w)/2)) continue;
      placed.push({x,y,w});
      ctx.strokeStyle=color;ctx.lineWidth=.9;line(ctx,[[q.x,q.y+sign*s*.47],[x,y-sign*8]]);
      label(ctx,text,x,y,'center',p,color,10,scene);
      break;
    }
  }
  ctx.restore();
}

function drawTrialTrail(ctx,m,p,progress){
  const s=m.camera.scale,history=m.engine.history||[],lastTick=m.engine.tick-1;
  if(m.mode!=='campaign'||m.evidence||m.drawing||s<12||lastTick<0)return;
  ctx.save();
  ctx.strokeStyle=p.signal;ctx.lineCap='round';ctx.lineWidth=Math.max(2,s*.084);
  for(let i=history.length-1;i>=Math.max(0,history.length-96);i--){
    const e=history[i],age=lastTick-e.tick;
    if(age>5)break;
    if(e.kind!=='emit'||age<0)continue;
    const a=point(m,e.x,e.y),b=point(m,e.nx,e.ny),t=age===0?progress:1;
    ctx.globalAlpha=.72*(1-age/6);
    line(ctx,[[a.x,a.y],[a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t]]);
  }
  ctx.restore();
}

function drawTrialFault(ctx,m,p){
  const fault=m.trial;
  if(fault?.kind!=='fault'||!fault.cell||m.drawing)return;
  const s=m.camera.scale,a=point(m,fault.cell.x,fault.cell.y);
  const target=fault.gap?point(m,fault.gap.x,fault.gap.y):a;
  ctx.save();
  ctx.strokeStyle=p.red;ctx.lineWidth=1.25;
  if(fault.gap){
    const dx=target.x-a.x,dy=target.y-a.y;
    circle(ctx,a.x,a.y,Math.max(4,s*.22));
    ctx.setLineDash([3,3]);
    line(ctx,[[a.x+dx*.25,a.y+dy*.25],[a.x+dx*.8,a.y+dy*.8]]);
    ctx.setLineDash([]);
  }
  const r=Math.max(5,s*.26),arm=Math.max(3,r*.54);
  for(const [dx,dy] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
    const x=target.x+dx*r,y=target.y+dy*r;
    line(ctx,[[x-dx*arm,y],[x,y],[x,y-dy*arm]]);
  }
  const stopped=fault.gap?t('断口','Gap',m.english===true):t('停止','Stopped',m.english===true);
  label(ctx,stopped,target.x,target.y-Math.max(19,s*.62),'center',p,p.red,11,m.cameraFitted?m.sceneRect:null);
  ctx.restore();
}

function waitingState(engine) {
  const pending = new Map();
  // Delay releases are scheduled physical droplets, not an inferred timer.
  for (const [at,events] of engine._events || []) for (const e of events) {
    if (e.kind !== 'release') continue;
    const list = pending.get(e.id) || [];list.push({value:e.value,at});pending.set(e.id,list);
  }
  const result = [];
  for (const n of engine._nodes || []) {
    const qs = n.queues || [], queued = qs.reduce((total,q) => total + q.length,0), delayed = pending.get(n.id) || [];
    if (!queued && !delayed.length) continue;
    const front = qs.find(q => q.length)?.peek?.();
    result.push({tile:n.tile,count:queued + delayed.length,value:front?.value ?? delayed[0]?.value ?? 0,delayed});
  }
  return result;
}

function drawWaiting(ctx, m, p, now) {
  const waiting = waitingState(m.engine), s = m.camera.scale;
  const count = waiting.reduce((n,w) => n + w.count,0);
  if (s < 8) return count;
  for (const w of waiting) {
    const q = point(m,w.tile.x,w.tile.y), pulse = m.reducedMotion ? .5 : (Math.sin(now / 580 + w.tile.x * .4) + 1) / 2;
    ctx.save();ctx.strokeStyle = p.brass;ctx.fillStyle = p.brass;
    ctx.globalAlpha = .08 + pulse * .06;circle(ctx,q.x,q.y,s * (.58 + pulse * .055),true);
    ctx.globalAlpha = .35 + pulse * .25;ctx.lineWidth = 1.3;circle(ctx,q.x,q.y,s * (.55 + pulse * .035));
    // Four side dots expose where actual queues wait. Count remains an exact badge.
    const n = m.engine._byKey?.get(key(w.tile.x,w.tile.y));
    if (n && s >= 22) for (let side = 0; side < 4; side++) if (n.queues[side].length) {
      const [dx,dy] = DIRS[side];ctx.globalAlpha = .95;circle(ctx,q.x + dx * s * .48,q.y + dy * s * .48,2.8,true);
    }
    ctx.restore();
    if (s >= 28) label(ctx,`${w.value}${w.count > 1 ? ` ×${w.count}` : ''}`,q.x,q.y + s * .77,'center',p,p.brassText,11);
  }
  return count;
}

function drawRipples(ctx, m, p, now) {
  if (m.reducedMotion || !Number.isFinite(m.lastStepAt)) return false;
  const age = (now - m.lastStepAt) / 420;
  if (age < 0 || age >= 1) return false;
  const events = (m.engine.journal || []).slice(-80).filter(e => e.tick === m.engine.tick - 1 && (e.kind === 'capture' || e.kind === 'emit' && ['fuse','clash','hold','gate','delay'].includes(e.type)));
  const visited = new Set();
  for (const e of events) {
    const k = key(e.x,e.y);if (visited.has(k)) continue;visited.add(k);
    const q = point(m,e.x,e.y), r = m.camera.scale * (.40 + age * .57);
    ctx.save();ctx.strokeStyle = e.type === 'clash' ? p.red : p.signal;ctx.globalAlpha = (1 - age) * .50;ctx.lineWidth = 1;
    if (['fuse','clash'].includes(e.type)) diamond(ctx,q.x,q.y,r);else circle(ctx,q.x,q.y,r);
    ctx.restore();
  }
  return visited.size > 0;
}

function drawDroplet(ctx, f, m, p, progress, ghost = false, sameRail = false) {
  const s = m.camera.scale, start = point(m,f.x,f.y), end = point(m,f.nx,f.ny);
  const x = start.x + (end.x - start.x) * progress, y = start.y + (end.y - start.y) * progress;
  const r = clamp(s * .145,2,6.5), color = ghost ? p.blue : p.drop;
  ctx.save();ctx.lineCap = 'round';
  if (!ghost && progress > .05) {
    const tail = Math.max(0,progress - .30);ctx.strokeStyle = color;ctx.lineWidth = r * 1.5;ctx.globalAlpha = .18;
    line(ctx,[[start.x + (end.x - start.x) * tail,start.y + (end.y - start.y) * tail],[x,y]]);
  }
  ctx.globalAlpha = 1;ctx.fillStyle = ghost ? p.bg : color;ctx.strokeStyle = ghost ? p.blue : f.value === 0 ? p.zero : p.brass;ctx.lineWidth = ghost ? 1.7 : 1;
  if (ghost) {ctx.globalAlpha = .85;circle(ctx,x,y,r + (sameRail ? 4 : 2));}
  else if (f.value === 0) {ctx.fillStyle = p.bg;circle(ctx,x,y,r,true);circle(ctx,x,y,r);circle(ctx,x,y,1.1,true);}
  else {circle(ctx,x,y,r,true);}
  if (s >= 29) {
    const v = String(f.value), fs = 11;ctx.font = `600 ${fs}px ${MONO}`;ctx.globalAlpha = 1;
    const w = ctx.measureText(v).width + 10, h = 18, by = y + (ghost ? 14 : -16);
    ctx.fillStyle = ghost ? p.coolPlate : p.badge;ctx.strokeStyle = ghost ? p.blue : p.brass;ctx.lineWidth = .7;
    roundBox(ctx,x - w / 2,by - h / 2,w,h,6,true,true);
    ctx.fillStyle = ghost ? p.blue : p.ink;ctx.textAlign = 'center';ctx.textBaseline = 'middle';ctx.fillText(v,x,by + .2);
  }
  ctx.restore();
}

function drawGhostStructure(ctx, m, p, map) {
  if (!m.showComparison || !m.referenceBlueprint) return;
  // The unopened specimen does not reveal its repair through a decorative ghost.
  // Show the contrasting engraving once a difference is observed or inspected.
  if (!m.lastComparison?.first && m.evidence?.branch !== 'b' && !m.repairMode) return;
  const s = m.camera.scale;
  for (const c of m.referenceBlueprint.cells) {
    const a = map.get(key(c.x,c.y));
    if (a && a.type === c.type && (a.dir || 0) === (c.dir || 0) && a.p === c.p) continue;
    const q = point(m,c.x,c.y);ctx.save();ctx.globalAlpha = .5;ctx.strokeStyle = p.blue;ctx.lineWidth = 1.1;
    ctx.setLineDash([3,3]);roundBox(ctx,q.x - s * .60,q.y - s * .60,s * 1.2,s * 1.2,5,false,true);ctx.setLineDash([]);
    // A small displaced engraving denotes the counterfactual, never a second grid cell.
    if (s >= 29) {ctx.globalAlpha = .8;ctx.fillStyle = p.coolPlate;circle(ctx,q.x + s * .53,q.y - s * .50,9,true);drawMaterial(ctx,c.type,q.x + s * .53,q.y - s * .50,15,c.dir || 0,p.blue);}
    ctx.restore();
  }
}

function drawRepairSites(ctx, m, p) {
  if (m.mode !== 'investigation') return;
  const s = m.camera.scale;ctx.save();
  for (const site of m.entry?.editable || []) {
    const q=point(m,site.x,site.y),hot=m.hovered?.x===site.x&&m.hovered?.y===site.y;ctx.strokeStyle=p.ink;ctx.fillStyle=p.ink;ctx.lineWidth=hot?1.3:.85;
    ctx.globalAlpha=hot?.07:.025;roundBox(ctx,q.x-s*.66,q.y-s*.66,s*1.32,s*1.32,0);
    ctx.globalAlpha=hot?1:.7;ctx.setLineDash([3,4]);roundBox(ctx,q.x-s*.61,q.y-s*.61,s*1.22,s*1.22,0,false,true);ctx.setLineDash([]);
    for(const dx of[-1,1])line(ctx,[[q.x+dx*s*.72,q.y-s*.10],[q.x+dx*s*.72,q.y+s*.10]]);
  }
  ctx.restore();
}

function outputBadge(ctx, m, p, q, event, branch, index, offset, divergence) {
  const prefix = m.referenceEngine && m.showComparison ? branch.toUpperCase() + ' ' : '';
  const traced=m.mode==='campaign'&&m.evidence?.branch===branch&&m.evidence.index===index;
  const text = `${prefix}${event.value}`, color = branch === 'b' ? p.blue : divergence ? p.red : traced ? p.signal : p.ink;
  ctx.save();ctx.font = `600 12px ${MONO}`;const width = Math.max(38,ctx.measureText(text).width + 16);
  const distance=Math.max(33,m.camera.scale*.95),scene=m.cameraFitted?m.sceneRect:null;
  let x=q.x+distance,y=q.y+offset;
  if(scene){
    const right=scene.x+scene.width-width/2;
    if(x>right)x=q.x-distance;
    x=clamp(x,scene.x+width/2,right);
    y=clamp(y,scene.y+12,scene.y+scene.height-12);
  }
  ctx.fillStyle = branch === 'b' ? p.coolPlate : p.badge;ctx.strokeStyle = branch === 'b' ? p.blue : divergence ? p.red : traced ? p.signal : p.brass;ctx.lineWidth = divergence||traced ? 1.4 : .9;
  roundBox(ctx,x - width / 2,y - 12,width,24,9,true,true);ctx.fillStyle = color;ctx.textAlign = 'center';ctx.textBaseline = 'middle';ctx.fillText(text,x,y + .3);ctx.restore();
  return {x,y,radius:Math.max(16,width / 2),width,height:24,branch,index,event};
}

function drawOutputs(ctx, m, p) {
  const outputHits = [], a = m.engine.outputs || [], b = m.referenceEngine?.outputs || [], s = m.camera.scale;
  if (s < 13) return outputHits;
  const lasts = arr => {const map = new Map();arr.forEach((event,index) => map.set(event.port,{event,index}));return map;};
  const ma = lasts(a), mb = lasts(b);
  for (const cell of m.blueprint.cells) {
    if (cell.type !== 'sink' || cell.label?.startsWith('_')) continue;
    const q = point(m,cell.x,cell.y), aa = ma.get(cell.label), bb = m.showComparison ? mb.get(cell.label) : null;
    const divergence = m.showComparison && m.referenceEngine && m.lastComparison?.first?.port === cell.label && (aa || bb);
    if (aa) outputHits.push(outputBadge(ctx,m,p,q,aa.event,'a',aa.index,bb ? -14 : 0,divergence));
    if (bb) outputHits.push(outputBadge(ctx,m,p,q,bb.event,'b',bb.index,aa ? 14 : 0,divergence));
    if (divergence) {
      ctx.save();ctx.strokeStyle = p.red;ctx.lineWidth = 1.5;circle(ctx,q.x,q.y,s * .57);
      if (s >= 26) label(ctx,`≠ T${m.lastComparison.first.tick}`,q.x,q.y + s * .86,'center',p,p.red,11,m.cameraFitted?m.sceneRect:null);
      ctx.restore();
    }
  }
  return outputHits;
}

function drawSelection(ctx, m, p) {
  const s = m.camera.scale;
  if (m.selected) {
    const q = point(m,m.selected.x,m.selected.y), r = s * .58;ctx.save();ctx.strokeStyle = p.ink;ctx.lineWidth = 1.4;
    for (const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
      const x = q.x + dx * r,y = q.y + dy * r;line(ctx,[[x,y - dy * 5],[x,y],[x - dx * 5,y]]);
    }
    ctx.restore();
  }
  for (const probe of m.probes || []) {
    const q = point(m,probe.x,probe.y),focused=probe===m.probes.at(-1);
    ctx.save();ctx.strokeStyle=p.blue;ctx.lineWidth=focused?1.6:1;ctx.globalAlpha=focused?1:.65;circle(ctx,q.x,q.y,Math.max(7,s*.66));
    line(ctx,[[q.x - 3,q.y - s * .66],[q.x + 3,q.y - s * .66]]);
    ctx.restore();
  }
  if(m.hovered){
    const q=point(m,m.hovered.x,m.hovered.y),inside=m.hovered.x>=0&&m.hovered.y>=0&&m.hovered.x<m.blueprint.width&&m.hovered.y<m.blueprint.height;
    const exists=m.blueprint.cells.some(c=>c.x===m.hovered.x&&c.y===m.hovered.y);
    if(inside&&m.currentTool==='probe'){
      const arm=clamp(s*.32,5,14);
      ctx.save();ctx.strokeStyle=p.blue;ctx.lineWidth=1.2;circle(ctx,q.x,q.y,3);
      for(const [dx,dy] of DIRS)line(ctx,[[q.x+dx*5,q.y+dy*5],[q.x+dx*arm,q.y+dy*arm]]);
      ctx.restore();
    }else if(inside&&exists){ctx.save();ctx.strokeStyle=p.ink;ctx.globalAlpha=.62;ctx.lineWidth=.9;roundBox(ctx,q.x-s*.51,q.y-s*.51,s*1.02,s*1.02,0,false,true);ctx.restore();}
    if(inside&&m.currentTool&&!['select','probe'].includes(m.currentTool)&&m.repairMode){
      const invalid=m.placementAllowed===false,color=invalid||m.currentTool==='erase'?p.red:p.ink;
      ctx.save();ctx.fillStyle=color;ctx.strokeStyle=color;ctx.globalAlpha=invalid?.035:.07;ctx.fillRect(q.x-s/2,q.y-s/2,s,s);
      ctx.globalAlpha=invalid?.35:.58;ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.strokeRect(q.x-s/2,q.y-s/2,s,s);ctx.setLineDash([]);
      if(m.currentTool==='erase'||invalid){line(ctx,[[q.x-s*.2,q.y-s*.2],[q.x+s*.2,q.y+s*.2]]);line(ctx,[[q.x-s*.2,q.y+s*.2],[q.x+s*.2,q.y-s*.2]]);}
      else drawMaterial(ctx,m.currentTool,q.x,q.y,s*.80,m.brushDir||0,color);
      ctx.restore();
    }
  }
}

function drawIngressHints(ctx,m,p,map) {
  if (m.drawing) return;
  const tile=[m.hovered,m.selected].map(site=>site&&map.get(key(site.x,site.y)))
    .find(cell=>pairedInputs.has(cell?.type));
  if (!tile) return;
  const queues=m.engine.inspect(tile.x,tile.y)?.queues,s=m.camera.scale,q=point(m,tile.x,tile.y);
  ctx.save();ctx.strokeStyle=p.ink;ctx.lineWidth=1.25;ctx.lineCap='round';
  for (const {role,side,count} of binaryIngress(tile,queues)) {
    const [dx,dy]=DIRS[side],edge=Math.max(7,s*.51),tip=Math.max(4,s*.35),wing=Math.max(1.8,s*.072);
    const head=[q.x+dx*tip,q.y+dy*tip],end=[q.x+dx*edge,q.y+dy*edge];
    ctx.globalAlpha=role==='main'?.92:.65;
    line(ctx,[[end[0]-dy*wing,end[1]+dx*wing],head,[end[0]+dy*wing,end[1]-dx*wing]]);
    if (role==='main') {
      ctx.fillStyle=p.ink;ctx.lineTo(end[0]-dy*wing,end[1]+dx*wing);ctx.fill();
    }
    ctx.font=`${clamp(s*.28,8,11)}px ${MONO}`;
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=p.ink;
    const digit=Math.max(13,s*.67),tangent=Math.max(3,s*.12);
    ctx.fillText(String(count),q.x+dx*digit-dy*tangent,q.y+dy*digit+dx*tangent);
  }
  ctx.restore();
}

function drawSourceReadiness(ctx,m,p,now,labels){
  if(m.mode!=='campaign'||m.engine.tick!==0)return 0;
  let count=0;const s=m.camera.scale;
  for(const cell of m.blueprint.cells){
    if(cell.type!=='source')continue;
    const state=m.engine.inspect(cell.x,cell.y),pending=state?.pending?.filter(e=>e.kind==='input')||[],queued=state?.sourceQueue||[];
    if(!pending.length&&!queued.length)continue;
    const value=pending[0]?.value??queued[0],q=point(m,cell.x,cell.y),pulse=m.reducedMotion?.5:(Math.sin(now/780)+1)/2;count+=pending.length+queued.length;
    ctx.save();ctx.strokeStyle=p.signal;ctx.globalAlpha=.19+pulse*.17;ctx.lineWidth=1;circle(ctx,q.x,q.y,s*(.61+pulse*.09));
    if(value>0){ctx.fillStyle=p.signal;ctx.globalAlpha=1;circle(ctx,q.x,q.y,Math.max(2.2,s*.093),true);}
    ctx.restore();
    const[dx,dy]=DIRS[cell.dir||0];ctx.save();ctx.strokeStyle=p.ink;ctx.lineWidth=1.35;const tip={x:q.x+dx*s*.82,y:q.y+dy*s*.82};
    line(ctx,[[tip.x-dx*4-dy*3,tip.y-dy*4+dx*3],[tip.x,tip.y],[tip.x-dx*4+dy*3,tip.y-dy*4-dx*3]]);ctx.restore();
    labels.push(label(ctx,`${value} · ${t('待发','Ready',m.english===true)}`,q.x,q.y+s*.9,'center',p,p.ink,12,m.cameraFitted?m.sceneRect:null));
  }
  return count;
}

function drawPhaseInstrument(ctx,m,p) {
  const rect=m.phaseRect;
  if (!m.instrument?.enabled || !rect || rect.width<12 || rect.height<12) return;
  const channels=m.phase??phaseReading(m.engine,m.referenceEngine,m.instrument.bindings,m.showComparison);
  const {x,y,width,height}=rect;
  ctx.save();ctx.globalAlpha=1;ctx.setLineDash([]);
  ctx.fillStyle=p.plate;ctx.fillRect(x,y,width,height);
  ctx.strokeStyle=p.outline;ctx.lineWidth=.8;ctx.strokeRect(x+.5,y+.5,width-1,height-1);
  const pad=Math.min(10,width*.06), heading=height>=49?18:0;
  const text=(value,tx,ty,max,color,size=10)=>{
    ctx.font=`${size}px ${MONO}`;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle=color;
    if(max>0)ctx.fillText(value,tx,ty,max);
  };
  const period=channels[0]?.period;
  if (heading) {
    const title=t('相位','Phase',m.english),clock=period?` · ${period}T`:'';
    text(title+clock,x+pad,y+11,width-2*pad,p.ink,11);
    ctx.strokeStyle=p.grid;line(ctx,[[x+pad,y+heading],[x+width-pad,y+heading]]);
  }
  if (!channels.length) {
    text(t('绑定出口或探针','Bind a sink or probe',m.english),x+pad,y+heading+(height-heading)/2,width-2*pad,p.muted);
    ctx.restore();
    return;
  }
  const body=height-heading, dialWidth=width*.44;
  const maxRadius=Math.min(dialWidth*.43,(body-12)*.48);
  const hasDial=maxRadius>=7;
  const cx=x+dialWidth/2,cy=y+heading+body/2,tx=x+(hasDial?dialWidth:pad),maxText=x+width-pad-tx;
  const spacing=Math.min(maxRadius/(channels.length+.44),15);
  const rowHeight=body/channels.length;
  for (const [i,{binding,a,b,phaseOrigin,phaseDelta}] of channels.entries()) {
    const radius=maxRadius-i*spacing, rowY=y+heading+(i+.5)*rowHeight;
    if (hasDial) {
      ctx.strokeStyle=p.grid;ctx.lineWidth=.8;circle(ctx,cx,cy,radius);
      ctx.strokeStyle=p.outline;line(ctx,[[cx,cy-radius-2],[cx,cy-radius+2]]);
      for (const [side,branch] of [['a',a],['b',b]]) {
        if (!branch) continue;
        const pigment=side==='a'?p.red:p.blue;
        const recent=branch.events.slice(-36);
        const split=b?Math.min(2.5,spacing*.19):0;
        const track=radius+(side==='a'?-split:split);
        ctx.fillStyle=pigment;ctx.strokeStyle=pigment;ctx.lineWidth=1.3;
        const angles=new Set();
        for (let j=recent.length-1;j>=0;j--) {
          const event=recent[j], newest=j===recent.length-1;
          const position=period?((event.tick-phaseOrigin)%period+period)%period:0;
          if (angles.has(position)) continue;
          angles.add(position);
          const angle=(period?position/period*TAU:0)-Math.PI/2;
          const px=cx+Math.cos(angle)*track,py=cy+Math.sin(angle)*track;
          const r=newest?clamp(spacing*.32,1.8,4):clamp(spacing*.19,1.1,2.4);
          ctx.globalAlpha=newest?1:.46;
          if (side==='a') circle(ctx,px,py,r,true);
          else diamond(ctx,px,py,r+.25);
        }
        ctx.globalAlpha=1;
      }
    }
    const name=binding.port??`P ${binding.x},${binding.y}`;
    const format=(side,branch)=>{
      const range=branch.intervalRange, varying=range&&range[0]!==range[1];
      const interval=branch.interval==null?'—':`${branch.interval}T`;
      const latest=branch.latest?`@T${branch.latest.tick}`:'';
      const detail=varying?` [${range[0]}–${range[1]}]`:latest?' '+latest:'';
      return `${side} ${interval}${detail}${branch.truncated?' *':''}`;
    };
    const aText=format('A',a),bText=b?format('B',b):'';
    if (rowHeight>=28) {
      text(name,tx,rowY-9,maxText,p.ink,11);
      ctx.font=`10px ${MONO}`;
      const aWidth=ctx.measureText(aText).width;
      if (!b || aWidth+ctx.measureText(bText).width+9<=maxText) {
        text(aText,tx,rowY+5,maxText,p.red);
        if(b)text(bText,tx+aWidth+9,rowY+5,maxText-aWidth-9,p.blue);
      } else {
        text(aText,tx,rowY+3,maxText,p.red,9);
        text(bText,tx,rowY+13,maxText,p.blue,9);
      }
      if (b && phaseDelta!=null && rowHeight>=48) {
        text(`Δ ${phaseDelta>0?'+':''}${phaseDelta}T`,tx,rowY+20,maxText,p.muted,9);
      }
    } else {
      const value = branch => branch.interval==null ? branch.latest?`@${branch.latest.tick}`:'—'
        : `${branch.interval}${branch.intervalRange[0]!==branch.intervalRange[1]?'~':''}`;
      text(`${name} · A ${value(a)}${b?` / B ${value(b)}`:''}`,tx,rowY,maxText,p.ink,clamp(rowHeight-1,1,9));
    }
  }
  ctx.restore();
}

/** CSS-pixel drawing. Caller sets the backing-store DPR transform once on resize. */
export function renderField(ctx, model, now = 0) {
  const m = {probes:[],showComparison:true,reducedMotion:false,...model};
  const p = getPalette(m.theme);
  ctx.save();ctx.globalAlpha = 1;ctx.setLineDash([]);ctx.clearRect(0,0,m.width,m.height);
  if(m.plate){const r=m.plate;ctx.beginPath();ctx.rect(r.x,r.y,r.width,r.height);ctx.clip();}
  if(!m.transparentPaper){ctx.fillStyle=p.bg;ctx.fillRect(0,0,m.width,m.height);}
  const info = {outputHits:[],portLabels:[],firstDropGuide:false,animationActive:false,waitingCount:0,pendingSourceCount:0};
  if (!m.blueprint || !m.engine) {ctx.restore();return info;}
  const cells = m.blueprint.cells, map = new Map(cells.map(c => [key(c.x,c.y),c])), s = m.camera.scale;
  drawGrid(ctx,m,p,occupiedBounds(m.blueprint));
  info.firstDropGuide=drawFirstDropGuide(ctx,m,p,now);
  let maxHeat = 1;if (m.heat) for (const value of m.engine.heat.values()) maxHeat = Math.max(maxHeat,value);
  for (const c of cells) {
    const q = point(m,c.x,c.y);if (q.x < -s || q.y < -s || q.x > m.width + s || q.y > m.height + s) continue;
    if (m.heat) {const n = m.engine.heat.get(key(c.x,c.y)) || 0;if (n) {ctx.save();ctx.fillStyle = p.red;ctx.globalAlpha = .08 + .50 * Math.sqrt(n / maxHeat);roundBox(ctx,q.x - s * .48,q.y - s * .48,s * .96,s * .96,Math.min(5,s * .15));ctx.restore();}}
    const locked=m.mode==='investigation'&&!(m.entry?.editable||[]).some(site=>site.x===c.x&&site.y===c.y);
    const pigment=locked?{...p,rail:p.locked,ink:p.locked,plate:p.bg,plateLight:p.bg,outline:p.grid}:p;
    if(['track','cross'].includes(c.type))drawRail(ctx,c,q.x,q.y,s,map,pigment,m.hovered?.x===c.x&&m.hovered?.y===c.y);else drawPlate(ctx,c,q.x,q.y,s,pigment);
    if (m.labels && c.label && !c.label.startsWith('_')) info.portLabels.push(drawPortLabel(ctx,c,q.x,q.y,s,p,m.cameraFitted?m.sceneRect:null));
  }
  const progress = m.running && !m.reducedMotion ? clamp((now - m.lastStepAt) / (1000 / Math.max(1,m.speed || 24)),0,1) : 1;
  drawGhostStructure(ctx,m,p,map);drawRepairSites(ctx,m,p);
  drawTrialTrail(ctx,m,p,progress);
  const evidencePulse=!m.drawing&&drawEvidence(ctx,m,p,now);
  info.waitingCount = drawWaiting(ctx,m,p,now);const ripple = drawRipples(ctx,m,p,now);
  for (const flight of m.engine.flights || []) drawDroplet(ctx,flight,m,p,progress);
  if (m.showComparison && m.referenceEngine) for (const f of m.referenceEngine.flights || []) {
    const same = (m.engine.flights || []).some(a => a.x === f.x && a.y === f.y && a.nx === f.nx && a.ny === f.ny && a.value === f.value);
    if (same) continue;
    const sameRail = (m.engine.flights || []).some(a => a.x === f.x && a.y === f.y && a.nx === f.nx && a.ny === f.ny);
    drawDroplet(ctx,f,m,p,progress,true,sameRail);
  }
  info.outputHits=m.drawing?[]:drawOutputs(ctx,m,p);drawSelection(ctx,m,p);drawTrialFault(ctx,m,p);
  info.pendingSourceCount=drawSourceReadiness(ctx,m,p,now,info.portLabels);
  drawForensicMarks(ctx,m,p);
  drawIngressHints(ctx,m,p,map);
  info.animationActive=info.animationActive||!m.reducedMotion&&(info.firstDropGuide||evidencePulse||ripple||info.waitingCount>0||info.pendingSourceCount>0||m.running&&m.engine.flights.length>0);
  ctx.restore();
  drawPhaseInstrument(ctx,m,p);
  return info;
}
