import { TYPES, metrics } from '../engine.mjs';
import { MASTERS, LEVELS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';
import { materialInfo, probeHint, canUseProbe, glyph } from './materials.mjs';
import { entryText, t } from './locale.mjs';

export const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Views read live state. Every edit goes back through the transactional controller. */
export function createPanels(getState,actions){
  const $=id=>document.getElementById(id), esc=escapeHTML;
  const on=(id,fn)=>{if($(id))$(id).onclick=fn;};
  const names={select:t('选择','Select'),erase:t('擦除','Erase'),probe:t('探针','Probe'),track:t('导轨','Track')};
  const directions=t(['东','南','西','北'],['E','S','W','N']);
  const faultNames={
    ILLEGAL_INGRESS:t('这格无法接收该方向送来的珠滴。','This tile cannot receive a drop from that direction.'),
    NUMERIC_OVERFLOW:t('珠滴数值超过了可表示的范围。','The charge exceeds the supported range.'),
    QUEUE_LIMIT:t('这格的等待队列已满。','The queue at this tile is full.'),
    CLOCK_LIMIT:t('试跑达到时间上限。','The run reached its tick limit.'),
    EVENT_LIMIT:t('试跑达到待处理事件上限。','The run reached its pending event limit.'),
  };
  function mount(){
    document.querySelector('.entry-portals').remove();
    $('verify').remove();
    $('run-experiment').remove();
    const title=document.querySelector('.work-title');
    title.insertAdjacentHTML('afterbegin','<div class="work-heading"><a class="work-index" id="work-index" href="#play"></a></div>');
    title.firstElementChild.prepend($('work-kicker'));
    title.querySelector('.title-subline').replaceWith($('coordinates'));
    title.append(document.querySelector('.experiment-bar'));
    const notes=document.createElement('div');
    notes.className='work-notes';
    title.before(notes);
    notes.append(title,$('inspector'));

    const workConsole=document.createElement('div'),dock=document.createElement('div');
    const belt=$('toolbelt'),edits=$('edit-bar'),scope=$('scope'),transport=$('transport');
    workConsole.id='work-console';
    transport.before(workConsole);
    dock.id='build-dock';
    edits.querySelector('.dock-label').remove();
    edits.append($('build-hint'));
    dock.append(edits,belt);
    workConsole.append(dock,transport,scope);
    belt.setAttribute('role','group');
    belt.setAttribute('aria-label',t('建造工具与材料','Building tools and materials'));

    const trial=document.createElement('details'),inputs=document.querySelector('.experiment-inputs');
    trial.id='trial-inputs';
    trial.innerHTML=`<summary>${t('试跑输入','Trial Inputs')}</summary>`;
    inputs.before(trial);
    trial.append(inputs);
    scope.insertAdjacentHTML('beforeend',`<section id="trial-reading" class="trial-reading" aria-label="${t('试跑读数','Trial readout')}" hidden>
      <div class="trial-reading-values" role="status">
        <div class="trial-reading-head"><span id="trial-kind"></span><span id="trial-clock"></span></div>
        <div id="trial-output" class="trial-output" hidden><span id="trial-port"></span><strong id="trial-charge"></strong></div>
      </div>
      <p id="trial-note" class="trial-note" role="status"></p>
      <button type="button" id="trial-action" class="text-button trial-action" hidden></button>
    </section>`);
    on('trial-action',actions.inspectTrial);

    $('scope').querySelector('header').insertAdjacentHTML('afterend',`<section id="divergence-reading" class="divergence-reading" aria-label="${t('分歧读数','Divergence readings')}" hidden>
      <div class="divergence-values" role="group" aria-label="${t('两路输出','Compared outputs')}">
        <div class="divergence-output"><span id="divergence-port" class="divergence-port"></span><small id="divergence-ordinal"></small></div>
        ${['a','b'].map(side=>`<button id="divergence-${side}" type="button" class="divergence-branch" data-branch="${side}" aria-pressed="false">
          <span class="divergence-branch-name">${side.toUpperCase()}</span><small></small><strong></strong>
        </button>`).join('')}
      </div>
      <button id="divergence-operation" type="button" class="divergence-operation">
        <span id="divergence-operation-label"></span><strong id="divergence-operation-value"></strong>
      </button>
      <div class="divergence-actions">
        <button id="divergence-events" type="button" class="text-button">${t('记录 ↗','Events ↗')}</button>
        <button id="divergence-dismiss" type="button" class="icon-button" aria-label="${t('收起分歧读数','Close divergence readings')}">×</button>
      </div>
    </section>`);
    $('jump-divergence').setAttribute('aria-controls','divergence-reading');
    on('divergence-a',()=>actions.traceDivergence('a'));
    on('divergence-b',()=>actions.traceDivergence('b'));
    on('divergence-operation',actions.locateDivergenceOperation);
    on('divergence-events',actions.showEvidenceDetails);
    on('divergence-dismiss',actions.dismissDivergence);

    const play=$('play'),view=document.createElement('div');
    $('primary-action').before(play);
    play.className='play-button';
    play.hidden=false;
    play.removeAttribute('tabindex');
    play.removeAttribute('aria-hidden');
    $('step').textContent='⏭︎';
    const inspectorToggle=$('inspector-toggle');
    inspectorToggle.setAttribute('aria-controls','inspector');
    inspectorToggle.setAttribute('aria-expanded','false');
    transport.querySelector('.transport-meta').append(inspectorToggle);
    view.className='transport-view';
    const toggles=document.querySelector('.field-toggles');
    toggles.setAttribute('role','group');
    toggles.setAttribute('aria-label',t('画布视图','Canvas views'));
    toggles.insertAdjacentHTML('beforeend',`<button id="view-probe" title="${probeHint()}" aria-pressed="false">${names.probe}</button>`);
    on('view-probe',()=>actions.selectTool('probe'));
    view.append(toggles,document.querySelector('.zoom-controls'));
    transport.prepend(view);
  }
  function renderTrial(trial,evidence){
    const reading=$('trial-reading');
    reading.hidden=!trial;
    if(!trial)return;
    reading.dataset.kind=trial.kind;
    const clock=$('trial-clock'),output=$('trial-output'),note=$('trial-note'),action=$('trial-action');
    const arrival=trial.kind==='arrival',fault=trial.kind==='fault';
    output.hidden=!arrival;
    const kind=arrival?t('试跑 · 抵达','Trial · Arrived'):fault?t('试跑 · 停止','Trial · Stopped'):t('试跑 · 停驻','Trial · Waiting');
    const tick=arrival?`T${trial.event.tick}`:fault?`T${trial.tick}`:'';
    if($('trial-kind').textContent!==kind)$('trial-kind').textContent=kind;
    if(clock.textContent!==tick)clock.textContent=tick;
    let message='';
    action.hidden=!arrival&&!trial.cell;
    if(arrival){
      if($('trial-port').textContent!==trial.event.port)$('trial-port').textContent=trial.event.port;
      if($('trial-charge').textContent!==String(trial.event.value))$('trial-charge').textContent=trial.event.value;
      const traced=evidence?.branch==='a'&&evidence.index===trial.index;
      action.textContent=traced?t('收起行迹','Hide trace'):t('看它走过的路 ↗','Trace this drop ↗');
      action.setAttribute('aria-pressed',String(traced));
      if(traced&&!evidence.complete)message=t('显示仍可追溯的行迹。','Showing the part of the route still in the event log.');
    }else{
      action.removeAttribute('aria-pressed');
      action.textContent=t('定位断口 ↗','Locate gap ↗');
      if(fault){
        const at=trial.cell?`${t('格','Cell')} ${trial.cell.x},${trial.cell.y}`:'';
        if(trial.gap){
          const endpoint=`${trial.gap.x},${trial.gap.y}`;
          message=trial.outside?t(`${at} 指向网格外 ${endpoint}。`,`${at} points outside the grid at ${endpoint}.`)
            :t(`${at} 指向空格 ${endpoint}。`,`${at} points to empty cell ${endpoint}.`);
        }else{
          message=`${at?at+' · ':''}${faultNames[trial.code]||t('珠滴在这里停止。','The drop stopped here.')}`;
          action.textContent=t('定位停止位置 ↗','Locate stopped drop ↗');
        }
      }else message=trial.waiting?t('还有珠滴在等待下一路信号。','A drop is waiting for another signal.')
        :t('这次试跑没有出口读数。','This run produced no output.');
    }
    if(note.textContent!==message)note.textContent=message;
    note.hidden=!message;
  }
  function renderInputDisclosure(){
    const {mode}=getState(),campaign=mode==='campaign';
    const explore=mode==='master'||mode==='sketch',index=$('work-index');
    index.href=explore?'#explore':'#play';
    index.textContent=explore?t('‹ 返回图鉴','‹ Machine index'):t('‹ 返回关卡','‹ Puzzle index');
    $('trial-inputs').open=!campaign;
    $('trial-inputs').firstElementChild.hidden=!campaign;
    $('inspector-toggle').textContent=campaign?t('任务','Task'):t('观测','Observe');
    $('inspector').setAttribute('aria-label',campaign?t('启蒙任务','Campaign task'):t('观测与档案','Observation and records'));
    $('inspector-close').setAttribute('aria-label',campaign?t('关闭任务展签','Close the task panel'):t('关闭观测展签','Close the observation panel'));
    document.querySelector('.inspector-title .eyebrow').textContent=campaign?'CAMPAIGN / TASK':'OBSERVATION / RILL';
  }
  function renderCatalog(){
    const {mode,entry,completed,caseProgress}=getState(),category=mode==='campaign'?'campaign':mode==='investigation'?'investigation':'master';
    for(const[id,kind]of[['tab-masters','master'],['tab-campaign','campaign'],['tab-investigations','investigation'],['tab-sketch','sketch']]){const active=mode===kind;$(id).classList.toggle('active',active);$(id).setAttribute('aria-selected',String(active));if(active)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current');}
    $('tab-specimens').classList.remove('active');$('tab-specimens').removeAttribute('aria-current');
    $('chapter-intro').hidden=category!=='investigation';
    const items=category==='master'?MASTERS:category==='investigation'?CASES:LEVELS;
    $('catalog').innerHTML=items.map((e,i)=>`<button class="catalog-item ${entry?.id===e.id?'active':''}" data-entry="${i}"><span class="catalog-index">${String(i+1).padStart(2,'0')}</span><span><strong>${esc(entryText(e,'title'))}</strong><small>${esc(entryText(e,'subtitle')||e.kind||'SPATIAL MACHINE')}</small></span>${(completed[e.id]||caseProgress[e.id]?.solved)?'<span class="completed">✓</span>':''}</button>`).join('');
    for(const b of $('catalog').querySelectorAll('button'))b.onclick=()=>actions.loadEntry(category,items[+b.dataset.entry]);
  }
  function renderToolbelt(){
    const {currentTool,brushDir,repairMode,mode,entry}=getState();
    const probeAllowed=canUseProbe(mode,entry),belt=$('toolbelt'),focused=belt.contains(document.activeElement)?document.activeElement:null;
    document.body.dataset.editing=String(repairMode);
    document.body.dataset.activeTool=currentTool;
    $('build-dock').hidden=!repairMode;
    const viewProbe=$('view-probe');
    viewProbe.hidden=repairMode||!probeAllowed;
    viewProbe.setAttribute('aria-pressed',String(currentTool==='probe'));
    const materials=TYPES.filter(type=>actions.allowed(type));
    const button=(type,direction=0)=>{
      const name=names[type]||materialInfo(type).name;
      const hint=type==='probe'?probeHint():materialInfo(type)?.hint||name;
      return `<button class="tool-button ${type===currentTool?'active':''}" data-tool="${type}" title="${esc(hint)}" aria-label="${esc(name)}" aria-pressed="${type===currentTool}">${glyph(type,direction)}<span>${esc(name)}</span></button>`;
    };
    const rotate=t('转向','Rotate');
    const tools=[button('select'),button('erase'),`<button id="rotate-brush" class="tool-button" title="${t('旋转所选材料 · R','Rotate the selected tile · R')}" aria-label="${rotate}">${glyph('rotate')}<span>${rotate}</span></button>`];
    if(probeAllowed)tools.push(button('probe'));
    const orderedMaterials=[...materials.filter(t=>!['source','sink'].includes(t)),...materials.filter(t=>['source','sink'].includes(t))];
    belt.innerHTML=`<div class="dock-group dock-tools" role="group" aria-labelledby="dock-tools-label"><div id="dock-tools-label" class="dock-label">${t('工具','Tools')}</div><div class="dock-items">${tools.join('')}</div></div><div class="dock-group" role="group" aria-labelledby="dock-materials-label"><div id="dock-materials-label" class="dock-label">${t('材料','Materials')}</div><div class="dock-items">${orderedMaterials.map(type=>button(type,brushDir)).join('')}</div></div>`;
    for(const b of belt.querySelectorAll('[data-tool]'))b.onclick=()=>actions.selectTool(b.dataset.tool);
    on('rotate-brush',actions.rotateBrush);
    if(focused&&repairMode){
      const replacement=focused.id?$(focused.id):belt.querySelector(`[data-tool="${focused.dataset.tool}"]`);
      replacement?.focus({preventScroll:true});
    }
    const brush=materialInfo(currentTool),sites=entry?.editable?.length;
    $('brush-info').textContent=mode==='investigation'?t(`${sites} 处可检修`,`Repair sites · ${sites}`)
      :brush?`${names[currentTool]||brush.name} · ${directions[brushDir]}`:'';
    const hint=$('build-hint');
    hint.hidden=!repairMode;
    hint.textContent=currentTool==='probe'?probeHint():mode==='campaign'&&entry.kind==='route'
      ?t('从 in 按住拖到 out · 转弯自动衔接','Drag from in to out. Bends connect as you draw.')
      :mode==='investigation'?t('虚线框内可以检修','Dashed outlines mark the repair sites.')
      :t('按住拖动铺轨 · 右键擦除','Drag Track · Right-click to erase');
  }
  function renderMetrics(){const {blueprint}=getState(),m=metrics(blueprint);$('area-metric').textContent=m.occupied??m.area;$('bounds-metric').textContent=`${m.width??blueprint.width}×${m.height??blueprint.height}`;}
  function renderInputs(){
    const {blueprint,experimentInputs,mode,referenceBlueprint,repairMode}=getState(),seeded=new Set((blueprint.seeds||[]).map(e=>e.port));
    const sources=blueprint.cells.filter(c=>c.type==='source'&&!seeded.has(c.label)&&!c.label.startsWith('_')).sort((a,b)=>a.y-b.y||a.x-b.x);
    $('input-controls').closest('.experiment-inputs').hidden=mode==='sketch'&&!sources.length;
    $('input-controls').innerHTML=sources.map((c,i)=>{
      const index=experimentInputs.findIndex(e=>e.port===c.label),event=experimentInputs[index],v=event?.value??1;
      const port=esc(c.label);
      return `<div class="signal-input ${v===0?'zero-input':''}" ${i>=4?'hidden':''}>
        <label><span title="${port}">${port} <small>${event?`T${event.at}`:t('新滴','New drop')}</small></span>
        <input type="number" min="0" step="1" inputmode="numeric" data-port="${port}" data-live-input="${index}" value="${v}" aria-label="${t(`${port} 输入容量`,`${port} input charge`)}"></label>
        <div class="input-nudges"><button data-nudge="-1" data-port="${port}" data-event="${index}" aria-label="${t(`减少 ${port} 容量`,`Decrease ${port} charge`)}" ${v===0?'disabled':''}>−</button>
        <span aria-hidden="true">${t('可调','Adjust')}</span>
        <button data-nudge="1" data-port="${port}" data-event="${index}" aria-label="${t(`增加 ${port} 容量`,`Increase ${port} charge`)}">＋</button></div>
      </div>`;
    }).join('');
    for(const input of $('input-controls').querySelectorAll('input'))input.onchange=()=>actions.changeInput(input.dataset.port,+input.dataset.liveInput,input.value);
    for(const button of $('input-controls').querySelectorAll('[data-nudge]'))button.onclick=()=>{const input=button.closest('.signal-input').querySelector('input'),value=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(input.value)+Number(button.dataset.nudge)));actions.changeInput(button.dataset.port,+button.dataset.event,String(value));};
    $('input-note').hidden=sources.length<=4;$('inject').disabled=!sources.length;$('inject').hidden=mode==='investigation'||mode==='campaign'||Boolean(referenceBlueprint)||mode==='master'&&repairMode;
    const remaining=sources.length-4;
    $('input-note').textContent=remaining>0?t(`其余 ${remaining} 个入口见完整时序。`,
      `See the full schedule for ${remaining} more ${remaining===1?'inlet':'inlets'}.`):'';
  }
  function renderMission(){
    const {mode,entry}=getState(),box=$('mission-box');box.hidden=mode!=='campaign';if(mode!=='campaign')return;
    const m=metrics(actions.getBlueprint(entry.solutionFile)),baseline=entry.referenceMetrics||entry.baseline||{};
    const tiles=m.occupied??m.area,cycles=baseline.cycles;
    box.innerHTML=`<details class="reference-details"><summary>${t('参考与重置','Reference &amp; Reset')}</summary>
      <div class="baseline">${t(`参考 ${tiles} 格`,`Reference · ${tiles} tiles`)}${cycles!=null?t(` / ${cycles} 拍`,` / ${cycles} ticks`):''}</div>
      <button id="show-reference">${t('研读参考解','Study Solution')}</button><button id="restart-level">${t('重置关卡','Reset Level')}</button></details>`;
    on('show-reference',()=>actions.loadEntry('campaign',entry,{reference:true,fresh:true}));on('restart-level',actions.restartLevel);
  }
  function renderCase(){
    const {mode,entry,caseProgress}=getState(),box=$('case-dossier');box.hidden=mode!=='investigation';if(mode!=='investigation')return;
    const p=caseProgress[entry.id]||{};
    box.innerHTML=`<details class="investigation-details"><summary>${t('调查札记','Case Notes')}</summary>
      <p class="case-brief">${esc(entryText(entry,'brief'))}</p><div class="case-actions">
      <button id="case-hint">${t('查看线索','Read Hint')}</button>
      <button id="case-reference">${t('研读参考','Study Reference')}</button>
      <button id="case-restart">${t('恢复结构','Restore Machine')}</button></div></details>
      ${p.solved?`<span class="case-complete">${t('调查已完成','Case Closed')}</span>`:''}`;
    on('case-hint',actions.showCaseHint);on('case-reference',actions.showCaseReference);on('case-restart',actions.restartCase);renderStage();
  }
  function renderStage(){
    const s=getState(),{mode,entry,caseProgress,repairMode,modified,inputsDirty,lastComparison,verifying}=s;
    let stage='observe',label=t('重演对照','Replay'),caption=t('调一调输入，再观察同一台机器。','Change an input and watch the same machine again.');
    if(mode==='investigation'){
      const p=caseProgress[entry.id]||{};
      if(p.solved&&!modified&&!inputsDirty){
        stage='solved';
        label=CASES.indexOf(entry)<CASES.length-1?t('下一份档案','Next Case'):t('保存标本','Save Specimen');
        caption=p.studied?t('参考研读完成','Reference study complete.'):t('证词与修复均已验证。','Witness and repair verified.');
      }else if(repairMode){
        stage=modified?'verify':'repair';label=t('验证修复','Verify Repair');
        caption=entryText(entry,'repairGoal');
      }else if(lastComparison?.first&&!inputsDirty){
        stage='divergence';label=t('进入检修','Start Repair');
        const tick=lastComparison.first.tick;
        caption=t(`回看 T${tick} 的首次分歧。`,`Trace the first difference at T${tick}.`);
      }else{
        stage=inputsDirty?'replay':'observe';
        caption=inputsDirty?t('条件已改变。重演，听机器回答。','Inputs changed. Replay to hear what the machines say.')
          :lastComparison?.equal?t('这一次，两份证词相同。','Both machines agree on this run.')
          :t('两台机器接受同样的输入。','Both machines receive the same inputs.');
      }
    }else if(mode==='campaign'){stage='verify';label=t('检验线路','Check Route');caption='';}
    else if(mode==='sketch'){caption=t('铺轨与放置，接入一滴。','Lay Track, place tiles and send in a drop.');}
    else{
      stage=modified||repairMode?'verify':'observe';label=t('验算蓝图','Check Grid');
      caption=repairMode?t('每次修改都可以重新验算。','Verify the machine after any edit.')
        :t('点击节点理解它，或改变一份输入。','Click a tile to inspect it or change an input.');
    }
    if(s.introActive)caption=t('慢速观察中 · 点击或编辑即可接管。','Playing slowly. Click to take control.');
    const primary=$('primary-action');
    primary.hidden=mode==='master'&&stage==='observe'||mode==='sketch'&&!s.referenceBlueprint;
    const actionLabel=verifying?t('正在检验…','Checking…'):label;
    if(primary.textContent!==actionLabel)primary.textContent=actionLabel;
    primary.disabled=verifying;
    primary.dataset.action=stage;
    $('play').disabled=verifying;
    $('stage-caption').textContent=caption;$('stage-caption').title=caption;
    $('repair-toggle').textContent=repairMode?t('结束检修','Finish Editing'):mode==='master'?t('编辑蓝图','Edit Blueprint'):t('检修','Repair');
    $('repair-toggle').hidden=mode==='campaign'||mode==='sketch'||stage==='divergence';
    $('studio-progress').innerHTML=mode==='investigation'?`<span class="${['observe','replay'].includes(stage)?'current':'done'}">${t('观察','Observe')}</span><span class="${stage==='divergence'?'current':caseProgress[entry.id]?.witness?'done':''}">${t('追溯','Trace')}</span><span class="${['repair','verify'].includes(stage)?'current':stage==='solved'?'done':''}">${t('检修','Repair')}</span>`
      :`<span>${mode==='campaign'?t('六关启蒙','Campaign'):mode==='master'?t('大师图鉴','Masterworks'):t('空白台','Open Lab')}</span>`;
    $('schedule-summary').hidden=mode==='sketch'||mode==='investigation'||mode==='master'&&repairMode;$('inject').hidden=mode==='investigation'||mode==='campaign'||Boolean(s.referenceBlueprint)||mode==='master'&&repairMode;$('stage-caption').hidden=mode==='master'&&repairMode;
    $('studio-progress').hidden=mode!=='investigation';$('stage-caption').closest('.primary-loop').hidden=mode==='campaign'||mode==='sketch';$('studio-progress').closest('.stage-footer').hidden=mode==='campaign'||mode==='sketch';
    document.body.dataset.stage=stage;document.body.dataset.editing=String(repairMode);return stage;
  }
  function renderExperimentSummary(){
    const s=getState(),{experimentInputs,referenceBlueprint,comparisonRule,showComparison,mode,lastComparison,recordThrough}=s;
    $('schedule-summary').hidden=mode==='sketch'||mode==='investigation';
    const last=Math.max(0,...experimentInputs.map(e=>e.at)),count=experimentInputs.length;
    $('schedule-summary').innerHTML=count?`<span>${t(`${count} 滴`,`${count} ${count===1?'drop':'drops'}`)} · T0–${last}</span><span>${comparisonRule.timing==='exact'?t('值与时刻','Charge &amp; tick'):t('值与顺序','Charge &amp; order')}</span>`
      :`<span>${t('初始种子 · 闭环','Seeded loop')}</span>`;
    const paired=Boolean(referenceBlueprint&&showComparison);
    document.querySelector('.experiment-bar').hidden=mode==='campaign'&&!referenceBlueprint;
    document.querySelector('.branch-a').hidden=!paired;
    $('reference-legend').hidden=!paired;
    $('compare-toggle').hidden=!referenceBlueprint;
    $('compare-toggle').classList.toggle('active',paired);
    $('compare-toggle').setAttribute('aria-pressed',String(paired));
    $('pin-reference').textContent=referenceBlueprint?t('重新固定 B','Replace B'):t('固定为 B','Pin as B');
    $('pin-reference').disabled=mode==='investigation';
    const comparison=paired?lastComparison:null;
    let comparisonLabel=t('点击刻点回看','Click a mark to rewind');
    if(comparison){
      if(comparison.blocked)comparisonLabel=t('有执行错误','Run stopped with a fault');
      else if(comparison.pending)comparisonLabel=t('信号仍在途中','Signals still in flight');
      else if(comparison.equal)comparisonLabel=t(`T${recordThrough} · 当前实验一致`,`T${recordThrough} · Outputs agree`);
      else comparisonLabel=t(`首次分歧 · T${comparison.first.tick}`,`First divergence · T${comparison.first.tick}`);
    }else if(paired)comparisonLabel=t('拖动菱形，改变到达时刻','Drag diamonds to reschedule inputs');
    $('comparison-label').textContent=comparisonLabel;
    $('comparison-label').classList.toggle('has-divergence',Boolean(comparison?.first));
    $('jump-divergence').hidden=!paired;
    $('jump-divergence').disabled=!comparison?.first;
    $('timeline').setAttribute('aria-label',t(`输入与${paired?'双轨':''}输出时序。拖动菱形调整注入周期，点击输出刻点查看来处。`,
      `Inputs and ${paired?'paired ':''}outputs. Drag diamonds to reschedule input drops. Click an output mark to trace it.`));
    renderStage();
  }
  function renderSelection(){
    const s=getState(),{blueprint,selected,repairMode,mode,entry,probes}=s,c=selected&&blueprint.cells.find(c=>c.x===selected.x&&c.y===selected.y);
    $('selection-position').textContent=selected?`${selected.x}, ${selected.y}`:'—';
    const visible=Boolean(c);$('cell-inspector').hidden=!visible;document.body.dataset.inspecting=String(visible);
    if(!c){$('selection').innerHTML='';return;}
    const info=materialInfo(c.type),isLocked=actions.locked(c.x,c.y);
    const canRepair=mode==='investigation'&&(entry.editable||[]).some(p=>p.x===c.x&&p.y===c.y);
    const disabled=isLocked?'disabled':'';
    const rotateRow=repairMode?`<div class="property-row"><span>${isLocked?t('方向固定','Fixed direction'):t('方向','Direction')}</span>
      <div class="rotation-buttons">${directions.map((v,i)=>`<button data-dir="${i}" class="${(c.dir??0)===i?'active':''}" ${disabled}>${v}</button>`).join('')}</div></div>`:'';
    const paramLabel=c.type==='sieve'?t('容积','Capacity'):c.type==='delay'?t('额外周期','Extra ticks'):t('固定容量','Fixed charge');
    const parameter=['sieve','delay','stamp'].includes(c.type)?`<label class="property-row"><span>${paramLabel}</span>
      <input id="tile-param" type="number" min="${c.type==='sieve'?2:c.type==='delay'?1:0}" step="1" value="${c.p??(c.type==='sieve'?2:1)}" ${disabled}>
      <button id="apply-tile-param" ${disabled}>${t('应用','Apply')}</button></label>`:'';
    const port=repairMode&&['source','sink'].includes(c.type)?`<label class="property-row"><span>${t('端口','Port')}</span>
      <input id="tile-label" value="${esc(c.label)}" ${disabled}></label>`:'';
    let repair='';
    if(canRepair&&repairMode){
      const replacements=entry.allowed.map(type=>{
        const {name,rule}=materialInfo(type);
        return `<button data-replace="${type}" title="${esc(rule)}" aria-label="${esc(t(`替换为${name}`,`Replace with ${name}`))}" class="${c.type===type?'active':''}">
          ${glyph(type,c.dir??0)}<small>${esc(name)}</small></button>`;
      }).join('');
      repair=`<div class="material-replacement"><span>${t('换一块材料','Replace material')}</span><div>${replacements}</div></div>`;
    }else if(canRepair)repair=`<button id="repair-selected" class="wide-button">${t('检修这个房间','Repair This Tile')}</button>`;
    const probeActive=probes.some(p=>p.x===c.x&&p.y===c.y);
    const probe=canUseProbe(mode,entry)?`<button class="probe-button" id="probe-selected" title="${probeHint()}">
      ${probeActive?t('移除探针','Remove Probe'):t('＋ 此处时序探针','＋ Add Probe')}</button>`:'';
    $('selection').innerHTML=`<div class="selection-header"><span class="selection-glyph">${glyph(c.type,c.dir??0)}</span><div><strong>${info.name}</strong><small>${info.en}</small></div></div>
      <p class="node-plain">${esc(info.hint.split(' · ').slice(1).join(' · '))}</p>
      <details class="material-rule"><summary>${t('完整规则','Full Rule')}</summary><p class="selection-rule">${info.rule}</p></details>
      ${rotateRow}${parameter}${port}
      <details class="node-details"><summary>${t('方向与队列','Directions &amp; Queues')}</summary><div class="queue-grid" id="queues"></div></details>
      ${repair}${probe}`;
    for(const b of $('selection').querySelectorAll('[data-dir]'))b.onclick=()=>actions.editCell(c,{dir:+b.dataset.dir});
    if($('tile-param')){const commit=()=>{const input=$('tile-param'),n=Number(input.value),min=c.type==='sieve'?2:c.type==='delay'?1:0,max=c.type==='delay'?999999999:Number.MAX_SAFE_INTEGER;if(!input.value.trim()||!Number.isSafeInteger(n)||n<min||n>max){actions.notify(t('参数超出有效整数范围。','Enter a whole number in the allowed range.'));renderSelection();return;}if(n!==c.p)actions.editCell(c,{p:n});};$('tile-param').onchange=commit;$('tile-param').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}};on('apply-tile-param',commit);}
    if($('tile-label'))$('tile-label').onchange=e=>actions.renamePort(c,e.target.value.trim());
    if(c.type==='source'&&repairMode){
      const seed=(blueprint.seeds||[]).find(e=>e.port===c.label),box=document.createElement('details');
      box.className='seed-options';
      box.innerHTML=`<summary>${t('初始种子','Initial Seed')}${seed?t(' · 已设置',' · Set'):''}</summary>
        <label class="property-row"><span>${t('复位时注入','Schedule on reset')}</span><input id="seed-enabled" type="checkbox" ${seed?'checked':''} ${disabled}></label>
        ${seed?`<label class="property-row"><span>${t('容量','Charge')}</span><input id="seed-value" type="number" min="0" value="${seed.value}" ${disabled}></label>
          <label class="property-row"><span>${t('周期','Tick')}</span><input id="seed-at" type="number" min="0" value="${seed.at??0}" ${disabled}></label>`:''}`;
      $('selection').append(box);
      $('seed-enabled').onchange=e=>actions.setSeed(c,e.target.checked?{port:c.label,value:1,at:0}:null);
      if(seed)for(const[id,prop]of[['seed-value','value'],['seed-at','at']])$(id).onchange=e=>{
        const n=Number(e.target.value);
        if(!Number.isSafeInteger(n)||n<0||(prop==='at'&&n>1e9)){
          actions.notify(t('种子参数无效。','Enter a nonnegative whole number in the supported range.'));
          renderSelection();return;
        }
        actions.setSeed(c,{...seed,[prop]:n});
      };
    }
    for(const b of $('selection').querySelectorAll('[data-replace]'))b.onclick=()=>actions.replaceCell(c,b.dataset.replace);
    on('probe-selected',()=>actions.toggleProbe(c.x,c.y));on('repair-selected',actions.enterRepair);updateQueues();actions.positionInspector();
  }
  function updateQueues(){const {selected,blueprint,engine,evidence,referenceEngine}=getState(),c=selected&&blueprint.cells.find(c=>c.x===selected.x&&c.y===selected.y);if(!c||!$('queues')||!engine)return;const q=(evidence?.branch==='b'&&referenceEngine?referenceEngine:engine).inspect(c.x,c.y);if(!q)return;$('queues').innerHTML=q.queues.map((a,i)=>`<div><span>${['E','S','W','N'][i]}</span><b>${a.length?a.slice(0,4).join('·')+(a.length>4?'…':''):'—'}</b></div>`).join('')+(q.pending.length?`<div class="pending-queue">${t('待抵达 / 释放','Scheduled arrivals / releases')} <b>${q.pending.length}</b></div>`:'');}
  function renderDivergence(evidence){
    const comparison=evidence?.comparison, reading=$('divergence-reading');
    reading.hidden=!comparison;
    $('jump-divergence').setAttribute('aria-expanded',String(Boolean(comparison)));
    if(!comparison)return;
    reading.dataset.branch=evidence.branch;
    const port=$('divergence-port');
    port.textContent=comparison.port;
    port.title=comparison.port;
    $('divergence-ordinal').textContent=`#${comparison.index+1}`;
    $('divergence-ordinal').title=t(`该端口第 ${comparison.index+1} 滴`,`Drop ${comparison.index+1} at this port`);
    for(const [branch,output] of [['a',comparison.left],['b',comparison.right]]){
      const button=$(`divergence-${branch}`), side=branch.toUpperCase();
      const timing=output?`T${output.tick}`:t('无抵达','No arrival');
      button.querySelector('small').textContent=timing;
      button.querySelector('strong').textContent=output?.value??'—';
      button.disabled=!output;
      button.setAttribute('aria-pressed',String(evidence.branch===branch));
      button.setAttribute('aria-label',output?t(`追溯 ${side} · ${comparison.port} = ${output.value} · ${timing}`,`Trace ${side} · ${comparison.port} = ${output.value} · ${timing}`):`${side} · ${timing}`);
    }
    const operation=evidence.operation,button=$('divergence-operation');
    button.disabled=!operation;
    let label=t('出口已记录','Output recorded'), value=t('暂无上游记录','No upstream event in the log');
    if(operation){
      const {event,inputs}=operation;
      label=`T${event.tick} · ${materialInfo(event.type).name}`;
      value=event.type==='fuse'&&inputs.length===2&&inputs.every(Number.isSafeInteger)?`${inputs.join(' + ')} → ${event.value}`:`${t('格','Cell')} ${event.x},${event.y} · ${event.value}`;
    }
    if(!evidence.complete)label+=` · ${t('部分记录','Partial trace')}`;
    $('divergence-operation-label').textContent=label;
    $('divergence-operation-value').textContent=value;
    button.title=operation?t(`定位格 ${operation.event.x},${operation.event.y}`,`Locate cell ${operation.event.x},${operation.event.y}`):'';
    const events=$('divergence-events');
    events.disabled=!evidence.events.length;
    events.setAttribute('aria-label',t(`查看 ${evidence.branch.toUpperCase()} 的事件记录`,`Recorded events for ${evidence.branch.toUpperCase()}`));
  }
  function renderEvidence(){
    const {mode,evidence,referenceBlueprint,showComparison}=getState(),box=$('evidence-panel');
    renderDivergence(evidence);
    box.hidden=!evidence||Boolean(evidence.comparison);
    if(box.hidden)return;
    const ev=evidence.output,prefix=referenceBlueprint&&showComparison?`${evidence.branch.toUpperCase()} · `:'';
    const route=mode==='campaign'?t('青灰行迹记录这滴的来处。','The slate-blue trace follows this drop back to its source.')
      :t('朱红线路记录这滴的来处。','The red trace follows this drop back to its source.');
    const count=evidence.events.length;
    box.innerHTML=`<div class="evidence-caption"><b>${prefix}${esc(ev.port)} = ${ev.value}</b><button id="clear-evidence" class="text-button">${t('收起','Hide')}</button></div>
      <p>${route}${evidence.complete?'':t('较早的记录已超出保留窗口。',' Earlier events are outside the retained window.')}</p>
      <button id="evidence-details" class="text-button">${t(`${count} 条真实事件 ↗`,`${count} Recorded ${count===1?'Event':'Events'} ↗`)}</button>`;
    on('clear-evidence',actions.clearEvidence);on('evidence-details',actions.showEvidenceDetails);
  }
  return {mount,renderInputDisclosure,renderTrial,renderCatalog,renderToolbelt,renderMetrics,renderInputs,renderMission,renderCase,renderStage,renderExperimentSummary,renderSelection,updateQueues,renderEvidence};
}
