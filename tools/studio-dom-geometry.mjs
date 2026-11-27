/** Read-only measurement of rendered Studio DOM; usable in an ordinary browser. */
export function measureStudioGeometry(doc = document, win = doc.defaultView) {
  const width = win.innerWidth, height = win.innerHeight;
  const clean = n => Math.round(n * 1000) / 1000;
  const visible = el => {
    if (!el) return false;
    const s = win.getComputedStyle(el), r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity !== 0 && r.width > 0 && r.height > 0;
  };
  const rect = el => {
    const r = el.getBoundingClientRect();
    return {x:clean(r.x),y:clean(r.y),width:clean(r.width),height:clean(r.height),right:clean(r.right),bottom:clean(r.bottom)};
  };
  const inside = r => r.x >= -1 && r.y >= -1 && r.right <= width + 1 && r.bottom <= height + 1;
  const fieldElement = doc.getElementById('field');
  if (!fieldElement) return {ok:false,error:'The Studio field has not loaded.',viewport:{width,height}};
  const field = rect(fieldElement);
  const occluders = [...doc.querySelectorAll('[data-audit-occluder]')].filter(visible).map(el => ({id:el.id || el.dataset.auditOccluder || el.className,...rect(el)}));
  const clipped = occluders.map(r => ({x:Math.max(0,r.x),y:Math.max(0,r.y),right:Math.min(width,r.right),bottom:Math.min(height,r.bottom)})).filter(r => r.right > r.x && r.bottom > r.y);
  const xs = [...new Set(clipped.flatMap(r => [r.x,r.right]))].sort((a,b) => a-b);
  let coveredArea = 0;
  for (let i = 0; i < xs.length-1; i++) {
    const x = (xs[i]+xs[i+1])/2, ys = clipped.filter(r => r.x <= x && r.right >= x).map(r => [r.y,r.bottom]).sort((a,b) => a[0]-b[0]);
    let length = 0, end = -Infinity;
    for (const [a,b] of ys) {length += Math.max(0,b-Math.max(a,end));end = Math.max(end,b);}
    coveredArea += (xs[i+1]-xs[i])*length;
  }
  const core = {};
  for (const id of ['tab-investigations','tab-campaign','tab-masters','tab-specimens','primary-action','input-controls','timeline','theme-toggle','sound-toggle']) {
    const el = doc.getElementById(id);
    core[id] = visible(el) ? {...rect(el),inside:inside(rect(el))} : null;
  }
  const inspector = doc.getElementById('inspector'), cardOverflow = visible(inspector) ? {x:inspector.scrollWidth-inspector.clientWidth,y:inspector.scrollHeight-inspector.clientHeight} : null;
  const bodyOverflow = {x:doc.documentElement.scrollWidth-width,y:doc.documentElement.scrollHeight-height};
  const fraction = (width*height-coveredArea)/(width*height), required = ['tab-investigations','tab-campaign','tab-masters','tab-specimens','primary-action','theme-toggle','sound-toggle'];
  const checks = {
    fullscreenField:Math.abs(field.width-width)<=1&&Math.abs(field.height-height)<=1,
    canvasAbove60Percent:fraction>.60,
    coreControlsInside:required.every(id => core[id]?.inside),
    pageDoesNotOverflow:Math.max(bodyOverflow.x,bodyOverflow.y)<=1,
    cardDoesNotOverflow:!cardOverflow||Math.max(cardOverflow.x,cardOverflow.y)<=2,
    oneCurrentTopMode:doc.querySelectorAll('.top-nav button.active').length===1,
  };
  return {schema:'rill-rendered-dom-geometry/1',ok:Object.values(checks).every(Boolean),measuredAt:new Date().toISOString(),
    viewport:{width,height},theme:doc.documentElement.dataset.theme,mode:doc.body.dataset.mode,stage:doc.body.dataset.stage,
    editing:doc.body.dataset.editing==='true',inspecting:doc.body.dataset.inspecting==='true',
    timelineWindow:doc.getElementById('timeline-window')?.textContent,field,occluders,coveredArea:clean(coveredArea),
    interactiveFraction:fraction,interactivePercent:clean(fraction*100),core,bodyOverflow,cardOverflow,checks,
    note:'Measured inside the real iframe viewport. Outer presentation scaling does not change these CSS pixels.'};
}
