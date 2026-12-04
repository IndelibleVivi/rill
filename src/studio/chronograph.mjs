import { getPalette } from './themes.mjs';
import { t } from './locale.mjs';
import { selectedArbitration } from './evidence.mjs';
import { formatOrigin, outputFrame, visibleOutputFrame } from './lineage-display.mjs';

/** The visible time window follows evidence, never the engine's execution budget. */
export function timeDomain(inputs=[], outputsA=[], outputsB=[]) {
  let latest=0;
  for(const stream of [inputs,outputsA,outputsB])for(const event of stream)latest=Math.max(latest,event.at??event.tick??0);
  const padded=Math.max(16,latest*1.08);
  const step=padded<=64?8:10**Math.floor(Math.log10(padded/8));
  return {start:0,end:Math.min(100000,Math.ceil(padded/step)*step)};
}
export function tickStep(span){const rough=span/8,p=10**Math.floor(Math.log10(Math.max(.1,rough)));return Math.max(1,[1,2,5,10].find(n=>n*p>=rough)*p);}
export function tickToX(tick,view,width){return 65+(tick-view.start)/(view.end-view.start)*Math.max(1,width-83);}
export function xToTick(x,view,width){return Math.max(0,Math.round(view.start+(x-65)/Math.max(1,width-83)*(view.end-view.start)));}

export function chronographRows(state,maxRows=20){
  const {experimentInputs=[],blueprint,engine,referenceEngine,recordThrough=0,recordA=[],recordB=[],showComparison=true,probes=[]}=state;
  const paired=Boolean(referenceEngine&&showComparison);
  const a=recordThrough>0&&engine.tick<=recordThrough?recordA:engine.outputs;
  const b=recordThrough>0&&engine.tick<=recordThrough?recordB:referenceEngine?.outputs||[];
  const inputs=experimentInputs.map((e,index)=>({...e,index}));
  const ports=[...new Set(inputs.map(e=>e.port))];
  const sinks=[...new Set(blueprint.cells.filter(c=>c.type==='sink'&&!c.label.startsWith('_')).map(c=>c.label))];
  let rows=ports.map(port=>({label:port,kind:'input',events:inputs.filter(e=>e.port===port)}));
  const outputRow=(label,branch,events,filter)=>({label,kind:'output',branch,events:events.map((e,index)=>({...e,index})).filter(filter)});
  for(const port of sinks){
    rows.push(outputRow(paired?`A · ${port}`:port,'a',a,e=>e.port===port));
    if(paired)rows.push(outputRow(`B · ${port}`,'b',b,e=>e.port===port));
  }
  if(rows.length+probes.length>maxRows){
    const readable=e=>!e.port.startsWith('_');
    rows=[];
    const english=state.english===true;
    if(inputs.length)rows.push({label:t('输入','Inputs',english),kind:'input',events:inputs});
    if(sinks.length){
      rows.push(outputRow(paired?t('A · 出口','A · Out',english):t('出口','Outputs',english),'a',a,readable));
      if(paired)rows.push(outputRow(t('B · 对照','B · Ref',english),'b',b,readable));
    }
  }
  for(const p of probes){
    rows.push({label:`P ${p.x},${p.y}`,kind:'probe',active:p===probes.at(-1),
      events:(engine.history||[]).filter(e=>e.x===p.x&&e.y===p.y)});
  }
  return rows;
}

function forensicLanes(state) {
  const paired = state.referenceEngine && state.showComparison !== false;
  const marks = paired ? state.forensicMarks : null;
  const selected = state.selected || state.probes?.at(-1);
  return (paired ? ['a','b'] : ['a']).map(branch => {
    const records = [];
    const add = (kind,tick,text) => records.push({kind,tick,text});
    for (const root of marks?.roots[branch] ?? []) add('root',root.tick,formatOrigin(root.origin));
    const op = marks?.operations[branch];
    if (op) {
      const description = `${t('合流','Merge',state.english)} ${op.x},${op.y}`;
      add('merge',op.tick,description);
      add('merge',marks.later[branch].tick,description);
    }
    const arb = selectedArbitration(branch === 'a' ? state.engine : state.referenceEngine,selected);
    const arbitrations = marks?.arbitrations[branch] ?? [];
    for (const {tick,x,y,arrivals} of arb && !arbitrations.includes(arb) ? [...arbitrations,arb] : arbitrations) {
      const sequence = arrivals.map(arrival => `${arrival.x},${arrival.y}`).join(' → ');
      add('arbitration',tick,`${t('仲裁','Arbitration',state.english)} ${x},${y} · ${sequence}`);
    }
    for (const block of marks?.blockedCells ?? []) {
      if (block.branch === branch) add('blocked',block.tick,`${t('等不到输入','Blocked',state.english)} ${block.x},${block.y}`);
    }
    return {branch,records};
  }).filter(lane => lane.records.length);
}

/** DOM-free painting used unchanged by the browser and the static-frame audit. */
export function renderChronograph(ctx,{width,height,state,view,theme='paper'}){
  const p=getPalette(theme);
  const compact=height<=76,lanes=compact?[]:forensicLanes(state);
  const available=Math.max(1,height-20-lanes.length*13);
  const allRows=chronographRows(state,Math.max(4,Math.floor((available+1)/13)));
  // The thin rail shows the audible outlets. Expanding it restores every input,
  // probe and forensic event with its original interaction target.
  const outputs=allRows.filter(r=>r.kind==='output'||r.kind==='probe');
  const rows=compact?(outputs.length?outputs:allRows).slice(0,Math.max(1,Math.floor(available/11))):allRows;
  const hits=[],rowH=Math.min(23,available/Math.max(rows.length,1));
  ctx.clearRect(0,0,width,height);ctx.font='10px ui-monospace, monospace';ctx.textBaseline='middle';
  const px=t=>tickToX(t,view,width),span=view.end-view.start;
  const tickCapacity=Math.max(2,Math.min(8,Math.floor((width-83)/28)));
  const step=tickStep(span*8/tickCapacity);
  for(let t=Math.ceil(view.start/step)*step;t<=view.end;t+=step){const x=px(t);ctx.strokeStyle=p.grid;ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height-15);ctx.stroke();ctx.fillStyle=p.muted;ctx.textAlign='center';ctx.fillText(String(t),x,height-6);}
  for(let i=0;i<rows.length;i++){
    const row=rows[i],y=9+i*rowH,color=row.branch==='b'||row.active?p.blue:row.kind==='input'?p.brass:p.ink;
    ctx.globalAlpha=1;
    if(row.active){
      ctx.globalAlpha=.09;ctx.fillStyle=p.blue;ctx.fillRect(0,y-rowH/2,width,rowH);
      ctx.globalAlpha=1;
    }
    ctx.fillStyle=row.kind==='input'?p.brassText:color;ctx.textAlign='right';ctx.fillText(row.label.length>10?row.label.slice(0,9)+'…':row.label,56,y);ctx.strokeStyle=p.grid;ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(65,y);ctx.lineTo(width-18,y);ctx.stroke();
    let lastLabel=-100;
    for(const e of row.events){const t=e.at??e.tick;if(t<view.start||t>view.end)continue;const x=px(t);
      const traced=state.mode==='campaign'&&row.kind==='output'&&state.evidence?.branch===row.branch&&state.evidence.index===e.index;
      const marked=state.referenceEngine&&state.showComparison!==false&&row.kind==='output'&&state.forensicMarks?.outputs[row.branch]?.index===e.index;
      const frame=row.kind==='output'?visibleOutputFrame(state,row.branch,e.index,e):null;
      const eventColor=marked?(row.branch==='a'?p.red:p.blue):traced?p.signal:color;
      ctx.globalAlpha=t<=state.engine.tick?1:.7;ctx.fillStyle=eventColor;ctx.strokeStyle=eventColor;
      if(row.kind==='input'){ctx.beginPath();ctx.moveTo(x,y-4.5);ctx.lineTo(x+4.5,y);ctx.lineTo(x,y+4.5);ctx.lineTo(x-4.5,y);ctx.closePath();ctx.fill();}
      else{ctx.lineWidth=marked?3.4:traced?3:row.branch==='b'?1.5:2;ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x,y+4);ctx.stroke();}
      if((rowH>=15||row.active)&&x-lastLabel>30&&x<width-35){
        ctx.font='9px ui-monospace, monospace';ctx.textAlign='left';ctx.fillStyle=row.kind==='input'?p.brassText:eventColor;
        const text=frame?`${e.value} · #${frame.number}`:String(e.value);
        const ink=ctx.measureText(text).width;
        ctx.fillText(x+6+ink<width-18?text:String(e.value),x+6,y-3);
        ctx.font='10px ui-monospace, monospace';lastLabel=x+Math.max(0,ink-24);
      }
      hits.push({x,y,kind:row.kind,branch:row.branch,index:e.index,event:e,tick:t,frame});
    }
  }
  ctx.globalAlpha=1;
  const f=state.referenceEngine&&state.showComparison!==false?state.lastComparison?.first:null;
  if(f&&f.tick>=view.start&&f.tick<=view.end){ctx.strokeStyle=p.red;ctx.lineWidth=1.3;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(px(f.tick),0);ctx.lineTo(px(f.tick),height-15);ctx.stroke();ctx.setLineDash([]);}
  if(state.engine.tick>=view.start&&state.engine.tick<=view.end){const x=px(state.engine.tick);ctx.strokeStyle=p.ink;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height-15);ctx.stroke();ctx.fillStyle=p.ink;ctx.beginPath();ctx.moveTo(x-3,0);ctx.lineTo(x+3,0);ctx.lineTo(x,4);ctx.closePath();ctx.fill();}
  for (const [i,{branch,records}] of lanes.entries()) {
    const y=9+rows.length*rowH+i*13, color=branch==='a'?p.red:p.blue;
    ctx.fillStyle=color;ctx.strokeStyle=p.grid;ctx.lineWidth=.7;
    ctx.textAlign='right';ctx.fillText(`${branch.toUpperCase()} · ${t('证据','Trace',state.english)}`,56,y);
    ctx.beginPath();ctx.moveTo(65,y);ctx.lineTo(width-18,y);ctx.stroke();
    const byTick = new Map();
    for (const record of records) {
      if (record.tick < view.start || record.tick > view.end) continue;
      const group = byTick.get(record.tick) ?? [];
      group.push(record);byTick.set(record.tick,group);
    }
    ctx.strokeStyle=color;ctx.lineWidth=1.25;
    for (const [tick,group] of byTick) {
      const x=px(tick), kinds=new Set(group.map(record=>record.kind));
      // Concentric shapes mark multiple observations at one exact tick.
      if (kinds.has('blocked')) {ctx.setLineDash([2,2]);ctx.strokeRect(x-5,y-5,10,10);ctx.setLineDash([]);}
      if (kinds.has('merge')) ctx.strokeRect(x-3.5,y-3.5,7,7);
      if (kinds.has('arbitration')) {ctx.beginPath();ctx.moveTo(x-5,y+4);ctx.lineTo(x,y-5);ctx.lineTo(x+5,y+4);ctx.closePath();ctx.stroke();}
      if (kinds.has('root')) {ctx.beginPath();ctx.arc(x,y,2,0,Math.PI*2);ctx.fill();}
      hits.push({x,y,kind:'forensic',branch,tick,description:group.map(record=>record.text).join(' / ')});
    }
  }
  return {hits,rows:rows.map(({label,kind,branch,active})=>({label,kind,branch,active}))};
}

export function createChronograph({canvas,getState,onSeek,onInputChange,onTrace,onHover,onDirty}){
  const ctx=canvas.getContext('2d');let view={start:0,end:16},automatic=true,hits=[],rows=[],drag=null,navigator=null,traceRows=-1;
  function bounds(){
    const s=getState(),a=s.recordThrough?s.recordA:s.engine?.outputs;
    const b=s.showComparison===false?[]:s.recordThrough?s.recordB:s.referenceEngine?.outputs;
    const recent=s.probes?.length&&s.engine?.history.findLast(e=>s.probes.some(p=>e.x===p.x&&e.y===p.y));
    const forensic = forensicLanes(s).flatMap(lane=>lane.records);
    return timeDomain(s.experimentInputs,a,[...(b||[]),...(recent?[recent]:[]),...forensic]);
  }
  const changed=()=>{draw();onDirty?.();};
  const setWindow=(start,end,auto=false)=>{const span=Math.max(4,Math.min(100000,end-start));view={start:Math.max(0,Math.min(100000-span,start)),end:0};view.end=view.start+span;automatic=auto;changed();};
  const fit=()=>{view=bounds();automatic=true;changed();};
  const zoom=(factor,anchor=.5)=>{const span=view.end-view.start,at=view.start+span*anchor,next=span*factor;setWindow(at-next*anchor,at+next*(1-anchor));};
  const pan=fraction=>setWindow(view.start+(view.end-view.start)*fraction,view.end+(view.end-view.start)*fraction);
  function draw(){const state=getState();if(!state.engine)return;if(automatic&&!drag)view=bounds();
    const laneCount=forensicLanes(state).length;
    if(laneCount!==traceRows){
      traceRows=laneCount;
      canvas.ownerDocument.documentElement.style.setProperty('--trace-space',`${traceRows*13}px`);
    }
    const r=canvas.getBoundingClientRect();
    ({hits,rows}=r.width&&r.height?renderChronograph(ctx,{width:r.width,height:r.height,state,view,theme:state.theme}):{hits:[],rows:[]});
    if(navigator){const max=Math.max(view.end,state.experimentHorizon||0,bounds().end);for(const el of[navigator.start,navigator.end]){el.max=max;el.min=0;}navigator.start.value=view.start;navigator.end.value=view.end;navigator.label.textContent=`T ${Math.round(view.start)}–${Math.round(view.end)}`;}
    return hits;
  }
  const hitAt=(x,y)=>hits.reduce((best,h)=>{
    const distance=Math.hypot(h.x-x,h.y-y);
    return distance<=10&&(!best||distance<Math.hypot(best.x-x,best.y-y))?h:best;
  },null);
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,hit=hitAt(x,y);canvas.setPointerCapture(e.pointerId);
    if(hit?.kind==='input'&&e.button===0&&!e.altKey){drag={kind:'input',index:hit.index,at:hit.event.at};canvas.style.cursor='grabbing';}
    else if(hit?.kind==='output'&&e.button===0&&!e.altKey){onTrace(hit.branch,hit.index,hit.event);}
    else if(['probe','forensic'].includes(hit?.kind)&&e.button===0&&!e.altKey){onSeek(hit.tick+1);}
    else if(e.button===1||e.altKey||e.shiftKey){drag={kind:'pan',x,start:view.start,end:view.end};automatic=false;canvas.style.cursor='grabbing';}
    else onSeek(Math.min(100000,xToTick(x,view,r.width)));
  });
  canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(!drag){const hit=hitAt(x,y);canvas.style.cursor=hit?.kind==='input'?'grab':hit?'pointer':'crosshair';
    onHover?.(hit?.kind==='output'?hit:null);
    if(hit?.kind==='probe'){
      const values=hits.filter(h=>h.kind==='probe'&&h.x===hit.x&&h.y===hit.y).map(h=>h.event.value);
      canvas.title=`${t('探针','Probe')} ${hit.event.x},${hit.event.y} · ${values.join(' / ')} · T ${hit.tick}`;
    }else if(hit?.kind==='forensic'){
      canvas.title=`${hit.branch.toUpperCase()} · T ${hit.tick} · ${hit.description}`;
    }else if(hit){
      const hint=hit.kind==='input'?t('拖动改时序','Drag to reschedule'):t('点击看真实来处','Click to trace');
      const state=getState(),engine=hit.branch==='b'?state.referenceEngine:state.engine;
      const frame=hit.kind==='output'?(hit.frame??outputFrame(engine,hit.index,hit.event)):null;
      const origin=frame?` · ${formatOrigin(frame.origin)}`:'';
      canvas.title=`${hit.event.port} · ${hit.event.value}${origin} · T ${hit.tick} · ${hint}`;
    }else canvas.title=t('滚轮缩放 · Shift 拖动平移 · 点击回溯','Scroll to zoom · Shift-drag to pan · Click to rewind');
    return;}
    if(drag.kind==='input'){drag.at=Math.min(99999,xToTick(x,view,r.width));onInputChange(drag.index,drag.at,false);}
    else{const dt=-(x-drag.x)/(r.width-83)*(drag.end-drag.start);view={start:Math.max(0,drag.start+dt),end:Math.max(0,drag.start+dt)+drag.end-drag.start};}changed();
  });
  const release=()=>{if(!drag)return;const old=drag;drag=null;canvas.style.cursor='crosshair';if(old.kind==='input')onInputChange(old.index,old.at,true);changed();};
  canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('wheel',e=>{e.preventDefault();const r=canvas.getBoundingClientRect();if(e.shiftKey)pan(Math.sign(e.deltaY)*.1);else zoom(Math.exp(e.deltaY*.002),Math.max(0,Math.min(1,(e.clientX-r.left-65)/(r.width-83))));},{passive:false});
  canvas.addEventListener('keydown',e=>{if(['+','=','-','ArrowLeft','ArrowRight','Home'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Home')fit();else if(e.key==='ArrowLeft')pan(-.15);else if(e.key==='ArrowRight')pan(.15);else zoom(e.key==='-'?1.25:.8);}});
  canvas.addEventListener('pointerleave',()=>onHover?.(null));
  function bindNavigator({start,end,label}){navigator={start,end,label};start.oninput=()=>setWindow(Math.min(+start.value,view.end-4),view.end);end.oninput=()=>setWindow(view.start,Math.max(+end.value,view.start+4));}
  return {draw,fit,zoom,pan,setWindow,bindNavigator,window:()=>({...view,automatic}),hits:()=>hits.map(h=>({...h})),rows:()=>rows.map(row=>({...row}))};
}
