/** Trusted investigation contracts and bounded experiments. Nothing here executes inside a tile. */
import { Engine, metrics, validateBlueprint } from './engine.mjs';
import { compareOutputs, comparisonContract } from './chronicle.mjs';
import { observePair } from './observation.mjs';
import { runMaster } from './verify.mjs';
import { CASES, CONTRACTS } from './investigation-catalog.mjs';
export { CASES };

const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
const equal = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const physical = c => c && ({x:c.x,y:c.y,type:c.type,dir:c.dir??0,...(['delay','sieve','stamp'].includes(c.type)?{p:c.p??(c.type==='sieve'?2:1)}:{}),...(['source','sink'].includes(c.type)?{label:c.label}:{})});
const position = c => `${c.x},${c.y}`;
const input = (port,value,at=0) => ({port,value,at});

export function getInvestigation(id) {
  const c = CASES.find(c=>c.id===id); if (!c) throw new TypeError(`Unknown investigation: ${id}`); return c;
}

export function validateInvestigation(id,bp) {
  const c=getInvestigation(id), contract=CONTRACTS[id]; validateBlueprint(bp);
  if(bp.width!==contract.width||bp.height!==contract.height)throw new TypeError('调查台的尺寸固定。');
  if(!equal(bp.seeds??[],contract.seeds))throw new TypeError('初始种子固定；不得注入预制答案。');
  const fixed=new Map(contract.fixedCells.map(c=>[position(c),c])),editable=new Set(c.editable.map(position)),actual=new Map(bp.cells.map(c=>[position(c),c]));
  for(const [key,cell] of fixed)if(!equal(physical(actual.get(key)),physical(cell)))throw new TypeError(`维修区外的材料和端口固定：${key}`);
  for(const cell of bp.cells){
    const key=position(cell); if(fixed.has(key))continue;
    if(!editable.has(key))throw new TypeError(`不能在维修区外增加材料：${key}`);
    if(!c.allowed.includes(cell.type))throw new TypeError(`本次维修不提供 ${cell.type}`);
    if(cell.type==='delay'&&(cell.p??1)>256)throw new TypeError('维修储时室的额外延迟须在 1–256 ticks 内。');
  }
  return true;
}

export function simulateInvestigation(bp,inputs,budget,options={}) {
  if(!Number.isSafeInteger(budget)||budget<0||budget>100000)throw new TypeError('Investigation horizon must be 0..100000');
  if(!Array.isArray(inputs)||inputs.length>4096)throw new TypeError('Too many input droplets');
  const e=new Engine(bp,{trace:false,...options});for(const x of inputs)e.schedule(x.port,x.value,x.at??0);e.run(budget);return e;
}

export function compareInvestigationOutputs(left,right,comparison={timing:'sequence'}) {
  // The archived investigation CLI uses "time" and "missing" in its JSON reports.
  const result=compareOutputs(left,right,comparison);
  const differences=result.differences.map(d=>({...d,reason:d.reason.startsWith('missing-')?'missing':d.reason==='timing'?'time':d.reason}));
  return {...result,first:differences[0]??null,differences};
}

const streams=e=>{const s={};for(const o of e.outputs)if(!o.port.startsWith('_'))(s[o.port]??=[]).push(o.value);return s;};
function check(r,name,pass,detail={}){r.total++;if(pass)r.passed++;else {r.ok=false;if(r.failures.length<24)r.failures.push({test:name,...detail});}}
function record(r,e,name,budget){const outs=e.outputs.filter(o=>!o.port.startsWith('_'));const last=Math.max(0,...outs.map(o=>o.tick));r.metrics.cycles=Math.max(r.metrics.cycles,last);r.checks.push({name,budget,lastOutput:last,outputCount:outs.length,emissions:e.snapshot().emissions});check(r,name+': physical safety',e.faults.length===0,{faults:e.faults});}
function values(r,e,expected,name){const actual=streams(e);for(const port of Object.keys(expected))actual[port]??=[];check(r,name,equal(actual,expected),{expected,actual});}
function drained(r,e,name){const s=e.snapshot();check(r,name,s.waiting===0&&s.pending===0,{waiting:s.waiting,pending:s.pending});}
function orderedInputs(events,port){return events.map((e,i)=>({...e,i})).filter(e=>e.port===port).sort((a,b)=>a.at-b.at||a.i-b.i);}

function verifyTwinSevens(r, bp) {
  const frames = (data, choices, gap, skew = 0) => data.flatMap((charge, i) =>
    [input('data', charge, i * gap - Math.min(0, skew)), input('choice', choices[i], i * gap + Math.max(0, skew))]);
  const scenarios = [
    ['no input', []], ['data alone', [input('data', 7)]], ['choice alone', [input('choice', 0)]],
    ['single upper zero', frames([0], [0], 0)], ['single lower safe integer', frames([Number.MAX_SAFE_INTEGER], [3], 0)],
    ['equal close sevens take opposite paths', frames([7, 7], [1, 0], 1)],
    ['equal close sevens with opposite choices', frames([7, 7], [0, 1], 1)],
    ['equal simultaneous pairs queue at both inlets', frames([7, 7], [1, 0], 0)],
    ['equal widely spaced sevens', frames([7, 7], [1, 0], 8)],
    ['data waits for choices', frames([0, 17, 0, 7], [1, 0, 2, 0], 1, 9)],
    ['choices wait for data', frames([7, Number.MAX_SAFE_INTEGER, 1, 7], [0, 2, 0, 2], 1, -9)],
    ['dense burst with repeated values', frames(Array.from({length: 32}, (_, i) => i % 3 ? 7 : 0), Array.from({length: 32}, (_, i) => i % 2), 0)],
    ['schedule order differs from physical input order', [input('data', 9, 2), input('choice', 1, 2), input('data', 7), input('choice', 0)]],
  ];
  // Origins are assigned per inlet when scheduled. The independent oracle then pairs each inlet FIFO.
  for (const [name, events] of scenarios) {
    const budget = 320, engine = simulateInvestigation(bp, events, budget, {provenance: true, journalLimit: 8});
    const data = orderedInputs(events, 'data'), choices = orderedInputs(events, 'choice');
    const ordinals = new Map(), origins = events.map(({port}) => {
      const ordinal = ordinals.get(port) ?? 0;
      ordinals.set(port, ordinal + 1);
      return `${port}#${ordinal}`;
    });
    const size = Math.min(data.length, choices.length);
    const expected = data.slice(0, size).map(({value, i}, ordinal) =>
      ({port: 'out', value, origins: [origins[choices[ordinal].i], origins[i]].sort()}));
    const actual = engine.outputs.map(({port, value}, index) => {
      const lineage = engine.outputLineage(index);
      return {port, value, origins: lineage.complete ? lineage.roots.map(root => root.origin).sort() : null};
    });
    record(r, engine, name, budget);
    check(r, name + ': unchanged charges and FIFO origin pairs', equal(actual, expected), {expected, actual});
    const state = engine.snapshot();
    check(r, name + ': only unmatched input remains', state.waiting === Math.abs(data.length - choices.length) && state.pending === 0);
  }
}

/** The oracle is specified independently of the authored reference grid. */
export function runInvestigation(id,bp) {
  const c=getInvestigation(id);let m;
  try{m=metrics(bp);}catch(error){return{id,ok:false,passed:0,total:1,failures:[{test:'valid material grid',message:error.message}],checks:[],metrics:{}};}
  const r={id,ok:true,passed:0,total:0,failures:[],checks:[],metrics:{...m,cycles:0}};
  try{validateInvestigation(id,bp);check(r,'fixed geometry, ports, seeds and legal repair materials',true);}catch(error){check(r,'trusted repair contract',false,{message:error.message});return r;}
  try {
    if(id==='01-permission') {
      for(const value of [0,1,7,255,Number.MAX_SAFE_INTEGER])for(const release of [0,1,9])for(const [td,tr] of [[0,0],[0,15],[17,0]]){
        const e=simulateInvestigation(bp,[input('data',value,td),input('release',release,tr)],180),name=`data ${value}; release ${release}; clocks ${td}/${tr}`;
        record(r,e,name,180);values(r,e,{out:[value]},name+': unchanged payload');drained(r,e,name+': consumed pair');
        check(r,name+': cannot leave before permission',e.outputs.filter(o=>o.port==='out').every(o=>o.tick>tr));
      }
      for(const port of ['data','release']){const e=simulateInvestigation(bp,[input(port,0)],180);record(r,e,`missing partner for ${port}`,180);values(r,e,{},'one real zero droplet must wait');check(r,'exactly one held droplet',e.snapshot().waiting===1&&e.snapshot().pending===0);}
      const events=Array.from({length:64},(_,i)=>[input('data',i%5===0?0:i*37,i*2),input('release',(i*11)%13,i*2+17)]).flat(),e=simulateInvestigation(bp,events,360);
      record(r,e,'64 skewed permission pairs',360);values(r,e,{out:orderedInputs(events,'data').map(x=>x.value)},'FIFO preserves every payload');drained(r,e,'permission burst drains');
    } else if(id==='02-crossing') {
      const scenarios=[];
      for(const w of [0,1,255,Number.MAX_SAFE_INTEGER])for(const n of [0,7,Number.MAX_SAFE_INTEGER])for(const skew of [0,1,9])scenarios.push([input('west',w),input('north',n,skew)]);
      scenarios.push([input('north',0)], [input('west',0)], []);
      scenarios.push(Array.from({length:64},(_,i)=>[input('west',i%3===0?0:i,i),input('north',i%5===0?0:100-i,i+3)]).flat());
      scenarios.push([input('west',2,0),input('west',3,0),input('north',4,0),input('north',5,0)]);
      scenarios.forEach((events,index)=>{
        const e=simulateInvestigation(bp,events,96),expected=[];
        for(const [source,sink] of [['west','east'],['north','south']]){let last=-1;for(const x of orderedInputs(events,source)){last=Math.max(x.at,last+1);expected.push({port:sink,value:x.value,tick:last+8});}}
        record(r,e,`independent crossing ${index}`,96);const cmp=compareInvestigationOutputs(e.outputs,expected,c.comparison);check(r,'each packet keeps its own straight lane and latency',cmp.equal,{first:cmp.first});drained(r,e,'crossing drains independently');
      });
    } else if(id==='03-overtake') {
      for(let n=1;n<=4;n++)for(let bits=0;bits<2**n;bits++)for(const gap of [0,1,7,80]){
        const events=[];for(let i=0;i<n;i++){events.push(input('data',i===0?0:i*17,i*gap),input('choice',(bits>>i)&1,i*gap));}
        const budget=(n-1)*gap+200,e=simulateInvestigation(bp,events,budget),name=`${n} frames; choices ${bits}; gap ${gap}`;
        record(r,e,name,budget);values(r,e,{out:orderedInputs(events,'data').map(x=>x.value)},'frame order survives alternate paths');drained(r,e,'branch transactions drain');
      }
      const events=Array.from({length:96},(_,i)=>[input('data',i%7===0?0:i*19,i),input('choice',i%3===0?0:7,i+11)]).flat(),e=simulateInvestigation(bp,events,400);
      record(r,e,'96 queued and skewed branch frames',400);values(r,e,{out:orderedInputs(events,'data').map(x=>x.value)},'queued choices preserve every frame');drained(r,e,'dense branch drains');
      const wait=simulateInvestigation(bp,[input('data',Number.MAX_SAFE_INTEGER)],200);record(r,wait,'missing choice',200);values(r,wait,{},'no output without choice');
      for(const choice of [0,1,7]){const one=simulateInvestigation(bp,[input('data',Number.MAX_SAFE_INTEGER),input('choice',choice,31)],250);record(r,one,'safe integer through each branch',250);values(r,one,{out:[Number.MAX_SAFE_INTEGER]},'branch preserves safe integer');drained(r,one,'large payload drains');}
    } else if(id==='04-mux') {
      const existing=runMaster('mux',bp);r.passed+=existing.passed;r.total+=existing.total;r.failures.push(...existing.failures);r.checks.push(...existing.checks);r.metrics.cycles=Math.max(r.metrics.cycles,existing.metrics.cycles);
      for(const select of [0,1]){const e=simulateInvestigation(bp,[input('a',Number.MAX_SAFE_INTEGER),input('b',Number.MAX_SAFE_INTEGER-1),input('select',select,9)],600);record(r,e,'safe-integer MUX frame',600);values(r,e,{out:[select?Number.MAX_SAFE_INTEGER-1:Number.MAX_SAFE_INTEGER]},'no hidden numeric corruption');drained(r,e,'safe-integer frame drains');}
    } else if(id==='05-returns') {
      const budget=10000,e=new Engine(bp,{trace:true});let maxLive=0,maxHistory=0,progress=true;
      for(let tick=0;tick<budget;tick++){e.step();const s=e.snapshot();maxLive=Math.max(maxLive,s.waiting+s.pending);maxHistory=Math.max(maxHistory,e.history.length);if(e.halted||e.tick!==tick+1){progress=false;break;}}
      record(r,e,'10,000 actual recurrent ticks',budget);check(r,'clock advances throughout the run',progress,{tick:e.tick});
      for(let i=0;i<2;i++){const expected=[];for(let tick=5;tick<budget;tick+=c.art.periods[i])expected.push({port:`pulse${i}`,value:i+1,tick});check(r,`all pulse${i} events have period ${c.art.periods[i]}`,equal(e.outputs.filter(o=>o.port===`pulse${i}`),expected),{expectedCount:expected.length,actualCount:e.outputs.filter(o=>o.port===`pulse${i}`).length});}
      check(r,'no additional public or drain outputs',e.outputs.every(o=>/^pulse[01]$/.test(o.port)));check(r,'live physical state stays at most four droplets',maxLive<=4,{maxLive});check(r,'observational history respects engine cap',maxHistory<=8192,{maxHistory});
      const a=new Set(e.outputs.filter(o=>o.port==='pulse0').map(o=>o.tick)),together=e.outputs.filter(o=>o.port==='pulse1'&&a.has(o.tick)).map(o=>o.tick),expected=[];for(let tick=5;tick<budget;tick+=323)expected.push(tick);
      check(r,'joint phase returns at T5+323k',equal(together,expected),{actual:together});
      r.longRun={ticks:budget,maxLiveDroplets:maxLive,maxHistoryEvents:maxHistory,outputEvents:e.outputs.length,recording:'history bounded; output archive intentionally retains observed outputs for this finite experiment'};
    } else if(id==='06-twin-sevens') {
      verifyTwinSevens(r,bp);
    }
  }catch(error){check(r,'acceptance execution',false,{message:error.message});}
  r.ok=r.passed===r.total&&r.failures.length===0;return r;
}

/** The finite declared family, in the exact order used for the bounded minimum. */
export function investigationCandidates(id) {
  const c=getInvestigation(id),items=[];
  const add=(inputs,budget=c.budget,key={})=>items.push({inputs,budget,key});
  if(id==='01-permission')for(const data of [0,1,2])for(const release of [0,1,2])for(const at of [0,9])add([input('data',data),input('release',release,at)],c.budget,{data,release,at});
  else if(id==='02-crossing'){
    for(const west of [0,1])add([input('west',west)],c.budget,{count:1,west});
    for(const west of [0,1])for(const north of [0,1])for(const at of [0,1,9])add([input('west',west),input('north',north,at)],c.budget,{count:2,west,north,at});
  } else if(id==='03-overtake'||id==='04-mux'){
    for(const n of [1,2])for(const gap of n===1?[0]:c.searchDomain.gaps)for(let bits=0;bits<2**n;bits++){
      const events=[];for(let i=0;i<n;i++)if(id==='03-overtake')events.push(input('data',i,i*gap),input('choice',(bits>>i)&1,i*gap));else events.push(input('a',2*i,i*gap),input('b',2*i+1,i*gap),input('select',(bits>>i)&1,i*gap));
      add(events,c.budget,{frames:n,gap,bits});
    }
  } else if(id==='05-returns')for(let budget=6;budget<=80;budget++)add([],budget,{horizon:budget});
  else if(id==='06-twin-sevens') {
    for (const frames of [1, 2]) for (const gap of frames === 1 ? [0] : c.searchDomain.gaps) for (let bits = 0; bits < 2 ** frames; bits++) {
      const events = Array.from({length: frames}, (_, i) => [input('data', 7, i * gap), input('choice', (bits >> i) & 1, i * gap)]).flat();
      add(events, c.budget, {frames, gap, bits});
    }
  }
  return items;
}

export function findWitness(id,bp,reference) {
  const c=getInvestigation(id);validateBlueprint(bp);validateBlueprint(reference);
  const candidates=investigationCandidates(id);let checked=0;
  for(const candidate of candidates){
    const options={provenance:comparisonContract(c.comparison).matchLineage};
    const a=simulateInvestigation(bp,candidate.inputs,candidate.budget,options),b=simulateInvestigation(reference,candidate.inputs,candidate.budget,options);checked++;
    const comparison=observePair(a,b,c.comparison),faultDifference=!equal(a.faults,b.faults);
    if(comparison.equal===false||faultDifference)return{found:true,inputs:candidate.inputs,budget:candidate.budget,checked,domain:{...c.searchDomain,candidates:candidates.length},minimality:{kind:'first-in-declared-finite-order',earlierCandidatesVerified:checked-1,key:candidate.key,global:false},comparison,faults:{left:a.faults,right:b.faults}};
  }
  return{found:false,inputs:null,budget:c.budget,checked,domain:{...c.searchDomain,candidates:candidates.length},minimality:{kind:'exhausted-declared-finite-domain',global:false},comparison:null};
}
