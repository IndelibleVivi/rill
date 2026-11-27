import { getPalette } from './themes.mjs';
import { t } from './locale.mjs';

/** The visible time window follows evidence, never the engine's execution budget. */
export function timeDomain(inputs=[], outputsA=[], outputsB=[]) {
  const latest=Math.max(0,...inputs.map(e=>e.at??e.tick??0),...outputsA.map(e=>e.tick??0),...outputsB.map(e=>e.tick??0));
  const padded=Math.max(16,latest*1.08);
  const step=padded<=64?8:10**Math.floor(Math.log10(padded/8));
  return {start:0,end:Math.ceil(padded/step)*step};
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

/** DOM-free painting used unchanged by the browser and the static-frame audit. */
export function renderChronograph(ctx,{width,height,state,view,theme='paper'}){
  const p=getPalette(theme);
  const hits=[],rows=chronographRows(state,Math.max(4,Math.floor((height-19)/13))),rowH=Math.min(23,(height-20)/Math.max(rows.length,1));
  ctx.clearRect(0,0,width,height);ctx.font='10px ui-monospace, monospace';ctx.textBaseline='middle';
  const px=t=>tickToX(t,view,width),step=tickStep(view.end-view.start);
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
      const eventColor=traced?p.signal:color;
      ctx.globalAlpha=t<=state.engine.tick?1:.7;ctx.fillStyle=eventColor;ctx.strokeStyle=eventColor;
      if(row.kind==='input'){ctx.beginPath();ctx.moveTo(x,y-4.5);ctx.lineTo(x+4.5,y);ctx.lineTo(x,y+4.5);ctx.lineTo(x-4.5,y);ctx.closePath();ctx.fill();}
      else{ctx.lineWidth=traced?3:row.branch==='b'?1.5:2;ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x,y+4);ctx.stroke();}
      if((rowH>=15||row.active)&&x-lastLabel>30&&x<width-35){ctx.font='9px ui-monospace, monospace';ctx.textAlign='left';ctx.fillStyle=row.kind==='input'?p.brassText:eventColor;ctx.fillText(String(e.value),x+6,y-3);ctx.font='10px ui-monospace, monospace';lastLabel=x;}
      hits.push({x,y,kind:row.kind,branch:row.branch,index:e.index,event:e,tick:t});
    }
  }
  ctx.globalAlpha=1;
  const f=state.referenceEngine&&state.showComparison!==false?state.lastComparison?.first:null;
  if(f&&f.tick>=view.start&&f.tick<=view.end){ctx.strokeStyle=p.red;ctx.lineWidth=1.3;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(px(f.tick),0);ctx.lineTo(px(f.tick),height-15);ctx.stroke();ctx.setLineDash([]);}
  if(state.engine.tick>=view.start&&state.engine.tick<=view.end){const x=px(state.engine.tick);ctx.strokeStyle=p.ink;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height-15);ctx.stroke();ctx.fillStyle=p.ink;ctx.beginPath();ctx.moveTo(x-3,0);ctx.lineTo(x+3,0);ctx.lineTo(x,4);ctx.closePath();ctx.fill();}
  return {hits,rows:rows.map(({label,kind,branch,active})=>({label,kind,branch,active}))};
}

export function createChronograph({canvas,getState,onSeek,onInputChange,onTrace,onDirty}){
  const ctx=canvas.getContext('2d');let view={start:0,end:16},automatic=true,hits=[],rows=[],drag=null,navigator=null;
  function bounds(){
    const s=getState(),a=s.recordThrough?s.recordA:s.engine?.outputs;
    const b=s.showComparison===false?[]:s.recordThrough?s.recordB:s.referenceEngine?.outputs;
    const recent=s.probes?.length&&s.engine?.history.findLast(e=>s.probes.some(p=>e.x===p.x&&e.y===p.y));
    return timeDomain(s.experimentInputs,a,recent?[...(b||[]),recent]:b);
  }
  const changed=()=>{draw();onDirty?.();};
  const setWindow=(start,end,auto=false)=>{const span=Math.max(4,Math.min(100000,end-start));view={start:Math.max(0,Math.min(100000-span,start)),end:0};view.end=view.start+span;automatic=auto;changed();};
  const fit=()=>{view=bounds();automatic=true;changed();};
  const zoom=(factor,anchor=.5)=>{const span=view.end-view.start,at=view.start+span*anchor,next=span*factor;setWindow(at-next*anchor,at+next*(1-anchor));};
  const pan=fraction=>setWindow(view.start+(view.end-view.start)*fraction,view.end+(view.end-view.start)*fraction);
  function draw(){const state=getState();if(!state.engine)return;if(automatic&&!drag)view=bounds();const r=canvas.getBoundingClientRect();
    ({hits,rows}=r.width&&r.height?renderChronograph(ctx,{width:r.width,height:r.height,state,view,theme:state.theme}):{hits:[],rows:[]});
    if(navigator){const max=Math.max(view.end,state.experimentHorizon||0,bounds().end);for(const el of[navigator.start,navigator.end]){el.max=max;el.min=0;}navigator.start.value=view.start;navigator.end.value=view.end;navigator.label.textContent=`T ${Math.round(view.start)}–${Math.round(view.end)}`;}
    return hits;
  }
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,hit=hits.find(h=>Math.hypot(h.x-x,h.y-y)<=10);canvas.setPointerCapture(e.pointerId);
    if(hit?.kind==='input'&&e.button===0&&!e.altKey){drag={kind:'input',index:hit.index,at:hit.event.at};canvas.style.cursor='grabbing';}
    else if(hit?.kind==='output'&&e.button===0&&!e.altKey){onTrace(hit.branch,hit.index,hit.event);}
    else if(hit?.kind==='probe'&&e.button===0&&!e.altKey){onSeek(hit.tick+1);}
    else if(e.button===1||e.altKey||e.shiftKey){drag={kind:'pan',x,start:view.start,end:view.end};automatic=false;canvas.style.cursor='grabbing';}
    else onSeek(Math.min(100000,xToTick(x,view,r.width)));
  });
  canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(!drag){const hit=hits.find(h=>Math.hypot(h.x-x,h.y-y)<=10);canvas.style.cursor=hit?.kind==='input'?'grab':hit?'pointer':'crosshair';
    if(hit?.kind==='probe'){
      const values=hits.filter(h=>h.kind==='probe'&&h.x===hit.x&&h.y===hit.y).map(h=>h.event.value);
      canvas.title=`${t('探针','Probe')} ${hit.event.x},${hit.event.y} · ${values.join(' / ')} · T ${hit.tick}`;
    }else if(hit){
      const hint=hit.kind==='input'?t('拖动改时序','Drag to reschedule'):t('点击看真实来处','Click to trace');
      canvas.title=`${hit.event.port} · ${hit.event.value} · T ${hit.tick} · ${hint}`;
    }else canvas.title=t('滚轮缩放 · Shift 拖动平移 · 点击回溯','Scroll to zoom · Shift-drag to pan · Click to rewind');
    return;}
    if(drag.kind==='input'){drag.at=Math.min(99999,xToTick(x,view,r.width));onInputChange(drag.index,drag.at,false);}
    else{const dt=-(x-drag.x)/(r.width-83)*(drag.end-drag.start);view={start:Math.max(0,drag.start+dt),end:Math.max(0,drag.start+dt)+drag.end-drag.start};}changed();
  });
  const release=()=>{if(!drag)return;const old=drag;drag=null;canvas.style.cursor='crosshair';if(old.kind==='input')onInputChange(old.index,old.at,true);changed();};
  canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);
  canvas.addEventListener('wheel',e=>{e.preventDefault();const r=canvas.getBoundingClientRect();if(e.shiftKey)pan(Math.sign(e.deltaY)*.1);else zoom(Math.exp(e.deltaY*.002),Math.max(0,Math.min(1,(e.clientX-r.left-65)/(r.width-83))));},{passive:false});
  canvas.addEventListener('keydown',e=>{if(['+','=','-','ArrowLeft','ArrowRight','Home'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Home')fit();else if(e.key==='ArrowLeft')pan(-.15);else if(e.key==='ArrowRight')pan(.15);else zoom(e.key==='-'?1.25:.8);}});
  function bindNavigator({start,end,label}){navigator={start,end,label};start.oninput=()=>setWindow(Math.min(+start.value,view.end-4),view.end);end.oninput=()=>setWindow(view.start,Math.max(+end.value,view.start+4));}
  return {draw,fit,zoom,pan,setWindow,bindNavigator,window:()=>({...view,automatic}),hits:()=>hits.map(h=>({...h})),rows:()=>rows.map(row=>({...row}))};
}
