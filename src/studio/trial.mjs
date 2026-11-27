/** Read the current campaign trial without stepping or inspecting a reference solution. */
export function campaignTrial(engine, blueprint) {
  const fault = engine?.faults[0];
  if (fault) {
    const cell = fault.x == null ? null : {x:fault.x,y:fault.y};
    // The frozen engine reports the exact attempted destination for OPEN_CHANNEL.
    const target = fault.code === 'OPEN_CHANNEL' && /^No tile at (-?\d+),(-?\d+)$/.exec(fault.message);
    const gap = target ? {x:Number(target[1]),y:Number(target[2])} : null;
    const outside = Boolean(gap && (gap.x<0 || gap.y<0 || gap.x>=blueprint.width || gap.y>=blueprint.height));
    return {kind:'fault',code:fault.code,tick:fault.tick,cell,gap,outside};
  }
  if (!engine) return null;
  const index=engine.outputs.findLastIndex(event=>!event.port.startsWith('_'));
  if (index>=0) return {kind:'arrival',event:engine.outputs[index],index};
  if (engine.tick>0 && engine.idle()) {
    return {kind:'idle',waiting:engine.snapshot().waiting>0};
  }
  return null;
}
