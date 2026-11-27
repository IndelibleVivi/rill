import { Engine, metrics, validateBlueprint } from './engine.mjs';
import { LEVELS, FSM_TABLES } from './fixtures.mjs';

// This module is the independent oracle. It never participates in Engine.step().
const canonical=v=>Array.isArray(v)?v.map(canonical):(v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v);
const eq=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const streams=e=>{let s={};for(let o of e.outputs){if(o.port.startsWith('_'))continue;(s[o.port]??=[]).push(o.value);}return s;};
function simulate(bp,events,budget){let e=new Engine(bp,{trace:false});for(let v of events)e.schedule(v.port,v.value,v.at??0);e.run(budget);return e;}
function result(bp,id){let m;try{m=metrics(bp);}catch(error){return{id,ok:false,passed:0,total:1,failures:[{test:'blueprint validation',message:error.message}],metrics:{},checks:[]};}return{id,ok:true,passed:0,total:0,failures:[],metrics:{...m,cycles:0},checks:[]};}
function check(r,name,pass,detail){r.total++;if(pass)r.passed++;else{r.ok=false;if(r.failures.length<20)r.failures.push({test:name,...(typeof detail==='string'?{message:detail}:detail)});} }
function drained(r,e,name){check(r,name,e.snapshot().pending===0&&e.snapshot().waiting===0,{pending:e.snapshot().pending,waiting:e.snapshot().waiting});}
function record(r,e,name,budget){let ok=e.faults.length===0;check(r,`${name}: engine safety`,ok,{faults:e.faults});let last=Math.max(0,...e.outputs.filter(o=>!o.port.startsWith('_')).map(o=>o.tick));r.metrics.cycles=Math.max(r.metrics.cycles,last);r.checks.push({name,budget,lastOutput:last,outputCount:e.outputs.filter(o=>!o.port.startsWith('_')).length,emissions:e.snapshot().emissions});return ok;}
function matching(r,e,expected,name){let actual=streams(e);for(let p of Object.keys(expected))actual[p]??=[];check(r,name,eq(actual,expected),{expected,actual});}
function safeRun(bp,id,fn){let r=result(bp,id);if(!r.ok)return r;try{fn(r);}catch(error){check(r,'verification exception',false,error.message);}r.ok=r.failures.length===0&&r.passed===r.total;return r;}
export function runMaster(id,bp,options={}){
 return safeRun(bp,id,r=>{
  if(id==='mux'){
   let cases=[];for(let select of [0,1])for(let a of [0,1,255,65535])for(let b of [0,2,255])for(let skew of [0,1,7])cases.push({a,b,select,skew});let events=cases.flatMap((v,i)=>[{port:'a',value:v.a,at:i*256+v.skew},{port:'b',value:v.b,at:i*256+7-v.skew},{port:'select',value:v.select,at:i*256+3}]);let budget=cases.length*256+240,e=simulate(bp,events,budget);record(r,e,'72 skewed selector frames',budget);let actual=streams(e);check(r,'one selected output per frame',Object.keys(actual).join()==='out'&&actual.out?.length===cases.length,{expected:cases.length,actual:actual.out?.length??0});drained(r,e,'all 72 mux frames fully drained');cases.forEach((v,i)=>check(r,`mux ${i}: s=${v.select}, a=${v.a}, b=${v.b}, skew=${v.skew}`,actual.out?.[i]===(v.select?v.b:v.a),{expected:v.select?v.b:v.a,actual:actual.out?.[i]}));
   let burst=[],expected=[];for(let i=0;i<64;i++){let a=(i*89)%1021,b=(i*137+3)%1021,c=i%4;burst.push({port:'a',value:a,at:i*3+7},{port:'b',value:b,at:i*3},{port:'select',value:c,at:i*3+3});expected.push(c===0?a:b);}let dense=simulate(bp,burst,600);record(r,dense,'64 densely overlapping frames',600);matching(r,dense,{out:expected},'phase-matched outputs never overtake');check(r,'one selected and one discarded result per dense frame',dense.outputs.length===128);drained(r,dense,'dense mux buffers fully drained');
   let wait=simulate(bp,[{port:'a',value:11,at:0},{port:'b',value:19,at:0}],180);record(r,wait,'missing control must wait',180);matching(r,wait,{},'no output without a control token');
   for(let s of [0,1]){let events=[{port:'a',value:11,at:0},{port:'b',value:19,at:4},{port:'select',value:s,at:150}],e=simulate(bp,events,400);record(r,e,`late control ${s}`,400);matching(r,e,{out:[s?19:11]},`late control ${s} releases selected data`);check(r,`late control ${s} cannot travel backward in time`,e.outputs.filter(o=>o.port==='out').every(o=>o.tick>150));}
  }else if(id==='adder'){
   let cases=[];for(let a=0;a<16;a++)for(let b=0;b<16;b++)for(let c=0;c<2;c++)cases.push({a,b,c});let events=[];cases.forEach((v,i)=>{for(let bit=0;bit<4;bit++){events.push({port:`a${bit}`,value:(v.a>>bit)&1,at:i*2},{port:`b${bit}`,value:(v.b>>bit)&1,at:i*2+1});}events.push({port:'cin',value:v.c,at:i*2+3});});let budget=cases.length*2+500,e=simulate(bp,events,budget);record(r,e,'all 512 four-bit additions in a live pipeline',budget);let a=streams(e);check(r,'exactly five result lanes',eq(Object.keys(a).sort(),['cout','s0','s1','s2','s3']));check(r,'every lane has 512 results',Object.values(a).every(v=>v.length===512));cases.forEach((v,i)=>{let expected=v.a+v.b+v.c,got=(a.s0?.[i]??NaN)+2*(a.s1?.[i]??NaN)+4*(a.s2?.[i]??NaN)+8*(a.s3?.[i]??NaN)+16*(a.cout?.[i]??NaN);let digits=['s0','s1','s2','s3','cout'].map(p=>a[p]?.[i]),canonical=digits.every((digit,bit)=>digit===((expected>>bit)&1));check(r,`${v.a} + ${v.b} + ${v.c}`,expected===got&&canonical,{expected,actual:got,digits});});
   drained(r,e,'adder transaction buffers fully drained');
   let wave=simulate(bp,[...Array.from({length:4},(_,i)=>({port:`a${i}`,value:1,at:0})),...Array.from({length:4},(_,i)=>({port:`b${i}`,value:0,at:0})),{port:'cin',value:1,at:0}],480);record(r,wave,'full carry wave 15 + 0 + 1',480);matching(r,wave,{s0:[0],s1:[0],s2:[0],s3:[0],cout:[1]},'full carry wave exact bits');let times=['s0','s1','s2','s3','cout'].map(p=>wave.outputs.find(o=>o.port===p)?.tick);check(r,'carry proceeds strictly through four successive stages',times.every((t,i)=>i===0||t>times[i-1]),{ticks:times});r.carryTrace=times;
  }else if(id==='sorter'){
   let cases=[];for(let a=0;a<8;a++)for(let b=0;b<8;b++)for(let c=0;c<8;c++)cases.push([a,b,c]);cases.push([0,0,0],[65535,0,65535],[65535,65535,65535],[42,3,17],[7,2,1]);let events=cases.flatMap((v,i)=>['a','b','c'].map((port,j)=>({port,value:v[j],at:i*2+[0,3,9][j]}))),budget=cases.length*2+450,e=simulate(bp,events,budget);record(r,e,'517 continuous staggered sorting frames',budget);let a=streams(e);check(r,'three exact result lanes',eq(Object.keys(a).sort(),['high','low','mid']));check(r,'every lane retains all frames',Object.values(a).every(v=>v.length===cases.length));cases.forEach((v,i)=>{let want=[...v].sort((a,b)=>a-b),got=[a.low?.[i],a.mid?.[i],a.high?.[i]];check(r,`sort frame ${i}: ${v.join(',')}`,eq(want,got),{expected:want,actual:got});});drained(r,e,'sorter transaction buffers fully drained');
  }else if(id==='rhythm'){
   let periods=[11,13,17],budget=4868,e=simulate(bp,[],budget);record(r,e,'two exact joint periods plus onset',budget);check(r,'only three tick-zero seeds',eq(bp.seeds,[{port:'seed0',value:1,at:0},{port:'seed1',value:2,at:0},{port:'seed2',value:3,at:0}]));for(let i=0;i<3;i++){let expected=[];for(let t=5;t<budget;t+=periods[i])expected.push({port:`pulse${i}`,value:i+1,tick:t});let actual=e.outputs.filter(o=>o.port===`pulse${i}`);check(r,`tide ${i}: every exact event over ${budget} ticks`,eq(actual,expected),{period:periods[i],expectedCount:expected.length,actualCount:actual.length});}check(r,'no extra output lanes',e.outputs.every(o=>/^pulse[0-2]$/.test(o.port)));let counts=e.snapshot();check(r,'bounded recurrent state',counts.pending+counts.waiting<=6,{pending:counts.pending,waiting:counts.waiting});r.periods=periods;r.jointPeriod=2431;
  }else if(FSM_TABLES[id]){
   const table=FSM_TABLES[id],maxLength=options.quick?4:7;let words=[[]];for(let len=1;len<=maxLength;len++)for(let n=0;n<2**len;n++)words.push(Array.from({length:len},(_,i)=>(n>>(len-i-1))&1));let maxCycles=0,totalSymbols=0;
   for(let w of words){let e=simulate(bp,w.map((value,i)=>({port:'bit',value,at:i})),(w.length+1)*700),q=table.start,expected={match:[],q:[]};for(let b of w){expected.match.push(table.outputs[q][b]);q=table.transitions[q][b];expected.q.push(q);}let actual=streams(e);actual.match??=[];actual.q??=[];let pass=e.faults.length===0&&eq(actual,expected)&&e.snapshot().pending===0&&e.snapshot().waiting===1;check(r,`word ${w.join('')||'ε'}`,pass,{expected,actual,faults:e.faults});maxCycles=Math.max(maxCycles,...e.outputs.map(o=>o.tick));totalSymbols+=w.length;}
   let word=Array.from({length:128},(_,i)=>((i*73+19)^(i>>2))&1),e=simulate(bp,word.map((value,i)=>({port:'bit',value,at:i})),130*700),q=table.start,expected={match:[],q:[]};for(let b of word){expected.match.push(table.outputs[q][b]);q=table.transitions[q][b];expected.q.push(q);}record(r,e,'128-symbol queued stream',130*700);matching(r,e,expected,'long queued stream preserves spatial state');check(r,'one resting state token and no pending delivery',e.snapshot().waiting===1&&e.snapshot().pending===0,{waiting:e.snapshot().waiting,pending:e.snapshot().pending});r.metrics.cycles=Math.max(r.metrics.cycles,maxCycles);r.words=words.length;r.symbols=totalSymbols+128;r.stateCount=table.states;
  }else throw Error(`Unknown master ${id}`);
 });
}
function anchorEqual(a,b){return a&&a.x===b.x&&a.y===b.y&&a.type===b.type&&(a.dir??0)===(b.dir??0)&&a.label===b.label&&(a.p??null)===(b.p??null);}
export function runLevel(id,bp,options={}){
 return safeRun(bp,id,r=>{
  const level=LEVELS.find(l=>l.id===id);if(!level)throw Error(`Unknown level ${id}`);
  let fixed=new Map(level.anchors.map(c=>[`${c.x},${c.y}`,c])),valid=true;
  if(bp.width!==level.width||bp.height!==level.height){check(r,'fixed board dimensions',false,'Challenge size cannot be changed');return;}
  for(let a of level.anchors){let found=bp.cells.find(c=>c.x===a.x&&c.y===a.y);if(!anchorEqual(found,a)){check(r,'fixed I/O anchors',false,{anchor:a});valid=false;}}
  for(let c of bp.cells)if(!fixed.has(`${c.x},${c.y}`)&&!level.allowed.includes(c.type)){check(r,'permitted tiles',false,`${c.type} is not available in this chamber`);valid=false;}
  if(!eq(bp.seeds??[],level.seeds)){check(r,'fixed seed contract',false,'Seeds cannot be added, removed, or changed');valid=false;}
  if(!valid)return;
  check(r,'fixed anchors, seeds and permitted tiles',true);
  if(level.kind==='route'||level.kind==='echo'){
   let values=[0,1,2,7,255,65535],e=simulate(bp,values.map((value,i)=>({port:'in',value,at:i*3})),level.budget);record(r,e,'six values including zero and large charge',level.budget);let want=level.kind==='route'?{out:values}:{upper:values,lower:values};matching(r,e,want,'complete ordered output streams');drained(r,e,'completed task has no hidden queued droplets');
  }else if(level.kind==='fuse'){
   for(let [a,b,ta,tb] of [[0,0,0,0],[0,9,1,19],[7,0,23,2],[6,13,0,11],[255,65535,9,0]]){let e=simulate(bp,[{port:'a',value:a,at:ta},{port:'b',value:b,at:tb}],level.budget);record(r,e,`rendezvous ${a}+${b}`,level.budget);matching(r,e,{sum:[a+b]},`rendezvous ${a}+${b} exact`);drained(r,e,'rendezvous drains both inputs');}
   let e=simulate(bp,[{port:'a',value:4,at:0}],level.budget);record(r,e,'unmatched input',level.budget);matching(r,e,{},'waits for missing partner');
  }else if(level.kind==='carry'){
   for(let a=0;a<=1;a++)for(let b=0;b<=1;b++)for(let c=0;c<=1;c++){let e=simulate(bp,[{port:'a',value:a,at:0},{port:'b',value:b,at:3},{port:'cin',value:c,at:7}],level.budget),n=a+b+c;record(r,e,`${a}+${b}+${c}`,level.budget);matching(r,e,{sum:[n%2],carry:[Math.floor(n/2)]},`three-bit sum ${a}${b}${c}`);drained(r,e,'all three bits consumed');}
  }else if(level.kind==='gate'){
   for(let control of [0,1,7])for(let data of [0,1,255]){let e=simulate(bp,[{port:'data',value:data,at:0},{port:'control',value:control,at:11}],level.budget);record(r,e,`branch ${control}/${data}`,level.budget);matching(r,e,{[control===0?'zero':'nonzero']:[data]},`exactly one branch ${control}/${data}`);drained(r,e,'controlled frame fully consumed');}
  }else if(level.kind==='rhythm'){
   let e=simulate(bp,[],134);record(r,e,'single seed, eight returns',134);let expected=Array.from({length:9},(_,i)=>({port:'pulse0',value:1,tick:5+16*i})).filter(o=>o.tick<134);check(r,'pulse0 at 5 + 16k only',eq(e.outputs,expected),{expected,actual:e.outputs});check(r,'bounded feedback storage',e.snapshot().pending+e.snapshot().waiting<=2);
  }
 });
}
