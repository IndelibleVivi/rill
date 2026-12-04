import { outputAncestry, outputIndexAtOrdinal } from './evidence.mjs';

const sameSite = (a,b) => a?.x===b?.x && a?.y===b?.y;
const sameOutput = (a,b) => a?.port===b?.port && a?.tick===b?.tick && a?.value===b?.value;
const readingCache = new WeakMap();
const motionCache = new WeakMap();

function observedPair(model) {
  const {engine,referenceEngine,showComparison,lastComparison}=model;
  const engines={a:engine,b:showComparison?referenceEngine:null};
  const inspected=model.inspectedOutput??model.evidence;
  const from=engines[inspected?.branch]?.outputs;
  let ordinal;
  if (from && Number.isInteger(inspected.index)) {
    const result=from[inspected.index],expected=inspected.event??inspected.output;
    if (result && (!expected || sameOutput(result,expected))) {
      const {port}=result;
      ordinal={port,index:from.slice(0,inspected.index).filter(out=>out.port===port).length};
    }
  }
  ordinal??=lastComparison?.first;
  if (!ordinal && (model.entry?.stageKind==='twin'||Number.isFinite(model.syncedAt))) {
    const ports=lastComparison?.comparison?.ports;
    const port=engine.outputs.find(out=>(!ports||ports.includes(out.port))&&
      (!Number.isFinite(model.syncedAt)||engines.b?.outputs.some(other=>other.port===out.port)))?.port;
    if (port) ordinal={port,index:0};
  }
  if (!ordinal) return {};
  const result={};
  for (const [branch,e] of Object.entries(engines)) {
    if (!e) continue;
    const index=outputIndexAtOrdinal(e.outputs,ordinal),event=e.outputs[index];
    if (event) {
      const captureId=e.outputEvidence?.[index],frontier=e.journal[0]?.id;
      let reading=readingCache.get(e);
      if (!reading || reading.captureId!==captureId || reading.frontier!==frontier) {
        const trace=outputAncestry(e,branch,index,event);
        reading={captureId,frontier,paths:rootPaths(trace)};
        readingCache.set(e,reading);
      }
      result[branch]={event,index,paths:reading.paths};
    }
  }
  return result;
}

function rootPaths(trace) {
  if (!trace) return [];
  const events=new Map(trace.events.map(event=>[event.id,event])),capture=events.get(trace.id);
  if (capture?.kind!=='capture') return [];
  const pending=[capture],successors=new Map(),roots=[];
  while (pending.length) {
    const event=pending.pop();
    if (event.kind==='input') roots.push(event);
    for (const id of event.parents) {
      const parent=events.get(id);
      if (!parent || successors.has(id)) continue;
      successors.set(id,event);
      pending.push(parent);
    }
  }
  return roots.flatMap(root=>{
    const points=[{x:root.x,y:root.y}];
    for (let event=successors.get(root.id);event;event=successors.get(event.id)) {
      if (!sameSite(points.at(-1),event)) return [];
      if (event.kind==='emit') points.push({x:event.nx,y:event.ny});
    }
    if (points.length<2 || !sameSite(points.at(-1),capture)) return [];
    return [{root,points:points.reverse()}];
  });
}

export function stageEvidence(model) {
  const results=observedPair(model),paths=[];
  for (const [branch,result] of Object.entries(results)) {
    for (const path of result.paths) paths.push({branch,index:result.index,event:result.event,...path});
  }
  return {results,paths};
}

export function birthFrame(origin) {
  const match=typeof origin==='string' && /#(\d+)$/.exec(origin);
  return match?{origin,number:Number(match[1])+1}:null;
}

function frameOf(event,byId,port) {
  if (!event) return null;
  const pending=[event],seen=new Set(),roots=[];
  while (pending.length) {
    const e=pending.pop();
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.kind==='input' && (!port||e.port===port)) roots.push(e.origin);
    for (const id of e.parents) {
      const parent=byId.get(id);
      if (parent) pending.push(parent);
    }
  }
  return roots.length===1?birthFrame(roots[0]):null;
}

const flightKey = ({tick,x,y,nx,ny,value}) => `${tick}:${x},${y}>${nx},${ny}:${value}`;

/** Moving frame stamps and the merge scale use only retained engine events. */
export function fieldMotion(engine, twin=false) {
  const frontier=engine.journal.at(-1)?.id,cached=motionCache.get(engine);
  if (cached?.frontier===frontier && cached?.flights===engine.flights && cached?.twin===twin) return cached;
  const port=twin?'data':null;
  const byId=new Map(),current=new Map(),merge=[];
  for (const event of engine.journal) {
    byId.set(event.id,event);
    if (event.kind!=='emit') continue;
    if (event.tick===engine.tick-1) current.set(flightKey(event),event);
    if (twin&&event.x===12&&event.y===5&&event.type==='track') merge.push(event);
  }
  const flightFrames=new Map();
  for (const flight of engine.flights) {
    const frame=frameOf(current.get(flightKey(flight)),byId,port);
    if (frame) flightFrames.set(flight,frame);
  }
  const waiting=[];
  if (twin) for (const events of engine._events.values()) for (const release of events) {
    if (release.kind!=='release') continue;
    const wait=byId.get(release.cause),frame=frameOf(wait,byId,port);
    if (wait && frame) waiting.push({event:wait,frame});
  }
  const reading={frontier,twin,flights:engine.flights,flightFrames,waiting,merge:merge.slice(-2).map(event=>({event,frame:frameOf(event,byId,port)}))};
  motionCache.set(engine,reading);
  return reading;
}
