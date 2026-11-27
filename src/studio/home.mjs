import { Engine, DIRS } from '../engine.mjs';
import { LEVELS, MASTERS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';
import { t, entryText, isEnglish } from './locale.mjs';
import { glyph, materialInfo } from './materials.mjs';
import { renderChronograph } from './chronograph.mjs';
import { escapeHTML as esc } from './panels.mjs';
import { renderField } from './renderer.mjs';
import { fitStudio } from './layout.mjs';
import { workbenchLink } from './routes.mjs';
import { outputAncestry } from './evidence.mjs';

const room = {x:8,y:4};
const tiles = ['fuse','hold','gate'];
const benchRate = 12;
const specimenRate = 22;
const chapters = {campaign:LEVELS,investigation:CASES};
const firstInvestigation = CASES[0];

function tracks(points) {
  return points.slice(0,-1).map(([x,y],index) => {
    const [nx,ny] = points[index+1];
    return {x,y,type:'track',dir:DIRS.findIndex(([dx,dy]) => x+dx===nx&&y+dy===ny)};
  });
}
function inlet(points,label) {
  const route = tracks(points);
  route[0] = {...route[0],type:'source',label};
  return route;
}
function outlet(points,label) {
  const [x,y] = points.at(-1);
  return [...tracks(points).slice(1),{x,y,type:'sink',dir:0,label}];
}
function tabletop(tile, release) {
  return {
    format:'rill/1',width:20,height:10,
    cells:[
      ...inlet([[1,6],[2,6],[3,6],[4,6],[5,6],[6,6],[6,5],[6,4],[7,4],[8,4]],'data'),
      ...inlet([[8,1],[8,2],[8,3],[8,4]],'release'),
      {...room,type:tile,dir:0},
      ...outlet([[8,4],[9,4],[10,4],[11,4],[12,4],[13,4],[13,3],[13,2],[14,2],[15,2],[16,2],[17,2]],'out'),
      ...outlet([[8,4],[8,5],[8,6],[8,7],[9,7],[10,7],[11,7],[12,7],[13,7],[14,7],[15,7],[16,7]],'side'),
    ],
    seeds:[{port:'data',value:7,at:0},...(release ? [{port:'release',value:1,at:3}] : [])],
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
        <h1 id="home-title" tabindex="-1">${t('一滴，沿线而行。','Follow the drop.')}</h1>
        <div class="site-heading-note">
          <p>${t('换掉两条线路交会处的元件，看看同一颗珠滴会抵达哪个出口。','Swap the tile where the paths meet and watch which outlet the drop reaches.')}</p>
        </div>
      </div>
      <div class="home-workplane">
        <div class="home-board-preview drawing-plane">
          <canvas id="home-field" aria-hidden="true"></canvas>
          <button type="button" id="home-cell" aria-label="${t('换掉中央元件','Swap the centre tile')}" title="${t('换掉中央元件','Swap the centre tile')}"></button>
          <span class="home-clock" id="home-tick" aria-hidden="true">T0</span>
        </div>
        <div class="home-instrument">
          <div class="home-meter">
            <div><span>${t('数据入口','Data in')}</span><strong>7</strong></div>
            <span class="meter-arrow" aria-hidden="true">→</span>
            <div><span id="home-port">${t('出口','Outlet')}</span><output id="home-output" aria-label="${t('出口读数','Outlet reading')}">—</output></div>
          </div>
          <p id="home-result" role="status"></p>
          <a class="home-first-case" id="home-first-investigation" href="${esc(workbenchLink('investigation',firstInvestigation))}">
            ${esc(t(`打开调查《${entryText(firstInvestigation,'title')}》`,`Open the case “${entryText(firstInvestigation,'title')}”`))}
            <span aria-hidden="true">→</span>
          </a>
          <div class="home-tile-controls" role="group" aria-label="${t('选择中央元件','Choose the centre tile')}">
            ${tiles.map(type=>`<button type="button" data-home-tile="${type}" aria-pressed="false">
              ${glyph(type)}<span>${esc(materialInfo(type).name)}</span></button>`).join('')}
          </div>
          <label class="home-release"><input type="checkbox" id="home-release" checked> ${t('发送释放滴 1','Send release drop 1')}</label>
          <div class="home-actions">
            <button type="button" class="site-action" id="home-run">${t('重演','Replay')}</button>
            <button type="button" class="site-plain" id="home-step">${t('单步','Step')}</button>
            <button type="button" class="site-plain" id="home-trace" aria-pressed="false" hidden>${t('看行迹','Trace')}</button>
          </div>
        </div>
      </div>
      <nav class="home-directory" aria-label="${t('继续探索 RILL','Continue into RILL')}">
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
        <button type="button" data-chapter="investigation" aria-pressed="false">${t('迟到的证词','Late Testimony')} <small>05</small></button>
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

function paintBoard(canvas, blueprint, engine, options) {
  const surface=canvasSurface(canvas);
  if(!surface)return null;
  const {context,width,height}=surface;
  const {camera,scene} = fitStudio(blueprint,{width,height,islands:{}});
  renderField(context,{blueprint,engine,width,height,camera,sceneRect:scene,cameraFitted:true,
    atmosphereEnabled:false,transparentPaper:true,showComparison:false,english:isEnglish(),...options},options.now);
  return camera;
}

export function createHome(root,{language,getBlueprint,getProgress,getTheme,switchTheme,prefersReducedMotion}) {
  root.innerHTML = homeMarkup(language);
  const get = id => root.querySelector(`#${id}`);
  const field = get('home-field'), cell = get('home-cell'), release = get('home-release');
  const run = get('home-run'), trace = get('home-trace'), result = get('home-result');
  const playCanvas = get('play-diagram'), exploreCanvas = get('explore-diagram');
  let section = 'home';
  let selectedTile = 'fuse', blueprint, engine, evidence = null, running = false, lastStep = 0;
  let chapter = 'campaign', item = LEVELS[0], playBlueprint, playEngine;
  let specimen = MASTERS.find(entry=>entry.id==='rhythm'), specimenBoard, specimenEngine;
  let watching = false, specimenStep = 0, dirty = true;

  function updateReading() {
    const arrival = engine.outputs.at(-1);
    get('home-output').textContent = arrival?.value ?? '—';
    get('home-port').textContent = arrival?.port ?? t('出口','Outlet');
    get('home-tick').textContent = `T${arrival?.tick ?? Math.max(0,engine.tick-1)}`;
    const complete = engine.idle();
    const status = arrival
      ? t(`T${arrival.tick} 抵达 ${arrival.port}`,`Arrived at ${arrival.port} on T${arrival.tick}`)
      : running ? t('信号行进中','Drops in motion')
        : complete ? t('等待释放滴','Waiting for the release drop') : t('已暂停','Paused');
    if (result.textContent!==status) result.textContent = status;
    trace.hidden = !arrival;
    trace.setAttribute('aria-pressed',String(Boolean(evidence)));
    run.textContent = running?t('暂停','Pause'):complete?t('重演','Replay'):t('继续','Resume');
  }
  function prepareBench() {
    blueprint = tabletop(selectedTile,release.checked);
    engine = new Engine(blueprint,{trace:true,provenance:true});
    evidence = null;
    running = false;
    for (const button of root.querySelectorAll('[data-home-tile]')) {
      button.setAttribute('aria-pressed',String(button.dataset.homeTile===selectedTile));
    }
  }
  function recordBench() {
    const index = engine.outputs.length-1;
    evidence = index<0 ? null : outputAncestry(engine,'a',index,engine.outputs[index]);
  }
  function replayBench() {
    prepareBench();
    if (prefersReducedMotion()) {
      engine.run(24);
      recordBench();
    } else {
      running = true;
      lastStep = performance.now();
    }
    updateReading();
    dirty = true;
  }
  prepareBench();
  engine.run(24);
  recordBench();
  updateReading();
  for (const button of root.querySelectorAll('[data-home-tile]')) button.onclick = () => {
    selectedTile = button.dataset.homeTile;
    replayBench();
  };
  cell.onclick = () => {
    selectedTile = tiles[(tiles.indexOf(selectedTile)+1)%tiles.length];
    replayBench();
  };
  release.onchange = replayBench;
  run.onclick = () => {
    if (running) {
      running = false;
      updateReading();
      dirty = true;
    } else if (engine.idle() || engine.tick===0) replayBench();
    else {
      running = true;
      lastStep = performance.now();
      updateReading();
    }
  };
  get('home-step').onclick = () => {
    running = false;
    if (engine.idle()) prepareBench();
    engine.step();
    if (engine.idle()) recordBench();
    updateReading();
    dirty = true;
  };
  trace.onclick = () => {
    if (evidence) evidence = null;
    else recordBench();
    updateReading();
    dirty = true;
  };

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
    running = false;
    watching = false;
    updateReading();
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
          engine.step();
          lastStep = now;
          if (engine.idle()) {
            running = false;
            recordBench();
          }
          updateReading();
        }
        const camera = paintBoard(field,blueprint,engine,{...options,mode:'campaign',labels:true,
          running,lastStepAt:lastStep,speed:benchRate,evidence,selected:room});
        if (camera) {
          cell.style.left = `${camera.x+(room.x+.5)*camera.scale}px`;
          cell.style.top = `${camera.y+(room.y+.5)*camera.scale}px`;
          cell.style.width = cell.style.height = `${camera.scale}px`;
        }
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
