import { Engine } from '../engine.mjs';
import { LEVELS, MASTERS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';
import { t, entryText, isEnglish } from './locale.mjs';
import { renderChronograph } from './chronograph.mjs';
import { escapeHTML as esc } from './panels.mjs';
import { renderField } from './renderer.mjs';
import { fitStudio } from './layout.mjs';
import { workbenchLink } from './routes.mjs';
import { createFoley } from './foley.mjs';
import { bindingEvents } from './phase.mjs';

const delayOptions = [1, 4, 7];
const pulse = {port:'pulse',pitch:2};
const homeInstrument = {enabled:true,bindings:[pulse],pitchMode:'channel'};
const phaseWindow = 32;
const benchRate = 12;
const specimenRate = 22;
const chapters = {campaign:LEVELS,investigation:CASES};
const lineageCase = CASES.find(entry=>entry.id==='06-twin-sevens');

export function homeLoop(delay) {
  return {
    format:'rill/1', width:4, height:3,
    cells:[
      {x:0,y:0,type:'source',dir:0,label:'in'},
      {x:1,y:0,type:'track',dir:1},
      {x:1,y:1,type:'track',dir:0},
      {x:2,y:1,type:'echo',dir:0},
      {x:3,y:1,type:'track',dir:3},
      {x:3,y:0,type:'track',dir:2},
      {x:2,y:0,type:'delay',dir:2,p:delay},
      {x:2,y:2,type:'sink',dir:0,label:pulse.port},
    ],
    seeds:[{port:'in',value:7,at:0}],
  };
}

function homeMarkup(language) {
  return `<header class="site-header"><div class="site-width">
    <a href="#home" class="site-wordmark" aria-label="${t('RILL 首页','RILL Home')}">RILL<span aria-hidden="true">·</span></a>
    <nav aria-label="${t('站点导航','Site navigation')}">
      <a href="#home">${t('首页','Home')}</a>
      <a href="#play">${t('试玩','Play')}</a>
      <a href="#explore">${t('探索','Explore')}</a>
    </nav>
    <div class="site-utilities">
      ${language?`<a id="home-language" href="${esc(language.href)}" hreflang="${esc(language.lang)}" aria-label="${esc(language.label)}">${esc(language.text)}</a>`:''}
      <button type="button" id="home-theme" class="icon-button" aria-pressed="false">◐</button>
    </div>
  </div></header>
  <main class="site-width">
    <section class="site-view" id="home-view" aria-labelledby="home-title">
      <div class="site-heading home-heading">
        <h1 id="home-title" tabindex="-1">${t('听见一滴回流。','Listen to a loop.')}</h1>
        <div class="site-heading-note">
          <p>${t('珠滴每绕行一圈，收集器就响一次。改变环路延迟，比较两次抵达相隔多少拍。','A drop circles the loop and sounds the collector on each pass. Change the delay to hear how far apart the arrivals are.')}</p>
        </div>
      </div>
      <div class="home-workplane">
        <div class="home-board-preview drawing-plane">
          <canvas id="home-field" aria-hidden="true"></canvas>
          <span class="home-clock" id="home-tick" aria-hidden="true">T0</span>
        </div>
        <div class="home-instrument">
          <div class="home-meter">
            <div><span>${t('最近抵达','Last arrival')}</span><output id="home-output">—</output></div>
            <div><span>${t('周期（拍）','Period (ticks)')}</span><output id="home-period">—</output></div>
          </div>
          <div id="home-phase" aria-hidden="true"></div>
          <p id="home-result" role="status"></p>
          <div class="home-tile-controls" role="group" aria-label="${t('环路延迟（拍）','Loop delay (ticks)')}">
            ${delayOptions.map(delay=>`<button type="button" data-home-delay="${delay}" aria-pressed="false">
              <strong>${delay}</strong><span>${t('拍延迟','tick delay')}</span></button>`).join('')}
          </div>
          <div class="home-actions">
            <button type="button" class="site-action" id="home-run">${t('运行','Run')}</button>
            <button type="button" class="site-plain" id="home-step">${t('单步','Step')}</button>
            <button type="button" class="site-plain" id="home-sound" aria-pressed="true">${t('声音','Sound')}</button>
          </div>
        </div>
      </div>
      <nav class="home-directory" aria-label="${t('继续探索 RILL','Continue into RILL')}">
        <a id="home-lineage-case" href="${esc(workbenchLink('investigation',lineageCase))}">
          <span><strong>${esc(entryText(lineageCase,'title'))}</strong><small>${t('第六案 · 谱系调查','Case 06 · Lineage investigation')}</small></span><span aria-hidden="true">↗</span>
        </a>
        <a href="#play"><span><strong>${t('自己接一条路','Build a route')}</strong><small>${t('六关启蒙 · 迟到的证词','Campaign · Late Testimony')}</small></span><span aria-hidden="true">↗</span></a>
        <a href="#explore"><span><strong>${t('看看机器怎样运转','Watch a machine')}</strong><small>${t('五台大师机器 · 空白台','Five masterworks · Open Lab')}</small></span><span aria-hidden="true">↗</span></a>
      </nav>
    </section>
    <section class="site-view play-view" id="play-view" aria-labelledby="play-title" hidden>
      <div class="site-heading">
        <h1 id="play-title" tabindex="-1">${t('试玩','Play')}</h1>
        <div class="site-heading-note"><p>${t('选一关开始铺轨，或打开一份异常档案。','Choose a route to build or open a case to investigate.')}</p></div>
      </div>
      <div class="chapter-switch" role="group" aria-label="${t('玩法','Play mode')}">
        <button type="button" data-chapter="campaign" aria-pressed="true">${t('六关启蒙','Campaign')} <small>06</small></button>
        <button type="button" data-chapter="investigation" aria-pressed="false">${t('迟到的证词','Late Testimony')} <small>${String(CASES.length).padStart(2,'0')}</small></button>
      </div>
      <div class="play-composition">
        <div class="play-list" id="play-list" role="group" aria-label="${t('关卡路线','Puzzle route')}"></div>
        <div class="play-sheet">
          <div class="site-drawing drawing-plane"><canvas id="play-diagram" aria-hidden="true"></canvas></div>
          <div class="selection-caption">
            <div><h2 id="play-name"></h2><p id="play-brief"></p></div>
            <a class="site-action" id="play-enter">${t('进工作台','Open workbench')} <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>
    </section>
    <section class="site-view explore-view" id="explore-view" aria-labelledby="explore-title" hidden>
      <div class="site-heading">
        <h1 id="explore-title" tabindex="-1">${t('机器图鉴','Machines')}</h1>
        <div class="site-heading-note"><p>${t('选一台机器，直接观察它的珠滴和时序。','Choose a machine and watch its drops and timing.')}</p>
          <a class="site-text-link" href="${workbenchLink('sketch',null)}">${t('进空白台','Open Lab')} <span aria-hidden="true">↗</span></a>
        </div>
      </div>
      <div class="explore-composition">
        <figure class="machine-stage">
          <div class="site-drawing drawing-plane"><canvas id="explore-diagram" aria-hidden="true"></canvas></div>
          <canvas id="explore-pulses" aria-hidden="true"></canvas>
          <figcaption>
            <span id="explore-readout" role="status"></span>
            <div class="machine-transport">
              <button type="button" id="explore-step" class="site-plain">${t('单步','Step')}</button>
              <button type="button" id="explore-play" class="site-action">${t('运行预览','Run preview')}</button>
            </div>
          </figcaption>
        </figure>
        <div class="machine-directory">
          <div class="machine-list" aria-label="${t('大师图鉴','Masterworks')}">
            ${MASTERS.map((entry,i)=>`<button type="button" data-master="${entry.id}" aria-pressed="false">
              <span class="directory-index">${String(i+1).padStart(2,'0')}</span>
              <span>${esc(entryText(entry,'title'))}</span><span aria-hidden="true">↗</span>
            </button>`).join('')}
          </div>
          <div class="machine-caption">
            <p id="explore-description"></p>
            <a class="site-action" id="explore-enter">${t('打开这台机器','Open this machine')} <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </div>
    </section>
  </main>`;
}

function canvasSurface(canvas) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return null;
  const pixels = Math.min(devicePixelRatio || 1,2);
  const pixelWidth = Math.round(width*pixels), pixelHeight = Math.round(height*pixels);
  if (canvas.width!==pixelWidth || canvas.height!==pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext('2d');
  context.setTransform(pixels,0,0,pixels,0,0);
  return {context,width,height};
}

function paintBoard(canvas, blueprint, engine, options, focusLoop = false) {
  const surface=canvasSurface(canvas);
  if(!surface)return null;
  const {context,width,height}=surface;
  const {camera,scene} = fitStudio(blueprint,{width,height,islands:{}});
  if (focusLoop) {
    // Give the eight-cell instrument room to read at both desktop and phone widths.
    camera.scale = Math.min(88, width/6, height/4.25);
    camera.x = (width - blueprint.width*camera.scale)/2;
    camera.y = (height - blueprint.height*camera.scale)/2;
  }
  renderField(context,{blueprint,engine,width,height,camera,sceneRect:scene,cameraFitted:true,
    transparentPaper:true,showComparison:false,english:isEnglish(),...options},options.now);
}

export function createHome(root,{language,getBlueprint,getProgress,getTheme,switchTheme,prefersReducedMotion}) {
  root.innerHTML = homeMarkup(language);
  const get = id => root.querySelector(`#${id}`);
  const field = get('home-field'), phase = get('home-phase'), output = get('home-output');
  const periodOutput = get('home-period'), clock = get('home-tick');
  const run = get('home-run'), result = get('home-result'), sound = get('home-sound');
  const playCanvas = get('play-diagram'), exploreCanvas = get('explore-diagram');
  const foley = createFoley();
  let section = 'home';
  let delay = delayOptions[0], blueprint, engine, running = false, lastStep = 0, muted = false;
  let chapter = 'campaign', item = LEVELS[0], playBlueprint, playEngine;
  let specimen = MASTERS.find(entry=>entry.id==='rhythm'), specimenBoard, specimenEngine;
  let watching = false, specimenStep = 0, dirty = true;

  function updateReading() {
    const tick = Math.max(0,engine.tick-1);
    const events = bindingEvents(engine,pulse,{fromTick:Math.max(0,tick-phaseWindow)});
    const arrival = events.at(-1), previous = events.at(-2);
    const period = previous ? arrival.tick-previous.tick : null;
    const lastArrival = arrival ? `T${arrival.tick}` : '—';
    const measuredPeriod = period === null ? '—' : String(period);
    if (output.textContent!==lastArrival) output.textContent = lastArrival;
    if (periodOutput.textContent!==measuredPeriod) periodOutput.textContent = measuredPeriod;
    clock.textContent = `T${tick}`;
    phase.innerHTML = events.map(event=>`<i style="--phase:${100*(1-(tick-event.tick)/phaseWindow)}%"></i>`).join('');
    const status = engine.halted ? t('环路停止','Loop stopped')
      : period !== null ? t('周期来自最近两次抵达。','Period measured between the last two arrivals.')
      : arrival ? t('等待下一次抵达。','Waiting for the next arrival.')
      : t('等待第一次抵达。','Waiting for the first arrival.');
    if (result.textContent!==status) result.textContent = status;
    run.textContent = running ? t('暂停','Pause')
      : engine.halted ? t('重演','Replay') : engine.tick ? t('继续','Resume') : t('运行','Run');
  }

  function prepareBench() {
    foley.silence();
    blueprint = homeLoop(delay);
    engine = new Engine(blueprint,{trace:true,provenance:true});
    running = false;
    for (const button of root.querySelectorAll('[data-home-delay]')) {
      button.setAttribute('aria-pressed',String(Number(button.dataset.homeDelay)===delay));
    }
    updateReading();
    dirty = true;
  }

  function advanceBench() {
    const tick = engine.tick;
    const before = engine.journal.at(-1)?.id ?? 0;
    engine.step();
    const events = [];
    for (let i=engine.journal.length-1;i>=0 && engine.journal[i].id>before;i--) events.push(engine.journal[i]);
    const arrivals = bindingEvents(engine,pulse,{fromTick:tick});
    foley.consume({engine,events:events.reverse(),instrument:homeInstrument,arrivals});
    if (engine.halted) running = false;
    updateReading();
    dirty = true;
  }

  function startBench() {
    if (engine.halted) prepareBench();
    foley.unlock();
    running = true;
    lastStep = performance.now();
    updateReading();
    dirty = true;
  }

  function stopBench() {
    running = false;
    foley.silence();
    updateReading();
    dirty = true;
  }

  prepareBench();
  for (const button of root.querySelectorAll('[data-home-delay]')) button.onclick = () => {
    const next = Number(button.dataset.homeDelay);
    if (next === delay) return;
    delay = next;
    prepareBench();
    startBench();
  };
  run.onclick = () => {
    if (running) stopBench();
    else startBench();
  };
  get('home-step').onclick = () => {
    stopBench();
    if (engine.halted) prepareBench();
    foley.unlock();
    advanceBench();
  };
  sound.onclick = () => {
    muted = !muted;
    sound.setAttribute('aria-pressed',String(!muted));
    foley.setMuted(muted);
    if (!muted) foley.unlock();
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopBench();});
  globalThis.addEventListener('pagehide',stopBench);

  function renderPlayList() {
    const progress = getProgress();
    get('play-list').innerHTML = chapters[chapter].map((entry,index)=>{
      const done = chapter==='campaign'?progress.completed[entry.id]:progress.caseProgress[entry.id]?.solved;
      return `<button type="button" data-play-entry="${entry.id}" aria-pressed="${entry===item}">
        <span class="directory-index">${String(index+1).padStart(2,'0')}</span>
        <span class="station-name">${esc(entryText(entry,'title'))}</span>
        ${done?`<span class="station-complete" role="img" aria-label="${t('已完成','Complete')}">✓</span>`:''}
      </button>`;
    }).join('');
    for (const button of get('play-list').querySelectorAll('button')) button.onclick = () => {
      selectLevel(chapters[chapter].find(entry=>entry.id===button.dataset.playEntry));
      get('play-list').querySelector(`[data-play-entry="${item.id}"]`).focus({preventScroll:true});
    };
  }
  function selectLevel(entry) {
    item = entry;
    playBlueprint = getBlueprint(chapter==='campaign'?item.starterFile:item.file);
    playEngine = new Engine(playBlueprint);
    get('play-name').textContent = entryText(item,'title');
    get('play-brief').textContent = entryText(item,'brief');
    get('play-enter').href = workbenchLink(chapter,item);
    for (const button of root.querySelectorAll('[data-chapter]')) {
      button.setAttribute('aria-pressed',String(button.dataset.chapter===chapter));
    }
    renderPlayList();
    dirty = true;
  }
  for (const button of root.querySelectorAll('[data-chapter]')) button.onclick = () => {
    chapter = button.dataset.chapter;
    selectLevel(chapters[chapter][0]);
  };

  function showSpecimenReadout() {
    const arrival = specimenEngine.outputs.at(-1);
    const reading = get('explore-readout');
    const status = arrival
      ? `T${arrival.tick} · ${arrival.port} · ${arrival.value}`
      : `T${Math.max(0,specimenEngine.tick-1)}`;
    reading.setAttribute('aria-live',watching?'off':'polite');
    if (reading.textContent!==status) reading.textContent = status;
    get('explore-play').textContent = watching?t('暂停预览','Pause preview'):t('运行预览','Run preview');
  }
  function selectSpecimen(entry) {
    specimen = entry;
    specimenBoard = getBlueprint(entry.file);
    specimenEngine = new Engine(specimenBoard,{trace:true});
    for (const input of entry.demo || []) specimenEngine.schedule(input.port,input.value,input.at);
    watching = false;
    get('explore-description').textContent = entryText(entry,'description');
    get('explore-enter').href = workbenchLink('master',entry);
    for (const button of root.querySelectorAll('[data-master]')) {
      button.setAttribute('aria-pressed',String(button.dataset.master===entry.id));
    }
    showSpecimenReadout();
    dirty = true;
  }
  for (const button of root.querySelectorAll('[data-master]')) button.onclick = () => {
    selectSpecimen(MASTERS.find(entry=>entry.id===button.dataset.master));
  };
  get('explore-play').onclick = () => {
    if (watching) watching = false;
    else {
      if (specimenEngine.idle() || specimenEngine.tick>=specimen.budget) selectSpecimen(specimen);
      watching = true;
      specimenStep = performance.now();
    }
    showSpecimenReadout();
  };
  get('explore-step').onclick = () => {
    if (specimenEngine.idle() || specimenEngine.tick>=specimen.budget) selectSpecimen(specimen);
    watching = false;
    specimenEngine.step();
    showSpecimenReadout();
    dirty = true;
  };
  selectLevel(item);
  selectSpecimen(specimen);

  function updateTheme() {
    const dark = getTheme()==='dark', button = get('home-theme');
    button.textContent = dark?'◑':'◐';
    button.setAttribute('aria-pressed',String(dark));
    button.setAttribute('aria-label',dark?t('切换冷白主题','Switch to light mode'):t('切换深夜主题','Switch to dark mode'));
    dirty = true;
  }
  get('home-theme').onclick = switchTheme;
  function pauseSurfaces() {
    stopBench();
    watching = false;
    showSpecimenReadout();
  }
  function show(next,focus,previous) {
    if (section!==next) pauseSurfaces();
    section = next;
    root.hidden = false;
    for (const name of ['home','play','explore']) get(`${name}-view`).hidden = name!==next;
    for (const link of root.querySelectorAll('.site-header nav a')) {
      if (link.hash==='#'+next) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    if (next==='play') {
      if (previous && chapters[previous.mode]) {
        chapter = previous.mode;
        selectLevel(previous.entry);
      } else renderPlayList();
    }
    if (next==='explore' && previous?.mode==='master' && previous.entry!==specimen) selectSpecimen(previous.entry);
    root.scrollTop = 0;
    updateTheme();
    if (focus) get(`${next}-title`).focus({preventScroll:true});
  }
  new ResizeObserver(()=>dirty=true).observe(root);

  return {
    show,
    hide() {
      pauseSurfaces();
      root.hidden = true;
    },
    setLanguageHash(hash) {
      if (language) get('home-language').href = language.href+hash;
    },
    updateTheme,
    frame(now) {
      const options = {theme:getTheme(),reducedMotion:prefersReducedMotion(),now};
      if (section==='home' && (dirty||running)) {
        if (running && now-lastStep>=1000/benchRate) {
          lastStep = now;
          advanceBench();
        }
        paintBoard(field,blueprint,engine,{...options,mode:'campaign',labels:true,
          running,lastStepAt:lastStep,speed:benchRate},true);
      }
      if (section==='play' && dirty) {
        paintBoard(playCanvas,playBlueprint,playEngine,{...options,labels:true,
          mode:chapter,entry:item,firstDropGuide:item===LEVELS[0]});
      }
      if (section==='explore' && (dirty||watching)) {
        let pulseChanged=dirty;
        if (watching && now-specimenStep>=1000/specimenRate) {
          specimenEngine.step();
          specimenStep = now;
          if (specimenEngine.idle()||specimenEngine.tick>=specimen.budget) watching=false;
          showSpecimenReadout();
          pulseChanged=true;
        }
        paintBoard(exploreCanvas,specimenBoard,specimenEngine,{...options,mode:'master',
          running:watching,lastStepAt:specimenStep,speed:specimenRate,labels:false});
        if(pulseChanged){
          const surface=canvasSurface(get('explore-pulses'));
          if(surface){
            const {context,width,height}=surface, end=Math.max(32,specimenEngine.tick);
            renderChronograph(context,{width,height,state:{blueprint:specimenBoard,engine:specimenEngine,english:isEnglish()},
              view:{start:end-32,end},theme:options.theme});
          }
        }
      }
      dirty = false;
    },
  };
}
