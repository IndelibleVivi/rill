/** Project verified engine captures or physical ingress, without advancing the frontier. */
export function bindingEvents(engine,binding,{fromTick=0}={}) {
  if (!engine) return [];
  if (binding.port !== undefined) {
    const captures = [];
    for (let i=engine.outputs.length-1;i>=0;i--) {
      const {tick,value,port}=engine.outputs[i];
      if (tick<fromTick) break;
      if (port===binding.port) captures.push({tick,value,port});
    }
    return captures.reverse();
  }
  const {x,y}=binding, arrivals=[];
  const trace=engine.trace ? engine.history : engine.journal ?? [];
  for (let i=trace.length-1;i>=0;i--) {
    const event=trace[i],tick=event.tick+1;
    if (tick<fromTick) break;
    if (tick<engine.tick && event.kind==='emit' && event.nx===x && event.ny===y) {
      arrivals.push({tick,value:event.value,x,y,side:(event.dir+2)&3});
    }
  }
  arrivals.reverse();
  if (engine.tick>=fromTick && engine.halted && engine.provenance) {
    // The fault tick may stop during delivery. Queue causes and new journal
    // parents prove which packets reached the tile before that interruption.
    const accepted=new Set(engine.ingressCauses(x,y));
    const frontier=[];
    for (let i=engine.journal.length-1;i>=0;i--) {
      const event=engine.journal[i];
      if (event.tick<engine.tick-1) break;
      if (event.tick===engine.tick) {
        for (const parent of event.parents) accepted.add(parent);
      } else if (accepted.has(event.id) && event.kind==='emit' && event.nx===x && event.ny===y) {
        frontier.push({tick:engine.tick,value:event.value,x,y,side:(event.dir+2)&3});
      }
    }
    arrivals.push(...frontier.reverse());
  }
  return arrivals.sort((a,b)=>a.tick-b.tick || a.side-b.side);
}

function reading(engine,binding) {
  const events=bindingEvents(engine,binding);
  const latest=events.at(-1) ?? null;
  const interval=events.length>1 ? latest.tick-events.at(-2).tick : null;
  let minInterval=Infinity,maxInterval=-Infinity;
  for (let i=1;i<events.length;i++) {
    const gap=events[i].tick-events[i-1].tick;
    minInterval=Math.min(minInterval,gap);maxInterval=Math.max(maxInterval,gap);
  }
  const truncated=binding.port===undefined && Boolean(engine) && (engine.trace
    ? engine.snapshot().emissions+engine.outputs.length>engine.history.length+(engine.halted?1:0)
    : !engine.provenance || engine.journal[0]?.id>1);
  return {events,latest,interval,
    intervalRange:events.length>1?[minInterval,maxInterval]:null,truncated};
}

/** One measured clock projects all bindings and both branches onto the same dial. */
export function phaseReading(engine,reference,bindings,showComparison=true) {
  const channels=bindings.map(binding=>({
    binding:{...binding},a:reading(engine,binding),
    b:reference&&showComparison ? reading(reference,binding) : null,
  }));
  let phaseOrigin=0,period=null,measuredAt=Infinity;
  for (const {a,b} of channels) {
    for (const branch of [a,b]) {
      const first=branch?.events[0];
      const next=first&&branch.events.find(event=>event.tick>first.tick);
      if (!next || next.tick>=measuredAt) continue;
      measuredAt=next.tick;phaseOrigin=first.tick;period=next.tick-first.tick;
    }
  }
  return channels.map(({binding,a,b})=>({
    binding,a,b,period,phaseOrigin,
    phaseDelta:a.latest&&b?.latest ? a.latest.tick-b.latest.tick : null,
  }));
}
