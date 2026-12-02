#!/usr/bin/env node
/** Compile material investigations. No runtime graph connections survive. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Board } from './build-blueprints.mjs';
import { Engine, metrics } from '../src/engine.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const clone = v => JSON.parse(JSON.stringify(v));
const input = (port, value, at = 0) => ({ port, value, at });
const simulate = (bp, inputs, ticks) => { const e = new Engine(bp); for (const x of inputs) e.schedule(x.port, x.value, x.at); return e.run(ticks); };
const patch = (bp, x, y, changes) => Object.assign(bp.cells.find(c => c.x === x && c.y === y), changes);

function permission() {
  const b = new Board('01-permission', '许可的重量', 28, 18);
  b.src('data', 2, 8); b.src('release', 9, 2, 1); b.node('chamber', 'hold', 9, 8); b.out('out', 22, 8);
  b.wire('data', 'F', 'chamber').wire('release', 'F', 'chamber', 'L').wire('chamber', 'F', 'out');
  const good = b.build(), bad = clone(good); patch(bad, 9, 8, { type: 'fuse' });
  return { good, bad, info: {
    id: '01-permission', title: '许可的重量', subtitle: 'THE WEIGHT OF PERMISSION',
    brief: '这间房据称只会等待许可，再原样放走数据。库存检验都使用了容量为零的许可滴。它们的证词足够吗？',
    discovery: '保持时间安排不变，改变许可滴的容量。找出一个能区分“被允许通过”和“被改变”的实验。',
    repairGoal: '每滴 data 必须等到一滴 release；离开时容量保持不变。两个入口分别按 FIFO 配对。',
    allowed: ['hold', 'fuse', 'track', 'stamp'], editable: [{ x: 9, y: 8 }], focus: { x: 9, y: 8 },
    ordinary: [input('data', 7), input('release', 0, 9)], witness: [input('data', 7), input('release', 5, 9)],
    budget: 180, ordinaryBudget: 180, witnessBudget: 180, comparison: { timing: 'sequence', ports: ['out'] }, timingFault: false,
    hypotheses: [{ id: 'weight', text: '许可的容量参加了计算。' }, { id: 'late', text: '许可来得太晚，数据蒸发了。' }, { id: 'zero', text: '零容量等同于没有输入。' }], answer: 'weight',
    hint: '观察 out 的差额是否等于 release 的容量。两种会等待的房间，对第二滴的处理不同。',
    explanation: '损坏的材料是 fuse：它等待两滴并相加。hold 同样等待两滴，但只保留后方数据。零许可掩盖了差异；零始终是一滴真实的信号。',
    searchDomain: { family: 'one data / one release', values: [0, 1, 2], releaseAt: [0, 9], order: 'data value, release value, release tick' }
  } };
}

function crossing() {
  const cells = [], put = (x, y, type, dir = 0, label) => cells.push({ x, y, type, dir, ...(label ? { label } : {}) });
  put(2, 6, 'source', 0, 'west'); put(6, 2, 'source', 1, 'north');
  for (let x = 3; x <= 9; x++) if (x !== 6) put(x, 6, 'track');
  for (let y = 3; y <= 9; y++) if (y !== 6) put(6, y, 'track', 1);
  put(6, 6, 'cross'); put(10, 6, 'sink', 0, 'east'); put(6, 10, 'sink', 1, 'south');
  const good = { format: 'rill/1', width: 14, height: 14, cells: cells.sort((a,b)=>a.y-b.y||a.x-b.x), seeds: [], meta: { id: '02-crossing', title: '没有相遇的两滴' } }, bad = clone(good);
  patch(bad, 6, 6, { type: 'track' });
  return { good, bad, info: {
    id: '02-crossing', title: '没有相遇的两滴', subtitle: 'TWO DROPS, NO MEETING',
    brief: '两条运河在平面上相交。档案只记录过从西侧送来的信号；另一条路仍然没有证人。',
    discovery: '让另一侧也送来一滴，包括容量为零的信号。分别观察两个出口，判断相交意味着什么。',
    repairGoal: 'west 的每滴只去 east，north 的每滴只去 south。两股流同时到达时仍各自直行，传播延迟均为 8 ticks。',
    allowed: ['track', 'cross'], editable: [{ x: 6, y: 6 }], focus: { x: 6, y: 6 },
    ordinary: [input('west', 7)], witness: [input('west', 7), input('north', 0)],
    budget: 96, ordinaryBudget: 96, witnessBudget: 96, comparison: { timing: 'exact', ports: ['east', 'south'] }, timingFault: false,
    hypotheses: [{ id: 'merge', text: '交点把不同入口合成了一列。' }, { id: 'sum', text: '两滴在交点相加了。' }, { id: 'north', text: '北侧输入井拒绝了零。' }], answer: 'merge',
    hint: '给两个入口不同的数值，再看少掉的那滴是否出现在另一个出口。检查交点如何决定方向。',
    explanation: 'track 接收各侧信号并按到达先后送往同一个出口。cross 为每个入口保留独立直行通道。同一 tick 到达的两滴可以同时通过，互不配对。',
    searchDomain: { family: 'one west drop, optional one north drop', west: [0, 1], north: [0, 1], northAt: [0, 1, 9], order: 'number of inputs, west value, north value, north tick' }
  } };
}

function overtake() {
  const b = new Board('03-overtake', '后来者先到', 47, 36);
  b.src('data', 2, 10); b.src('choice', 10, 2, 1); b.node('fork', 'gate', 10, 10);
  b.node('upper', 'delay', 19, 10, 1); b.node('lower', 'delay', 19, 24, 1); b.node('merge', 'track', 34, 10); b.out('out', 41, 10);
  b.wire('data', 'F', 'fork').wire('choice', 'F', 'fork', 'L').wire('fork', 'F', 'upper').wire('fork', 'R', 'lower');
  b.wire('upper', 'F', 'merge').wire('lower', 'F', 'merge', 'L').wire('merge', 'F', 'out');
  const good = b.build(), bad = clone(good), latency = [0, 1].map(choice => {
    const e = simulate(good, [input('data', 7), input('choice', choice)], 200);
    if (e.faults.length || !e.outputs.length) throw Error('Overtake construction: '+JSON.stringify(e.faults));
    return e.outputs[0].tick;
  });
  const name = latency[0] < latency[1] ? 'upper' : 'lower', c = good.meta.components.find(c => c.name === name);
  patch(good, c.x, c.y, { p: 1 + Math.abs(latency[0] - latency[1]) });
  good.meta.latency = Math.max(...latency);
  return { good, bad, info: {
    id: '03-overtake', title: '后来者先到', subtitle: 'THE SECOND ARRIVES FIRST',
    brief: '每次单独运送都正确。把两次发货靠近一点，档案里的次序却开始不可信。',
    discovery: '保留两帧的数值与选择，缩短它们的注入间隔。查明数据被改写了，还是抵达次序发生了变化。',
    repairGoal: 'choice 为零走上路，其余值走下路；无论选择如何交替，out 按 data 的输入顺序原样输出。',
    allowed: ['delay', 'track', 'hold', 'stamp'], editable: [{ x: 19, y: 10 }, { x: 19, y: 24 }], focus: { x: 27, y: 17 },
    ordinary: [input('data', 7), input('choice', 1), input('data', 11, 100), input('choice', 0, 100)],
    witness: [input('data', 7), input('choice', 1), input('data', 11, 1), input('choice', 0, 1)],
    budget: 360, ordinaryBudget: 360, witnessBudget: 360, comparison: { timing: 'sequence', ports: ['out'] }, timingFault: true,
    hypotheses: [{ id: 'overtake', text: '两条路径的传播时间不同。' }, { id: 'overwrite', text: '后帧覆盖了前帧的数值。' }, { id: 'choice', text: '选择信号把容量变成了二进制。' }], answer: 'overtake',
    hint: '分别只送一帧，测量 choice=0 与 choice=1 的首次抵达时间。查看两个可维修的储时室。',
    explanation: 'gate 对两股入口按 FIFO 配对，数值没有被改写。两支路汇入同一 track 时按实际抵达顺序合流；短路上的后来者追上了长路上的先行者。匹配两条路径延迟可恢复流顺序。共同增加两侧延迟也是合法修复。',
    searchDomain: { family: 'one or two frames, data_i=i, choices in {0,1}', frames: [1, 2], gaps: Array.from({length:25},(_,i)=>i), order: 'frame count, gap, choice bit pattern' }
  } };
}

async function mux() {
  const good = JSON.parse(await readFile(root+'blueprints/mux.json', 'utf8')), bad = clone(good);
  const a = good.meta.components.find(c=>c.name==='phase-a'), b = good.meta.components.find(c=>c.name==='phase-b');
  patch(bad, a.x, a.y, { p: 1 }); patch(bad, b.x, b.y, { p: 1 });
  return { good, bad, info: {
    id: '04-mux', title: '选择之织，旧伤', subtitle: 'THE WEAVE REMEMBERS',
    brief: '这是一代选择织机故障机制的重建。三路输入都能正确会合，单次选择也没有问题。它仍然可能背叛连续到来的帧。',
    discovery: '把小机器中的时序判断带到大机器里。用两个相反的选择，让数据沿不同路径抵达同一个出口。',
    repairGoal: '每帧按 select 选择 a 或 b；零选 a，非零选 b。三个入口各自保序，错峰和连续注入时仍保持完整帧的输出顺序。',
    allowed: ['delay', 'track', 'hold', 'stamp'], editable: [{x:a.x,y:a.y},{x:b.x,y:b.y}], focus: { x: 56, y: 36 },
    ordinary: [input('a',7),input('b',11),input('select',1),input('a',19,256),input('b',23,256),input('select',0,256)],
    witness: [input('a',7),input('b',11),input('select',1),input('a',19,1),input('b',23,1),input('select',0,1)],
    budget: 700, ordinaryBudget: 700, witnessBudget: 700, comparison: { timing: 'sequence', ports: ['out'] }, timingFault: true,
    hypotheses: [{ id: 'paths', text: '会合正确，但被选路径仍可能追越。' }, { id: 'barrier', text: '三个入口从来没有等待彼此。' }, { id: 'carry', text: '分支把数值当作进位拆开了。' }], answer: 'paths',
    hint: '先观察 ready 与 barrier，再测量两种选择到 out 的延迟。让较快一侧补足传播时间；不需要改变算术。',
    explanation: '此变体保留了第一代的三路会合，只撤回了输出路径的延迟匹配。它重现“单帧正确，密集帧追越”的故障类别，未声称是历史原始源码的逐字复原。判定接受保持顺序的合法延迟组合。',
    searchDomain: { family: 'one or two frames, a_i=2i, b_i=2i+1, selectors in {0,1}', frames: [1, 2], gaps: Array.from({length:25},(_,i)=>i), order: 'frame count, gap, selector bit pattern' }
  } };
}

function returns() {
  const cells = [], seeds = [], periods = [17,19];
  for (let i=0;i<2;i++) {
    const x=3+i*13,y=6, put=(dx,dy,type,dir=0,p,label)=>cells.push({x:x+dx,y:y+dy,type,dir,...(p!==undefined?{p}:{}),...(label?{label}:{})});
    put(0,0,'source',0,undefined,`seed${i}`); put(1,0,'track'); put(2,0,'track'); put(3,0,'echo'); put(4,0,'track'); put(5,0,'sink',0,undefined,`pulse${i}`);
    put(3,1,'track',1); put(3,2,'track',2); put(2,2,'delay',2,periods[i]-8); put(1,2,'track',3); put(1,1,'track',3);
    seeds.push(input(`seed${i}`,i+1));
  }
  const good={format:'rill/1',width:31,height:14,cells,seeds,meta:{id:'05-returns',title:'余相 · Residual Phase',periods,annotations:[{x:3,y:3,text:'TIDE A'},{x:16,y:3,text:'TIDE B'}]}},bad=clone(good);
  patch(bad,5,8,{p:8});
  return {good,bad,info:{
    id:'05-returns',title:'余相',subtitle:'RESIDUAL PHASE',
    brief:'两份最初的记录完全相同。一滴种子已经出发，之后没有人再发射信号。观察多长时间，才能相信它们拥有同一种节奏？',
    discovery:'先检查初次抵达，再继续到第二次回返。将时间线拉远，观察一个周期的差异怎样累积成相位图案。',
    repairGoal:'仅使用两滴初始种子。pulse0 从 T5 起每隔17拍抵达，pulse1 从 T5 起每隔19拍抵达；两路在 T5+323k 同时抵达。',
    allowed:['delay','track','hold','stamp'],editable:[{x:5,y:8},{x:18,y:8}],focus:{x:11,y:7},
    ordinary:[],witness:[],budget:660,ordinaryBudget:6,witnessBudget:660,comparison:{timing:'exact',ports:['pulse0','pulse1']},timingFault:true,
    hypotheses:[{id:'period',text:'起点相同，回返周期不同。'},{id:'input',text:'第二次抵达需要额外输入。'},{id:'growth',text:'每一圈都将容量加倍。'}],answer:'period',
    hint:'首次抵达只经过开路，第二次才经过整个反馈环。测量相邻两个 pulse0 事件的间隔。',
    explanation:'初始波前都在T5抵达，无法证明闭环相同。维修后两条真实反馈回路的周期为17与19，公共相位每323拍回到起点。相位视图中的每个刻点都应来自真实出口事件；图形不产生信号。',
    searchDomain:{family:'fixed two seeds, increasing observation horizon',ticks:[6,80],order:'ascending exclusive simulation horizon'},
    art:{title:'余相 · Residual Phase',periods:[17,19],jointPeriod:323,seedOnly:true,longRunTicks:10000,ports:['pulse0','pulse1']}
  }};
}

function twinSevens() {
  const id = '06-twin-sevens', title = '同值之证';
  const b = new Board(id, title, 18, 12);
  b.src('data', 2, 5); b.src('choice', 5, 2, 1); b.node('fork', 'gate', 5, 5);
  b.node('upper', 'delay', 8, 5, 1); b.node('lower', 'delay', 8, 8, 1);
  b.node('merge', 'track', 12, 5); b.out('out', 15, 5);
  b.wire('data', 'F', 'fork').wire('choice', 'F', 'fork', 'L');
  b.wire('fork', 'F', 'upper').wire('fork', 'R', 'lower');
  b.wire('upper', 'F', 'merge').wire('lower', 'F', 'merge', 'R').wire('merge', 'F', 'out');
  const good = b.build();
  const latency = [0, 1].map(choice => {
    const e = simulate(good, [input('data', 7), input('choice', choice)], 64);
    if (e.faults.length || e.outputs.length !== 1) throw Error('Twin Sevens construction fault');
    return e.outputs[0].tick;
  });
  const balanced = Math.max(...latency) + 2;
  const upper = 1 + balanced - latency[0], lower = 1 + balanced - latency[1];
  patch(good, 8, 5, { p: upper }); patch(good, 8, 8, { p: lower });
  const bad = clone(good);
  patch(bad, 8, 5, { p: upper - 1 }); patch(bad, 8, 8, { p: lower + 1 });
  const framePair = gap => [input('data', 7), input('choice', 1), input('data', 7, gap), input('choice', 0, gap)];
  return { good, bad, info: {
    id, title, subtitle: 'THE WEIGHT OF LINEAGE',
    brief: '两份记录都写着 7、7，甚至抵达拍也相同。沿着每次抵达回看，确认是哪一次注入走到了出口。',
    discovery: '在对照规则中开启来源，再点击首次分歧，分别追踪两边的第一滴。保持两滴的容量都为 7。',
    repairGoal: '出口按 data 的注入顺序保留每一滴及配对的 choice 来源。只调整两个储时室，使疏密不同的输入都保持次序。',
    allowed: ['delay'], editable: [{x: 8, y: 5}, {x: 8, y: 8}], focus: {x: 9, y: 6},
    ordinary: framePair(1), witness: framePair(1), budget: 64, ordinaryBudget: 64, witnessBudget: 64,
    initialComparison: {matchValue: true, matchTick: false, matchLineage: false, ports: ['out']},
    comparison: {matchValue: true, matchTick: false, matchLineage: true, ports: ['out']}, timingFault: true,
    hypotheses: [{id: 'lineage', text: '短路上的第二滴先进入合流轨。'}, {id: 'charge', text: '其中一滴的容量被改写。'}, {id: 'loss', text: '第一滴消失，第二滴被复制。'}], answer: 'lineage',
    hint: '分别只送一帧，测量 choice 为 0 和 1 时的出口拍。匹配总路程所需的拍数。',
    explanation: '两条支路各自保留容量，但后来出发的 7 提早到达合流轨。它带着第二次 data 和第二次 choice 的来源。两边的出口记录逐项相同；追踪来源才会显出交换。共同增加两边的传播延时仍能保序。',
    searchDomain: {family: 'one or two 7-charge frames, choices in {0,1}', gaps: [0, 1, 2, 4, 8], order: 'frame count, gap, choice bit pattern'}
  } };
}

export async function buildInvestigations() {
  await mkdir(root+'investigations',{recursive:true});
  const built=[permission(),crossing(),overtake(),await mux(),returns(),twinSevens()], catalog=[],contracts={};
  for(const {good,bad,info} of built){
    const file=`investigations/${info.id}.faulty.json`,referenceFile=`investigations/${info.id}.reference.json`;
    good.meta={...good.meta,id:info.id,title:info.title,edition:'reference'};bad.meta={...bad.meta,id:info.id,title:info.title,edition:'fault reconstruction'};
    const e=simulate(good,info.witness,info.witnessBudget);if(e.faults.length)throw Error(info.id+' reference fault '+JSON.stringify(e.faults));
    const m={...metrics(good),cycles:Math.max(0,...e.outputs.filter(x=>!x.port.startsWith('_')).map(x=>x.tick))};
    catalog.push({...info,file,referenceFile,width:good.width,height:good.height,referenceMetrics:m});
    const editable=new Set(info.editable.map(c=>`${c.x},${c.y}`));
    contracts[info.id]={width:good.width,height:good.height,seeds:clone(good.seeds??[]),fixedCells:good.cells.filter(c=>!editable.has(`${c.x},${c.y}`)).map(clone)};
    await writeFile(root+file,JSON.stringify(bad,null,2)+'\n');await writeFile(root+referenceFile,JSON.stringify(good,null,2)+'\n');
    console.log(info.id,good.cells.length,'tiles',m.cycles,'last witness output');
  }
  await writeFile(root+'src/investigation-catalog.mjs','// Generated material contracts; no execution logic. Regenerate with tools/build-investigations.mjs.\nexport const CASES = '+JSON.stringify(catalog,null,2)+';\nexport const CONTRACTS = '+JSON.stringify(contracts,null,2)+';\n');
  return catalog;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await buildInvestigations();
