/** Modal presentation and local form drafts. Machine mutations are explicit controller actions. */
import { TYPES, encodeBlueprint, decodeBlueprint, validateBlueprint } from '../engine.mjs';
import { encodeSpecimen } from '../chronicle.mjs';
import { buildRepairSpecimen } from './evidence.mjs';
import { findWitness } from '../investigations.mjs';
import { materialInfo, glyph } from './materials.mjs';
import { escapeHTML } from './panels.mjs';
import { t, isEnglish, entryText, errorText } from './locale.mjs';

const $ = id => document.getElementById(id);
const copy = value => JSON.parse(JSON.stringify(value));
// Localize diagnostics for display. Downloaded reports keep the verifier's data.
function reportText(value) {
  const view = (item, key = '') => {
    if (typeof item === 'string') return ['', 'message', 'test', 'reason', 'faults'].includes(key) ? errorText(item) : item;
    if (Array.isArray(item)) return item.map(v => view(v, key));
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([k,v]) => [k, view(v,k)]));
    return item;
  };
  return typeof value === 'string' ? errorText(value) : JSON.stringify(isEnglish() ? view(value) : value,null,2);
}

export function createDialogs(getState, actions) {
  const {openModal,closeModal,notify,getBlueprint}=actions;
  let searching=false;
  function download(name,content,mime) {
    const url=URL.createObjectURL(new Blob([content],{type:mime}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function showGuide(){openModal('RILL / FIELD MANUAL',t(`<h2>程序是一片可以触摸的地形。</h2><p>RILL 的每个信号都是一滴带有非负整数容量的液滴。放置、旋转、连接这些几何元件，让它们在空间中运行。格子里没有文本指令；数字只设置容积、延时或固定载荷。</p><h3>先画出第一条路</h3><p>首屏已选中导轨。从标着 in 的入口按住鼠标，拖向 out 出口；拐角和箭头会自动接好。首关虚线只提示第一笔，开始铺轨后淡出。右键拖动擦除，固定端口会保留。用右下「▶ 试跑」看珠滴怎样走。断口会标在网格上。抵达后点出口读数，青灰线就会显示这滴的真实来处。点「检验线路」验题，通过后可以直接进入下一关。</p><h3>再进入一份调查</h3><p>进入「迟到的证词」时，机器会以 8 Hz 真实运行一遍；点击或编辑即可接管。调节输入槽，或点击「时序」改变一滴的容量或到达时间；「重演对照」会用相同输入运行手中机器 A 与行为对照 B。点击「首次分歧」并列查看两路输出与抵达拍数。点 A 或 B 切换画布行迹，点「记录 ↗」查看该路的实际事件。底部滑块与逗号键可以回溯。只有找到可信反例并通过修复测试，档案才会完成。</p><p>建筑虚线框圈出可介入位置，其余结构是锁定的蚀刻线。进入「检修」后，在元件旁替换材料或修改参数。调查提示与有限反例搜索只在请求时开放；载入参考会标记为研读。</p><h3>把实验留下</h3><p>「固定对照」保留当前机器，之后的修改都可与它用相同输入比较。「标本」导出 RILLX1：两张蓝图、输入安排、观察窗口、回看位置与札记。「导入」接受标本与原有 RILL1 蓝图；标本重新执行，不携带可冒充结果的缓存。</p><h3>从一滴开始</h3><ol><li>打开「大师图鉴」，机器会慢速运行已装载的样例；用「单步」看一滴如何跨过一格。</li><li>悬停元件先读一句物理含义；点击后可以展开方向与等待队列。按 <code>R</code> 旋转；在元件旁的浮标修改容积或延时。</li><li>选择「导轨」后拖动铺线；按住 Alt 或鼠标中键拖动平移。建造时滚轮、R 键或「转向」按钮旋转画笔，Ctrl + 滚轮或双指缩放，<code>F</code> 看全景。</li><li>从启蒙 03 起可选择探针，点击格子，在时间轴读出实际发射或收集的数值。再次点击该格可移除探针。热力图显示该格实际执行的次数。</li><li>进入「六关启蒙」，连接固定端口，再点击「检验线路」。每关都可以查看亲自跑通的参考解。</li></ol><h3>一个时钟，十二种局部关系</h3><p>方向以元件的朝向为基准：后方是主入口，左侧是第二入口，前方与右侧是出口。会合严格等待 FIFO 队首。<b>容量为 0 的液滴仍然会移动；没有液滴代表尚未收到输入。</b></p><div class="manual-grid">${TYPES.map(type=>`<div class="manual-tile">${glyph(type)}<div><b>${materialInfo(type).name} <span class="muted">${materialInfo(type).en}</span></b><p>${materialInfo(type).rule}</p></div></div>`).join('')}</div><h3>可审查的边界</h3><p>这是一套发明的离散动力学。回声片和定量泉是主动元件，因此不宣称整体满足流体质量守恒。所有线路由相邻格构成，信号不会穿越隐藏链接。五台机器的算法全部由格子组合出来。</p><p>第五台展示可编译的有限状态转换；固定有限网格的实现没有被宣称为图灵完备。验证报告在源码包中，<code>npm test</code> 与 <code>npm run verify</code> 可独立复跑。</p><h3>运行声音</h3><p>入口、合流、相消和释放发出器物声。绑定收集器或探针，可以把实际抵达听成五声音阶。右上音符按钮可立即静音，浏览器在首次交互后才启用声音。</p><h3>比较与观察窗</h3><p>固定 B 后，可以逐项勾选数值、抵达时刻和来源谱系。两滴的值相同时，根发射序号仍可能不同。点「首次分歧」分别追溯两路。在 Chronograph 的「观察至 T」里输入终点，就会重新比较该游标之前的事件。两条视窗滑块只改变图上显示的范围。</p><p>空白台的「打包标本」保存 A、B、比较合同、终点和声部映射。可给实验起名并附上札记。</p><h3>键盘</h3><p><code>Space</code> 运行/暂停 · <code>.</code> 单步 · <code>,</code> 后退 · <code>R</code> 旋转 · <code>F</code> 全景 · <code>H</code> 热力 · <code>Delete</code> 删除选中格 · <code>Ctrl/Cmd Z</code> 撤销 · <code>Ctrl/Cmd Shift Z</code> 重做。网格获得焦点后可用方向键移动格子焦点，<code>Enter</code> 放置所选元件。</p><p class="quiet-note">蓝图编辑自动保存在当前浏览器；「导出」可生成独立紧凑码和 JSON。离线文件无需网络。桌面宽屏最适合编辑大型机器，触屏也支持检视、铺线和缩放。</p>`,`<h2>A program is a landscape you can touch.</h2><p>Every RILL signal is a droplet carrying a nonnegative integer charge. Place, rotate and connect geometric materials to make them run in space. Cells contain no text instructions; numbers set only capacity, delay or a fixed charge.</p><h3>Draw your first path</h3><p>Track is selected on arrival. Drag from the inlet marked in toward the outlet marked out; corners and arrows connect automatically. The first lesson’s dashed line guides the first stroke, then fades as you build. Right-drag to erase; fixed ports remain. Use ▶ Try run at the lower right to watch the droplets. Breaks appear on the grid. After arrival, click an outlet reading to trace that droplet’s real origins. Check route tests your solution and lets you continue to the next lesson.</p><h3>Open an investigation</h3><p>When you enter Late Testimony, the machine makes a real run at 8 Hz; click or edit to take over. Adjust the inlet controls or open Schedule to change a droplet’s charge or arrival time. Replay comparison runs your machine A and the behavioral reference B with identical inputs. Click First divergence to see both output values and arrival ticks. Select A or B to switch the trace on the grid, then choose Events ↗ to see that branch’s recorded events. Use the bottom slider or comma key to rewind. The case is complete only after you find a trusted counterexample and pass the repair tests.</p><p>Dashed architectural frames mark the cells you may change; the remaining etched structure is locked. Enter Repair to replace a material or adjust its parameters beside the cell. Hints and bounded counterexample search open only on request. Loading the reference marks completion as a reference study.</p><h3>Keep the experiment</h3><p>Pin reference keeps the current machine so later edits can be compared against it with identical inputs. Specimens exports RILLX1: two blueprints, an input schedule, observation horizon, playback position and notes. Import accepts specimens and existing RILL1 blueprints. Specimens execute again; they carry no cached results that could stand in for evidence.</p><h3>Begin with one droplet</h3><ol><li>Open Masterworks to watch the loaded example run slowly. Use Step to see a droplet cross one cell.</li><li>Hover over a material for its physical meaning; click to inspect directions and waiting queues. Press <code>R</code> to rotate; use the nearby cell controls to change capacity or delay.</li><li>Select Track and drag to lay a path. Hold Alt or the middle mouse button to pan. While building, rotate the brush with the wheel, R or Rotate; use Ctrl + wheel or pinch to zoom, and <code>F</code> to fit the whole machine.</li><li>From lesson 03 onward, select a probe and click a cell to read its actual emissions or collections on the timeline. Click again to remove it. The heatmap shows how often each cell actually executed.</li><li>Enter Six First Steps, connect the fixed ports, then choose Check route. Each lesson offers a reference solution that has been run and checked.</li></ol><h3>One clock, twelve local relationships</h3><p>Directions are relative to the material: rear is the main inlet, left is the second inlet, and front and right are outlets. Rendezvous operations wait strictly for the FIFO queue heads. <b>A droplet with zero charge still moves. No droplet means no input has arrived.</b></p><div class="manual-grid">${TYPES.map(type=>`<div class="manual-tile">${glyph(type)}<div><b>${materialInfo(type).name}</b><p>${materialInfo(type).rule}</p></div></div>`).join('')}</div><h3>Limits you can inspect</h3><p>These are invented discrete dynamics. Echo and Spring are active materials, so the system makes no claim of global fluid mass conservation. Every route follows adjacent cells, with no hidden signal links. All five machines implement their algorithms through cell arrangements.</p><p>The fifth machine demonstrates compilable finite-state transitions. This fixed finite grid is not claimed to be Turing complete. Verification reports are in the source package; <code>npm test</code> and <code>npm run verify</code> can be rerun independently.</p><h3>Sound during execution</h3><p>Sources, fuses, clashes and releases have material sounds. Bind a collector or probe to hear actual arrivals as pentatonic notes. Use the sound button at the upper right to mute immediately. Browser audio becomes available after your first interaction.</p><h3>Comparison and observation</h3><p>Pin B and choose which dimensions to compare: charge, arrival tick and source lineage. Two equal charges may come from different emissions. Choose First divergence to trace each branch. Enter an observation horizon in Observe to T to compare the events before that cursor. The view sliders adjust the visible timeline.</p><p>In Open Lab, Pack specimen saves A, B, the contract, the horizon and voice mappings. Give the experiment a title and add a note for its next reader.</p><h3>Keyboard</h3><p><code>Space</code> Run/pause · <code>.</code> Step · <code>,</code> Back · <code>R</code> Rotate · <code>F</code> Fit view · <code>H</code> Heatmap · <code>Delete</code> Delete selected cell · <code>Ctrl/Cmd Z</code> Undo · <code>Ctrl/Cmd Shift Z</code> Redo. With the grid focused, arrow keys move cell focus; <code>Enter</code> places the selected material.</p><p class="quiet-note">Blueprint edits save automatically in this browser. Export creates a portable compact code or JSON file. The offline file needs no network. A wide desktop screen suits large machines best; touch also supports inspection, path drawing and zoom.</p>`));}


  // Second Life: the same executed experiment is a puzzle, a debugging tool and a portable object.

  function showTrace(){const {engine}=getState();const rows=engine.outputs.filter(e=>!e.port.startsWith('_'));openModal('CHRONOGRAPH / EXACT ARRIVALS',`<h2>${t("信号留下的时间。","The time a signal leaves behind.")}</h2><p>${t("显示最近 ","Showing the latest ")}${Math.min(200,rows.length)}${t(" 条输出；CSV 包含本次运行全部输出（包括排流口）。"," outputs. The CSV includes every output from this run, including drains.")}</p><div class="modal-actions"><button id="download-trace">${t("下载时序 CSV","Download trace CSV")}</button></div><details class="runtime-measurement"><summary>${t("运行测量与保留范围","Runtime measurements and retention")}</summary><button id="refresh-runtime">${t("刷新只读测量","Refresh measurements")}</button><pre id="runtime-report">${escapeHTML(reportText(actions.runtimeReport()))}</pre></details><table class="trace-data"><thead><tr><th>TICK</th><th>PORT</th><th>CHARGE</th></tr></thead><tbody>${rows.slice(-200).map(e=>`<tr><td>${e.tick}</td><td>${escapeHTML(e.port)}</td><td>${e.value}</td></tr>`).join('')}</tbody></table>`);$('refresh-runtime').onclick=()=>{$('runtime-report').textContent=reportText(actions.runtimeReport());};$('download-trace').onclick=()=>download('rill-trace.csv','tick,port,value\n'+getState().engine.outputs.map(e=>`${e.tick},"${e.port.replace(/"/g,'""')}",${e.value}`).join('\n'),'text/csv');}

  function showTransfer(importing=false){
    const {blueprint}=getState();
    openModal(importing?'BLUEPRINT / IMPORT':'BLUEPRINT / EXPORT',`<h2>${importing?t('把一台机器带进来。',"Bring a machine inside."):t('把空间折叠成一行。',"Fold a space into one line.")}</h2><p>${importing?t('粘贴 RILL1 蓝图、RILLX1 实验标本，或它们的 JSON。标本在自由实验台重新执行；蓝图仍由当前关卡验收。',"Paste a RILL1 blueprint, a RILLX1 experiment specimen, or either JSON format. Specimens run again at the free workbench; blueprints remain subject to the current lesson’s checks."):t('这段紧凑码保留格子、方向、容量和初始种子。无需任何服务即可还原。',"This compact code preserves cells, directions, charges and initial seeds. Restore it without any service.")}</p><textarea id="blueprint-code" spellcheck="false" aria-label="${t("蓝图紧凑码","Blueprint compact code")}">${importing?'':escapeHTML(encodeBlueprint(blueprint))}</textarea><div class="modal-actions">${importing?t('<button id="do-import">载入蓝图</button><button id="choose-file">选择蓝图或标本文件</button><input type="file" id="blueprint-file" accept=".json,.rill,.txt" hidden>',"<button id=\"do-import\">Load blueprint</button><button id=\"choose-file\">Choose blueprint or specimen file</button><input type=\"file\" id=\"blueprint-file\" accept=\".json,.rill,.txt\" hidden>"):t('<button id="copy-code">复制紧凑码</button><button id="download-json">下载 JSON</button>',"<button id=\"copy-code\">Copy compact code</button><button id=\"download-json\">Download JSON</button>")}</div>`);
    if(importing){const perform=text=>{try{if(text.trim().startsWith('RILLX1:')||(text.trim().startsWith('{')&&JSON.parse(text).format==='rill-experiment/1')){actions.acceptSpecimen(text);return;}const bp=text.trim().startsWith('{')?JSON.parse(text):decodeBlueprint(text.trim());validateBlueprint(bp);actions.importBlueprint(bp);}catch(e){notify(errorText(e.message));}};$('do-import').onclick=()=>perform($('blueprint-code').value);$('choose-file').onclick=()=>$('blueprint-file').click();$('blueprint-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>4e6){notify(t('蓝图文件超过 4 MB。',"The blueprint file exceeds 4 MB."));return;}perform(await f.text());};}
    else{$('copy-code').onclick=async()=>{try{await navigator.clipboard.writeText($('blueprint-code').value);notify(t('紧凑码已复制。',"Compact code copied."));}catch{$('blueprint-code').select();document.execCommand('copy');notify(t('紧凑码已选中，可复制。',"Compact code selected. You can copy it now."));}};$('download-json').onclick=()=>{const current=getState();download(`${current.entry?.id||'sketch'}.rill.json`,JSON.stringify(current.blueprint,null,2),'application/json');};}
  }

  function showSpecimenExport(){
    const {blueprint,referenceBlueprint,experimentInputs,comparisonRule,experimentTitle,experimentNote,engine,experimentHorizon,recordThrough,instrument}=getState();
    let specimen={format:'rill-experiment/1',blueprint:copy(blueprint),...(referenceBlueprint?{reference:copy(referenceBlueprint)}:{}),inputs:copy(experimentInputs),comparison:copy(comparisonRule),...(instrument?{instrument:copy(instrument)}:{}),title:experimentTitle||$('work-name').textContent,note:experimentNote,cursor:engine.tick,horizon:Math.max(experimentHorizon,engine.tick,recordThrough)};
    openModal('EXPERIMENT SPECIMEN / PORTABLE EVIDENCE',`<h2>${t("把这次发现也带走。","Take this discovery with you.")}</h2><p>${t("标本保存实际蓝图、已固定的对照、输入时序和比较规则。再次打开时重新执行。你可以写下猜想，或留一条线索给下一位调查者。","A specimen keeps the blueprint, any pinned reference, the input schedule and comparison rules. Reopen it to run the experiment again. Leave a hypothesis in your notes, or a clue for the next investigator.")}</p><label class="specimen-title">${t("标本名称","Specimen title")}<input id="specimen-title" aria-label="${t("标本名称","Specimen title")}" maxlength="120" value="${escapeHTML(specimen.title)}"></label><label class="specimen-note">${t("调查札记","Investigation notes")}<textarea id="specimen-note" aria-label="${t("标本注释","Specimen notes")}" maxlength="4000" placeholder="${t("我改变了什么，观察到了什么……","What I changed, what I observed…")}">${escapeHTML(experimentNote)}</textarea></label><p id="specimen-error" class="quiet-note" role="status" hidden></p><textarea id="specimen-code" readonly aria-label="${t("实验标本紧凑码","Experiment specimen compact code")}"></textarea><div class="modal-actions"><button id="copy-specimen">${t("复制标本","Copy specimen")}</button><button id="download-specimen">${t("下载标本 JSON","Download specimen JSON")}</button></div>`);
    const refresh=()=>{
      try{
        const next={...specimen,title:$('specimen-title').value||t('无题实验',"Untitled experiment"),note:$('specimen-note').value};
        const encoded=encodeSpecimen(next);
        specimen=next;actions.setMetadata(next.title,next.note);
        $('specimen-code').value=encoded;$('specimen-error').hidden=true;$('copy-specimen').disabled=false;$('download-specimen').disabled=false;return true;
      }catch(e){$('specimen-code').value='';$('specimen-error').textContent=errorText(e.message);$('specimen-error').hidden=false;$('copy-specimen').disabled=true;$('download-specimen').disabled=true;return false;}
    };
    $('specimen-note').oninput=refresh;$('specimen-title').oninput=refresh;
    $('copy-specimen').onclick=async()=>{if(!refresh())return;try{await navigator.clipboard.writeText($('specimen-code').value);notify(t('实验标本已复制。',"Experiment specimen copied."));}catch{$('specimen-code').select();notify(t('标本已选中，可复制。',"Specimen selected. You can copy it now."));}};
    $('download-specimen').onclick=()=>{if(!refresh())return;download(`rill-${getState().entry?.id||'experiment'}.experiment.json`,JSON.stringify(specimen,null,2),'application/json');};refresh();
  }

  function showSchedule(){
    const {blueprint,experimentInputs,experimentHorizon}=getState();
    const local=copy(experimentInputs),ports=blueprint.cells.filter(c=>c.type==='source').map(c=>c.label);
    const render=()=>{
      $('schedule-rows').innerHTML=local.map((e,i)=>`<div class="schedule-row" data-schedule="${i}"><span class="schedule-ordinal">${i+1}</span><select data-port-index="${i}" aria-label="${t("第 ","Droplet ")}${i+1}${t(" 滴入口"," inlet")}">${ports.map(p=>`<option ${p===e.port?'selected':''}>${escapeHTML(p)}</option>`).join('')}</select><label><span>${t("容量","Charge")}</span><input type="number" min="0" step="1" value="${e.value}" data-value-index="${i}" aria-label="${t("第 ","Droplet ")}${i+1}${t(" 滴容量"," charge")}"></label><label><span>TICK</span><input type="number" min="0" max="99999" step="1" value="${e.at}" data-time-index="${i}" aria-label="${t("第 ","Droplet ")}${i+1}${t(" 滴周期"," tick")}"></label><button data-remove-index="${i}" aria-label="${t("移除第 ","Remove droplet ")}${i+1}${t(" 滴","")}">×</button></div>`).join('')||t('<p>没有边界输入。机器仅由蓝图种子启动。</p>',"<p>No boundary inputs. Only the blueprint’s seeds start the machine.</p>");
      for(const el of $('schedule-rows').querySelectorAll('[data-port-index]'))el.onchange=()=>local[+el.dataset.portIndex].port=el.value;
      for(const el of $('schedule-rows').querySelectorAll('[data-value-index]'))el.oninput=()=>local[+el.dataset.valueIndex].value=Number(el.value);
      for(const el of $('schedule-rows').querySelectorAll('[data-time-index]'))el.oninput=()=>local[+el.dataset.timeIndex].at=Number(el.value);
      for(const el of $('schedule-rows').querySelectorAll('[data-remove-index]'))el.onclick=()=>{local.splice(+el.dataset.removeIndex,1);render();};
    };
    openModal('EXPERIMENT / INPUT SCORE',`<h2>${t("只改变一个条件。","Change just one condition.")}</h2><p>${t("每行是一滴真正的输入。相同入口、相同周期的多滴会依次排队；容量为零仍然存在。也可以直接拖动时序图上的菱形。","Each row is a real input droplet. Multiple droplets at the same inlet and tick queue in order; a zero charge still exists. You can also drag the diamonds on the timeline.")}</p><div id="schedule-rows"></div><div class="schedule-budget"><label>${t("观察到 T ","Observe through T ")}<input type="number" id="experiment-budget" min="1" max="100000" step="1" value="${experimentHorizon}"></label><button id="add-input" ${ports.length?'':'disabled'}>${t("增加一滴","Add a droplet")}</button></div><div class="modal-actions"><button id="apply-schedule">${t("应用并重演","Apply and replay")}</button><button id="save-schedule">${t("仅保存输入","Save inputs only")}</button></div>`);render();
    $('add-input').onclick=()=>{if(local.length>=256){notify(t('界面一次最多编辑 256 滴；较长流可从标本导入。',"The editor supports up to 256 droplets at once. Import a specimen for longer streams."));return;}local.push({port:ports[0],value:1,at:local.length?Math.max(...local.map(e=>e.at))+1:0});render();};
    const apply=run=>{try{const budget=Number($('experiment-budget').value);if(!Number.isSafeInteger(budget)||budget<1||budget>100000)throw Error(t('观察周期应为 1—100000 的整数。',"The observation horizon must be an integer from 1 to 100000."));actions.applySchedule(local,budget,run);}catch(e){notify(errorText(e.message));}};
    $('apply-schedule').onclick=()=>apply(true);$('save-schedule').onclick=()=>apply(false);
  }

  function showCaseHint(){
    const {mode,entry}=getState();
    if(mode!=='investigation')return;
    openModal('FIELD NOTES / A SMALL NUDGE',`<h2>${t("先让假说遇到证据。","Let a hypothesis meet the evidence.")}</h2><p>${escapeHTML(entryText(entry,'discovery'))}</p><p>${escapeHTML(entryText(entry,'hint'))}</p><div class="hypothesis-list">${(entryText(entry,'hypotheses')||[]).map(h=>`<button data-hypothesis="${escapeHTML(h.id)}">${escapeHTML(h.text)}</button>`).join('')}</div><p id="hypothesis-response" class="quiet-note">${t("可以先选一个解释，再用输入实验检验它。","Choose an explanation, then test it with an input experiment.")}</p><h3>${t("需要一个能重演的反例？","Need a counterexample you can replay?")}</h3><p>${t("搜索只覆盖本关声明的有限输入域。它会帮你寻找证据；修复仍由你完成。","Search covers only this case’s declared finite input domain. It helps you find evidence; the repair is yours to make.")}</p><div class="modal-actions"><button id="search-witness" ${searching?'disabled':''}>${t("在有限域中寻找","Search the finite domain")}</button></div><div id="witness-search-result"></div>`);
    for(const b of $('modal-content').querySelectorAll('[data-hypothesis]'))b.onclick=()=>{$('hypothesis-response').textContent=b.dataset.hypothesis===entry.answer?t('这个解释与本关的异常机制相符。再用一次实际实验支持它。',"This explanation matches the fault mechanism. Support it with an actual experiment."):t('这个解释尚不能说明全部现象。保留数值或时间中的一个，只改变另一个再试。',"This explanation does not yet account for every observation. Hold either values or timing fixed, change only the other, and try again.");};
    $('search-witness').onclick=async()=>{
      if(searching)return;searching=true;const target=entry;$('search-witness').disabled=true;$('search-witness').textContent=t('正在执行候选实验…',"Running candidate experiments…");
      try{await new Promise(r=>setTimeout(r,30));const result=await findWitness(target.id,getBlueprint(target.file),getBlueprint(target.referenceFile));const inputs=result.inputs||result.witness||result.events;
        if(!$('witness-search-result')||getState().entry?.id!==target.id)return;
        if(!result.found||!Array.isArray(inputs)){$('witness-search-result').innerHTML=t('<p>在声明域内没有找到分歧。这不代表任意输入都相同。</p>',"<p>No divergence found in the declared domain. This does not establish equivalence for every possible input.</p>");}
        else{$('witness-search-result').innerHTML=`<p>${t("实际执行 ","A counterexample was found after running ")}${result.checked??result.candidates??'—'}${t(" 个候选后找到反例。"," candidates.")}</p><pre>${escapeHTML(JSON.stringify(result.domain||target.searchDomain,null,2))}</pre><p class="quiet-note">${escapeHTML(typeof result.minimality==='string'?errorText(result.minimality):`${t("已核验之前的 ","Verified all ")}${result.minimality?.earlierCandidatesVerified??0}${t(" 个候选。仅为声明枚举顺序的首个反例；不宣称全局最短。"," earlier candidates. This is the first counterexample in the declared enumeration order, with no claim of global minimality.")}`)}</p><button id="load-witness" class="wide-button">${t("载入并亲手重演","Load and replay it yourself")}</button>`;$('load-witness').onclick=()=>{actions.loadWitness(inputs,result.budget||target.witnessBudget||target.budget);};}
      }catch(e){if($('witness-search-result'))$('witness-search-result').textContent=errorText(e.message);else notify(errorText(e.message));}finally{searching=false;if($('search-witness')){$('search-witness').disabled=false;$('search-witness').textContent=t('在有限域中寻找',"Search the finite domain");}}
    };
  }

  function showCaseReference(){
    const {mode,entry}=getState();
    if(mode!=='investigation')return;
    openModal('REFERENCE / OPTIONAL REVEAL',`<h2>${t("让结构也给出证词。","Let the structure testify.")}</h2><p>${escapeHTML(entryText(entry,'explanation'))}</p><p>${t("载入后仍可单步、改变输入并验证；完成会标记为参考研读。","After loading, you can still step, change inputs and verify. Completion will be marked as a reference study.")}</p><div class="modal-actions"><button id="reveal-reference">${t("载入参考解","Load reference")}</button><button id="keep-investigating">${t("继续调查","Keep investigating")}</button></div>`);
    $('reveal-reference').onclick=actions.revealReference;$('keep-investigating').onclick=closeModal;
  }

  function showSpecimens(){
    openModal('RILLX1 / THE SPECIMEN CABINET',`<h2>${t("把一次发现，放进档案。","Give a discovery a place in the archive.")}</h2><p>${t("标本保存蓝图、已固定的对照、输入安排、观察窗口与札记。再次打开时，珠滴从初态重新执行。","Specimens keep the machine, any pinned reference, the input schedule, observation window and notes. Reopen one to replay from the beginning.")}</p><div class="specimen-choices"><button id="cabinet-export"><b>${t("保存当前实验","Save current experiment")}</b><span>${t("RILLX1 · 重演这份实验","RILLX1 · Replay the experiment")}</span></button><button id="cabinet-import"><b>${t("打开实验标本","Open an experiment specimen")}</b><span>${t("粘贴紧凑码，或选择 JSON","Paste compact code or choose JSON")}</span></button><button id="cabinet-blueprint"><b>${t("导出机器蓝图","Export machine blueprint")}</b><span>${t("RILL1 · 只有空间结构","RILL1 · The spatial structure alone")}</span></button><button id="cabinet-sketch"><b>${t("空白实验台","Blank workbench")}</b><span>${t("从十二种材料开始","Begin with twelve materials")}</span></button></div><p class="quiet-note">${t("你的本地草稿仍会自动保存；导出是可以独立携带和交换的副本。","Your local draft still saves automatically. An export is a separate copy you can carry and share.")}</p>`);
    // The cabinet is a tool over the current space; its mode selection is preserved.
    $('cabinet-export').onclick=showSpecimenExport;$('cabinet-import').onclick=()=>showTransfer(true);$('cabinet-blueprint').onclick=()=>showTransfer(false);$('cabinet-sketch').onclick=actions.newSketch;
  }

  function showEvidenceDetails(){
    const {evidence}=getState();
    if(!evidence)return;
    const {output,lineage,events}=evidence;
    const roots=(lineage?.roots??[]).map(r=>`<li><b>${escapeHTML(r.origin)}</b> · T${r.tick} · (${r.x}, ${r.y})</li>`).join('');
    openModal('PROVENANCE / REAL EVENTS',`<h2>${t('这滴的来处','Where this droplet came from')}</h2>
      <p>${evidence.branch.toUpperCase()} · ${escapeHTML(output.port)} = ${output.value} · T${output.tick}</p>
      <h3>${t('根发射','Root emissions')}</h3>
      ${roots?`<ul>${roots}</ul>`:`<p>${t('根来源记录已截断。','Root lineage is unavailable.')}</p>`}
      ${evidence.complete?'':`<p>${t('详细路径已截断。','The detailed path is truncated.')}</p>`}
      <div class="ancestry-list">${events.slice(-150).map(e=>`<button data-evidence-id="${e.id}"><span>T ${e.tick}</span><b>${escapeHTML(e.kind==='input'?e.port:materialInfo(e.type)?.name||e.kind)}</b><span>${e.value}</span></button>`).join('')}</div>`);
    for(const b of $('modal-content').querySelectorAll('[data-evidence-id]'))b.onclick=()=>actions.revisitEvidence(events.find(e=>e.id===+b.dataset.evidenceId));
  }

  function showVerification(result,{success,total,passed,metrics:m,id,onward}){
    const {blueprint}=getState();
    const next=onward?`<button id="continue-campaign" autofocus>${escapeHTML(onward.label)} →</button>`:'';
    openModal('VERIFICATION / DETERMINISTIC ENGINE',`<h2 class="${success?'pass':'fail'}">${success?t('每一滴，都抵达了。',"Every droplet arrived."):t('有一条流没有走通。',"A stream has not made it through.")}</h2><p>${success?t('这张网格通过了该机器的全部固定检查。',"This grid passed every fixed check for this machine."):t('下面是固定测试发现的具体偏差。回到画布，可以用试跑或单步查看珠滴的走向。',"The fixed tests found the differences below. Return to the board and use Try run or Step to inspect the droplets’ paths.")}</p><div class="test-summary"><div><b class="${success?'pass':'fail'}">${passed}/${total}</b><small>${t("通过检查","Checks passed")}</small></div><div><b>${m.occupied??m.area??blueprint.cells.length}</b><small>${t("占用格子","Occupied cells")}</small></div><div><b>${result.maxCycles??result.cycles??m.cycles??'—'}</b><small>${t("最长验收周期","Latest test arrival")}</small></div></div>${(result.failures||[]).slice(0,5).map(f=>`<div class="test-result fail">${escapeHTML(reportText(f))}</div>`).join('')}${result.details?`<pre>${escapeHTML(reportText(result.details))}</pre>`:''}<div class="modal-actions">${next}<button id="return-to-board">${t("回到画布","Return to board")}</button><button id="download-result">${t("下载验证记录","Download verification record")}</button></div>`);
    if(onward)$('continue-campaign').onclick=onward.open;
    $('return-to-board').onclick=closeModal;
    $('download-result').onclick=()=>download(`rill-${id}-verification.json`,JSON.stringify(result,null,2),'application/json');
  }

  function showRepairVerification(result,{witness,bp,id,entry}){
    const complete = result.ok && witness;
    const exportButton = complete && Array.isArray(witness.inputs)
      ? `<button id="save-repair-specimen">${t('下载修复对照标本','Download before/after specimen')}</button>`
      : '';
    openModal('REPAIR / TRUSTED PHYSICAL TESTS',`<h2 class="${result.ok?'pass':'fail'}">${complete?t('这份异常，已经有了解释。',"This anomaly now has an explanation."):result.ok?t('修复通过了。还缺一份反例证词。',"Repair passed. A counterexample is still needed."):t('这次修复还有破绽。',"This repair still has a flaw.")}</h2><p>${result.ok?t('这张实际网格已通过本关的独立行为测试。',"This actual grid passed the case’s independent behavioral tests."):escapeHTML(entryText(entry,'repairGoal'))}</p><div class="test-summary"><div><b class="${result.ok?'pass':'fail'}">${result.passed}/${result.total}</b><small>${t("通过检查","Checks passed")}</small></div><div><b>${result.metrics?.occupied??bp.cells.length}</b><small>${t("占用格子","Occupied cells")}</small></div><div><b>${result.metrics?.cycles??entry.budget}</b><small>${t("验收末拍","Latest test arrival")}</small></div></div>${(result.failures||[]).slice(0,4).map(f=>`<div class="test-result fail">${escapeHTML(reportText(f))}</div>`).join('')}<p class="quiet-note">${t("固定端口、种子和检修范围由外部契约检验。通过范围详见报告；相同功能的合法结构可以通过。","An external contract checks fixed ports, seeds and repair boundaries. The report states the tested scope; other legal structures with the same behavior can pass.")}</p><div class="modal-actions"><button id="return-to-case">${t("回到机器","Return to machine")}</button>${exportButton}<button id="save-repair-report">${t("保存验证记录","Save verification record")}</button></div>`);
    $('return-to-case').onclick=closeModal;
    $('save-repair-report').onclick=()=>download(`rill-${id}-repair.json`,JSON.stringify(result,null,2),'application/json');
    if (exportButton) $('save-repair-specimen').onclick = () => {
      try {
        const specimen = buildRepairSpecimen({
          entry, faulty:getBlueprint(entry.file), repaired:bp, witness,
          title:entryText(entry,'title'),
          note:t('A 是原机器，B 是通过验证的修复。两路重演同一份反例输入。',
            'A is the original machine. B is the verified repair. Both replay the inputs that exposed the fault.'),
        });
        download(`rill-${id}-before-after.experiment.json`,JSON.stringify(specimen,null,2),'application/json');
      } catch {
        notify(t('无法重演保存的反例。请回到机器，重新取得证词。',
          'The saved witness could not be replayed. Return to the machine and record a new counterexample.'));
      }
    };
  }

  return {showGuide, showTrace, showTransfer, showSpecimenExport, showSchedule, showCaseHint, showCaseReference, showSpecimens, showEvidenceDetails, showVerification, showRepairVerification};
}
