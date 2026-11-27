/** Read-only browser audit of Quiet Architecture's actual rendered controls.
 * This measures CSS pixels inside the supplied document. It never changes an
 * application state, supplies a puzzle answer, or steps either simulation.
 */
export function measureQuietGeometry(doc = document, win = doc.defaultView) {
  const width = win.innerWidth, height = win.innerHeight;
  const clean = n => Math.round(n * 1000) / 1000;
  const visible = el => {
    if (!el) return false;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const s = win.getComputedStyle(node);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0 || node.hidden) return false;
      if (node!==el && node.tagName==='DETAILS' && !node.open && !node.firstElementChild?.contains(el)) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const rect = el => {
    const r = el.getBoundingClientRect();
    return {x:clean(r.x),y:clean(r.y),width:clean(r.width),height:clean(r.height),right:clean(r.right),bottom:clean(r.bottom)};
  };
  const inside = r => r.x >= -1 && r.y >= -1 && r.right <= width + 1 && r.bottom <= height + 1;
  const fieldElement = doc.getElementById('field');
  if (!fieldElement) return {ok:false,error:'The Quiet workbench has not loaded.',viewport:{width,height}};
  const field = rect(fieldElement);
  const occluders = [...doc.querySelectorAll('[data-audit-occluder]')].filter(visible).map(el => ({id:el.id || el.className,kind:el.dataset.auditOccluder,...rect(el)}));
  const clipped = occluders.map(r => ({x:Math.max(0,r.x),y:Math.max(0,r.y),right:Math.min(width,r.right),bottom:Math.min(height,r.bottom)})).filter(r => r.right > r.x && r.bottom > r.y);
  const xs = [...new Set(clipped.flatMap(r => [r.x,r.right]))].sort((a,b) => a-b);
  let coveredArea = 0;
  for (let i = 0; i < xs.length-1; i++) {
    const x = (xs[i]+xs[i+1])/2, ys = clipped.filter(r => r.x <= x && r.right >= x).map(r => [r.y,r.bottom]).sort((a,b) => a[0]-b[0]);
    let length = 0, end = -Infinity;
    for (const [a,b] of ys) {length += Math.max(0,b-Math.max(a,end));end = Math.max(end,b);}
    coveredArea += (xs[i+1]-xs[i])*length;
  }
  const mode = doc.body.dataset.mode, editing = doc.body.dataset.editing === 'true';
  const studio=win.RILL_INSPECT?.().studio;
  const core = {};
  const required = ['tab-campaign','tab-investigations','tab-masters','tab-sketch','tab-specimens','play','step','reset','theme-toggle','sound-toggle','atmosphere-toggle','heat','labels','focus-cell','fit'];
  if (mode==='campaign'||mode==='investigation'||mode==='master'&&editing) required.push('primary-action');
  for (const id of [...required,'toolbelt','input-controls','timeline','time-cursor']) {
    const el = doc.getElementById(id);
    core[id] = visible(el) ? {...rect(el),inside:inside(rect(el))} : null;
  }
  const card = doc.getElementById('inspector'), cardOverflow = visible(card) ? {x:card.scrollWidth-card.clientWidth,y:card.scrollHeight-card.clientHeight} : null;
  const bodyOverflow = {x:doc.documentElement.scrollWidth-width,y:doc.documentElement.scrollHeight-height};
  const transport = doc.querySelector('.transport'), modeBar = doc.querySelector('.top-nav');
  const executionControls = ['primary-action','play','run-experiment','verify'].map(id => doc.getElementById(id)).filter(visible);
  const scope = doc.getElementById('scope');
  const seekRanges = [...(scope?.querySelectorAll('input[type="range"]') || [])].filter(visible);
  const materialDock = doc.getElementById('toolbelt'), dockRequired = editing || mode === 'campaign' || mode === 'sketch';
  const materialButtons = [...(materialDock?.querySelectorAll('button') || [])].filter(visible);
  const transportButtons=[...transport.querySelectorAll('button')].filter(visible);
  const overlap=(a,b)=>a.x<b.x+b.width-.01&&a.x+a.width>b.x+.01&&a.y<b.y+b.height-.01&&a.y+a.height>b.y+.01;
  const stableOccluders = occluders.filter(r=>!['library','hover-hint','local-inspector'].includes(r.kind)&&!(width<=700&&r.kind==='case-card'));
  const plateElement=doc.getElementById('work-plate'),plate=visible(plateElement)?rect(plateElement):null;
  const portLabels=studio?.portLabels||[];
  const outputBadges=(studio?.outputHits||[]).map(r=>({x:r.x-r.width/2,y:r.y-r.height/2,width:r.width,height:r.height}));
  const disjointFromPanels=r=>stableOccluders.every(panel=>!overlap(r,panel));
  // Computed CSS colors: blend the actual ancestor backgrounds and any group
  // opacity. Canvas pigments have their own production-palette audit.
  const rgba = text => {
    if (text === 'transparent') return [0,0,0,0];
    const parts = text.match(/[\d.]+/g)?.map(Number) || [0,0,0];
    return [parts[0]/255,parts[1]/255,parts[2]/255,parts[3]??1];
  };
  const blend = (a,b) => [0,1,2].map(i => a[i]*a[3]+b[i]*(1-a[3])).concat(1);
  const lum = c => c.slice(0,3).map(v => v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i) => n+v*[.2126,.7152,.0722][i],0);
  const contrastSamples = [];
  for (const selector of ['.machine-description','#stage-caption','#primary-action','#play','.top-nav button','.signal-input input','.tool-button span','.field-toggles button','.dock-label','#trial-inputs>summary','#material-hint','.trial-reading-head','#trial-charge','#trial-note','#trial-action',
    '.divergence-branch-name','.divergence-branch small','.divergence-branch strong','#divergence-operation-label','#divergence-operation-value','#divergence-events']) {
    for (const el of doc.querySelectorAll(selector)) {
      if (!visible(el) || el.disabled || !el.textContent.trim() && el.tagName!=='INPUT') continue;
      const lineage=[];for(let node=el;node&&node.nodeType===1;node=node.parentElement)lineage.unshift(node);
      let background=rgba(win.getComputedStyle(doc.body).backgroundColor),opacity=1;
      for(const node of lineage){const style=win.getComputedStyle(node);background=blend(rgba(style.backgroundColor),background);opacity*=+style.opacity;}
      const style=win.getComputedStyle(el),foreground=rgba(style.color);foreground[3]*=opacity;
      const painted=blend(foreground,background),a=lum(painted),b=lum(background),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      contrastSamples.push({selector,id:el.id||null,text:(el.value||el.textContent).trim().slice(0,60),foreground:style.color,background:background.slice(0,3).map(v=>Math.round(v*255)),fontSize:style.fontSize,ratio:clean(ratio),ok:ratio>=4.5});
    }
  }
  const checks = {
    fullscreenField:Math.abs(field.width-width)<=1&&Math.abs(field.height-height)<=1,
    canvasAbove60Percent:width<=700||scope.classList.contains('expanded')||(width*height-coveredArea)/(width*height)>.60,
    coreControlsInside:required.every(id => core[id]?.inside)&&Object.values(core).filter(Boolean).every(r=>r.inside),
    pageDoesNotOverflow:Math.max(bodyOverflow.x,bodyOverflow.y)<=1,
    cardDoesNotOverflow:!cardOverflow||Math.max(cardOverflow.x,cardOverflow.y)<=2,
    cardInsideViewport:!visible(card)||inside(rect(card)),
    fourRealModeTabs:modeBar?.querySelectorAll('button').length===4,
    oneCurrentTopMode:modeBar?.querySelectorAll('button.active').length===1,
    archiveIsUtility:!modeBar?.contains(doc.getElementById('tab-specimens')),
    oneExecutionGroup:executionControls.some(el=>el.id==='play')&&executionControls.every(el=>transport.contains(el)),
    controlsUnobstructed:transportButtons.every(el=>{
      const r=rect(el);
      return el.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),
    transportFitsItsPanel:transport.scrollWidth<=transport.clientWidth+1
      && transportButtons.every(el=>rect(el).right<=rect(transport).right+1),
    oneTimeCursor:!visible(scope)||scope?.classList.contains('collapsed')?seekRanges.length===0:seekRanges.length===1&&seekRanges[0].id==='time-cursor',
    buildDockVisible:!dockRequired||visible(materialDock)&&inside(rect(materialDock)),
    materialButtonsInside:!dockRequired||materialButtons.length>0&&(width<=700||materialButtons.every(el=>inside(rect(el)))),
    observationDockHidden:dockRequired||!visible(materialDock),
    fittedSceneClear:studio?.cameraFitted===false||Boolean(studio?.sceneRect&&disjointFromPanels(studio.sceneRect)),
    fittedAnnotationsClear:studio?.cameraFitted===false||[...portLabels,...outputBadges].every(disjointFromPanels),
    drawingPlaneClear:!plate||inside(plate)&&disjointFromPanels(plate),
    computedTextContrast:contrastSamples.length>0&&contrastSamples.every(sample=>sample.ok),
  };
  return {schema:'rill-quiet-rendered-dom/1',ok:Object.values(checks).every(Boolean),measuredAt:new Date().toISOString(),viewport:{width,height},
    theme:doc.documentElement.dataset.theme,mode,stage:doc.body.dataset.stage,editing,inspecting:doc.body.dataset.inspecting==='true',
    timelineWindow:doc.getElementById('timeline-window')?.textContent,field,occluders,coveredArea:clean(coveredArea),
    interactiveFraction:(width*height-coveredArea)/(width*height),interactivePercent:clean((width*height-coveredArea)/(width*height)*100),
    executionControlIds:executionControls.map(el=>el.id),visibleTimeRangeIds:seekRanges.map(el=>el.id),dockRequired,core,bodyOverflow,cardOverflow,contrastSamples,plate,portLabels,outputBadges,checks,
    note:'Measured inside the real iframe viewport. Outer presentation scaling does not change these CSS pixels. Modal/drawer reading states intentionally cover the work plane.'};
}
