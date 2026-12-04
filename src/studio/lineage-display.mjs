/** Engine identities stay zero-based. Only the displayed frame number starts at one. */
export function birthFrame(origin) {
  const separator=typeof origin==='string'?origin.lastIndexOf('#'):-1;
  if (separator<0 || !/^\d+$/.test(origin.slice(separator+1))) return null;
  return {origin,number:Number(origin.slice(separator+1))+1};
}

export function formatOrigin(origin) {
  const frame=birthFrame(origin);
  return frame?`${origin.slice(0,origin.lastIndexOf('#'))}#${frame.number}`:origin;
}

/** A single data root reads as the droplet identity even when control roots travelled with it. */
export function lineageFrame(roots=[]) {
  if (roots.length===1) return birthFrame(roots[0].origin);
  const data=roots.filter(root=>root.port==='data');
  return data.length===1?birthFrame(data[0].origin):null;
}

export function outputFrame(engine,index,event) {
  const output=engine?.outputs[index];
  if (!output || output.port!==event.port || output.tick!==event.tick || output.value!==event.value) return null;
  return lineageFrame(engine.outputLineage(index).roots);
}

export function visibleOutputFrame(model,branch,index,event) {
  const pairedTrace=['twin','silent'].includes(model.entry?.stageKind)||model.comparisonRule?.matchLineage||
    model.lastComparison?.comparison?.matchLineage||model.lastComparison?.first?.lineage;
  if (!pairedTrace && (model.evidence?.branch!==branch || model.evidence.index!==index)) return null;
  return outputFrame(branch==='a'?model.engine:model.referenceEngine,index,event);
}
