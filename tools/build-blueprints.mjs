import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Engine, metrics } from '../src/engine.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const D=[[1,0],[0,1],[-1,0],[0,-1]], k=(x,y)=>`${x},${y}`;
class Heap{constructor(){this.a=[];}push(v){let a=this.a,i=a.length;a.push(v);while(i){let p=(i-1)>>1;if(a[p][0]<=v[0])break;a[i]=a[p];i=p;}a[i]=v;}pop(){let a=this.a,r=a[0],v=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1][0]<a[j][0])j++;if(a[j][0]>=v[0])break;a[i]=a[j];i=j;}a[i]=v;}return r;}}
export class Board {
 constructor(id,title,w,h){this.id=id;this.title=title;this.w=w;this.h=h;this.nodes=new Map;this.edges=[];this.seeds=[];this.annotations=[];}
 node(id,type,x,y,p,label,dir=0){if(this.nodes.has(id))throw Error(`Duplicate ${id}`);let c={x,y,type,dir};if(p!==undefined)c.p=p;if(label!==undefined)c.label=label;this.nodes.set(id,c);return id;}
 src(id,x,y,dir=0){return this.node(id,'source',x,y,undefined,id,dir);}
 out(id,x,y,dir=0){return this.node(id,'sink',x,y,undefined,id,dir);}
 wire(a,ap,b,bp='B'){this.edges.push([a,ap,b,bp]);return this;}
 seed(port,value,at=0){this.seeds.push({port,value,at});return this;}
 build(){
  const occupied=new Map([...this.nodes.values()].map(c=>[k(c.x,c.y),{cell:{...c},node:true}]));
  const side=(c,p)=>(c.dir+({F:0,R:1,B:2,L:3}[p]))%4;
  const reservations=new Map, ports=new Set;
  const edges=this.edges.map((e,i)=>{let a=this.nodes.get(e[0]),b=this.nodes.get(e[2]);if(!a||!b)throw Error(`Missing node ${e}`);let ad=side(a,e[1]),bs=side(b,e[3]);let sk=k(a.x+D[ad][0],a.y+D[ad][1]),tk=k(b.x+D[bs][0],b.y+D[bs][1]);for(let [key,port] of [[sk,`${e[0]}:${e[1]}`],[tk,`${e[2]}:${e[3]}`]]){if(ports.has(port))throw Error(`Port used twice ${port}`);ports.add(port);if(reservations.has(key))throw Error(`Pad overlap ${key}`);reservations.set(key,i);}return {i,a,b,ad,bd:(bs+2)%4,s:[a.x+D[ad][0],a.y+D[ad][1]],t:[b.x+D[bs][0],b.y+D[bs][1]]};});
  // Long feedback wires are routed last. Each runtime edge becomes ordinary adjacent cells.
  edges.sort((a,b)=>((Math.abs(a.s[0]-a.t[0])+Math.abs(a.s[1]-a.t[1]))-(Math.abs(b.s[0]-b.t[0])+Math.abs(b.s[1]-b.t[1]))));
  for(const e of edges){
   const {s,t,ad,bd}=e, heap=new Heap, dist=new Map,parent=new Map;
   const sid=((s[1]*this.w+s[0])*4+ad), heuristic=(x,y)=>100*(Math.abs(x-t[0])+Math.abs(y-t[1]));
   dist.set(sid,0);heap.push([heuristic(...s),sid]);let found=-1;
   while(heap.a.length){let [f,id]=heap.pop(),hd=id%4,cell=(id-hd)/4,x=cell%this.w,y=(cell-x)/this.w,g=dist.get(id);if(f!==g+heuristic(x,y))continue;let here=occupied.get(k(x,y));if(x===t[0]&&y===t[1]&&bd!==(hd+2)%4){found=id;break;}
    for(let d=0;d<4;d++){if(d===(hd+2)%4)continue;if(here&&d!==hd)continue;let nx=x+D[d][0],ny=y+D[d][1],key=k(nx,ny);if(nx<1||ny<1||nx>=this.w-1||ny>=this.h-1)continue;if(reservations.has(key)&&reservations.get(key)!==e.i)continue;let o=occupied.get(key);if(o&&(o.node||o.cross||!o.straight||o.axis===d%2))continue;let nid=((ny*this.w+nx)*4+d),ng=g+100+(d===hd?0:30)+(o?15:0);if(!dist.has(nid)||ng<dist.get(nid)){dist.set(nid,ng);parent.set(nid,id);heap.push([ng+heuristic(nx,ny),nid]);}}
   }
   if(found<0)throw Error(`Cannot route ${this.id}: ${this.edges[e.i].join(' ')} within ${this.w}x${this.h}`);
   let path=[];for(let id=found;;id=parent.get(id)){let hd=id%4,z=(id-hd)/4,x=z%this.w,y=(z-x)/this.w;path.push({x,y,hd});if(id===sid)break;}path.reverse();
   for(let i=0;i<path.length;i++){let v=path[i],out=i+1<path.length?path[i+1].hd:bd,key=k(v.x,v.y),old=occupied.get(key);if(old){occupied.set(key,{cell:{x:v.x,y:v.y,type:'cross',dir:0},cross:true});}else occupied.set(key,{cell:{x:v.x,y:v.y,type:'track',dir:out},straight:v.hd===out,axis:out%2});}
  }
  const cells=[...occupied.values()].map(o=>o.cell).sort((a,b)=>a.y-b.y||a.x-b.x);let maxX=Math.max(...cells.map(c=>c.x)),maxY=Math.max(...cells.map(c=>c.y));
  return {format:'rill/1',width:Math.max(maxX+3,16),height:Math.max(maxY+3,12),cells,seeds:this.seeds,meta:{id:this.id,title:this.title,annotations:this.annotations,components:[...this.nodes].map(([name,c])=>({name,x:c.x,y:c.y,type:c.type}))}};
 }
}
function makeMux(){
 let b=new Board('mux','选择之织 · Selector Weave',90,66);
 b.src('a',3,20);b.src('b',3,44);b.src('select',19,3);
 b.node('ea','echo',10,20);b.node('eb','echo',10,44);b.node('ready','hold',23,33);
 b.node('barrier','hold',30,9);b.node('fan','echo',40,9);
 b.node('ga','gate',42,20);b.node('gb','gate',42,44);
 b.node('phase-a','delay',56,20,1);b.node('phase-b','delay',56,55,1);
 b.node('merge','track',71,20);b.out('out',81,20);b.out('_a',47,30);b.out('_b',65,44);
 b.wire('a','F','ea').wire('b','F','eb').wire('ea','F','ga').wire('eb','F','gb');
 b.wire('ea','R','ready').wire('eb','R','ready','L').wire('select','F','barrier').wire('ready','F','barrier','L');
 b.wire('barrier','F','fan').wire('fan','F','ga','L').wire('fan','R','gb','L');
 b.wire('ga','F','phase-a').wire('phase-a','F','merge').wire('ga','R','_a');
 b.wire('gb','F','_b').wire('gb','R','phase-b').wire('phase-b','F','merge','L').wire('merge','F','out');
 b.annotations=[{x:19,y:28,text:'a ∩ b · READY'},{x:25,y:5,text:'THREE-WAY RENDEZVOUS'},{x:53,y:16,text:'PHASE MATCH'}];
 let bp=b.build(),times=[];
 for(let select of [0,1]){let e=new Engine(bp);for(let [port,value] of [['a',7],['b',9],['select',select]])e.schedule(port,value,0);e.run(500);if(e.faults.length)throw Error('MUX phase probe failed '+JSON.stringify(e.faults));times.push(e.outputs.find(o=>o.port==='out').tick);}
 let name=times[0]<times[1]?'phase-a':'phase-b',node=bp.meta.components.find(c=>c.name===name),cell=bp.cells.find(c=>c.x===node.x&&c.y===node.y);cell.p+=Math.abs(times[0]-times[1]);
 bp.meta.phaseMatchedLatency=Math.max(...times);return bp;
}
function makeAdder(){let b=new Board('adder','进位织机 · Carry Loom',68,93);b.src('cin',21,3);for(let i=0;i<4;i++){let y=14+i*18;b.src(`a${i}`,3,y);b.src(`b${i}`,12,y-7);b.node(`ab${i}`,'fuse',12,y);b.node(`sum${i}`,'fuse',26,y);b.node(`split${i}`,'sieve',40,y,2);b.out(`s${i}`,54,y);b.wire(`a${i}`,'F',`ab${i}`).wire(`b${i}`,'F',`ab${i}`,'L').wire(`ab${i}`,'F',`sum${i}`).wire(`sum${i}`,'F',`split${i}`).wire(`split${i}`,'F',`s${i}`);if(i===0)b.wire('cin','F',`sum0`,'L');else b.wire(`split${i-1}`,'R',`sum${i}`,'L');b.annotations.push({x:3,y:y-3,text:`BIT ${i} · 2^${i}`});}b.out('cout',44,82);b.wire('split3','R','cout');return b.build();}
function compare(b,id,x,y){b.node(id,'clash',x,y);b.node(id+'e','echo',x+7,y);b.node(id+'h','fuse',x+7,y+9);b.wire(id,'F',id+'e').wire(id+'e','R',id+'h','L').wire(id,'R',id+'h');return {low:[id+'e','F'],high:[id+'h','F'],a:[id,'B'],b:[id,'L']};}
function link(b,a,z){b.wire(a[0],a[1],z[0],z[1]);}
function makeSorter(){let b=new Board('sorter','有序雨 · Ordered Rain',100,69);b.src('a',3,14);b.src('b',14,3);b.src('c',40,16);let c1=compare(b,'first',14,14),c2=compare(b,'second',40,31),c3=compare(b,'third',67,14);link(b,['a','F'],c1.a);link(b,['b','F'],c1.b);link(b,c1.high,c2.a);link(b,['c','F'],c2.b);link(b,c1.low,c3.a);link(b,c2.low,c3.b);b.out('low',89,14);b.out('mid',89,23);b.out('high',75,49);link(b,c3.low,['low','B']);link(b,c3.high,['mid','B']);link(b,c2.high,['high','B']);b.annotations=[{x:12,y:9,text:'01 · a ↔ b'},{x:39,y:26,text:'02 · max ↔ c'},{x:66,y:9,text:'03 · two minima'}];return b.build();}
function manualRhythm(id,title,periods){let cells=[],seeds=[],annotations=[];for(let i=0;i<periods.length;i++){let x=3+i*13,y=6;const put=(dx,dy,type,dir=0,p,label)=>{let c={x:x+dx,y:y+dy,type,dir};if(p!==undefined)c.p=p;if(label)c.label=label;cells.push(c);};let port=`seed${i}`,out=`pulse${i}`;put(0,0,'source',0,undefined,port);put(1,0,'track');put(2,0,'track');put(3,0,'echo');put(4,0,'track');put(5,0,'sink',0,undefined,out);put(3,1,'track',1);put(3,2,'track',2);put(2,2,'delay',2,periods[i]-8);put(1,2,'track',3);put(1,1,'track',3);seeds.push({port,value:i+1,at:0});annotations.push({x,y:y-3,text:`τ = ${periods[i]}`});}return{format:'rill/1',width:periods.length*13+4,height:14,cells,seeds,meta:{id,title,annotations,periods}};}
export const TABLE_101={states:3,start:0,alphabet:2,transitions:[[0,1],[2,1],[0,1]],outputs:[[0,0],[0,0],[0,1]]};
export const TABLE_PARITY={states:2,start:0,alphabet:2,transitions:[[0,1],[1,0]],outputs:[[0,1],[1,0]]};
export function makeFSM(table,id='fsm',title='记忆路径 · Remembering Path'){
 if(!table||table.alphabet!==2)throw Error('Compiler supports a binary alphabet');if(!Number.isInteger(table.states)||table.states<1||table.states>8||!Number.isInteger(table.start)||table.start<0||table.start>=table.states)throw Error('FSM requires 1..8 states and a valid initial state');for(const key of ['transitions','outputs']){if(!Array.isArray(table[key])||table[key].length!==table.states||table[key].some(row=>!Array.isArray(row)||row.length!==2))throw Error('FSM table shape is invalid');}if(table.transitions.some(row=>row.some(q=>!Number.isInteger(q)||q<0||q>=table.states)))throw Error('FSM transition state is outside the state set');if(table.outputs.some(row=>row.some(o=>o!==0&&o!==1)))throw Error('FSM output must be binary');let depth=Math.ceil(Math.log2(table.states*2)),leaves=2**depth,H=leaves*11+18,W=depth*27+115;let b=new Board(id,title,W,H+30);let mid=12+(leaves-1)*5.5;
 b.src('state',3,Math.round(mid)+11);b.src('bit',27,3);b.node('state-in','track',13,Math.round(mid));b.node('double','echo',22,Math.round(mid));b.node('twice','fuse',32,Math.round(mid)+8);b.node('code','fuse',42,Math.round(mid)+8);b.wire('state','F','state-in').wire('state-in','F','double').wire('double','F','twice').wire('double','R','twice','L').wire('twice','F','code').wire('bit','F','code','L');b.seed('state',table.start);
 let leafNodes=[];
 function tree(level,index,codePrefix,parent){let span=leaves/(2**level),cy=Math.round(12+(index*span+(span-1)/2)*11),x=57+level*25;
  if(level===depth){let q=Math.floor(codePrefix/2),symbol=codePrefix%2,next=q<table.states?table.transitions[q][symbol]:0,out=q<table.states?table.outputs[q][symbol]:0;let id='leaf'+index;b.node(id,'stamp',x,cy,2*next+out);link(b,parent,[id,'B']);leafNodes.push([id,'F']);b.annotations.push({x:x-1,y:cy-2,text:q<table.states?`q${q}·${symbol} → q${next}/${out}`:'unused'});return;}
  let sid=`d${level}-${index}`,gid=`g${level}-${index}`;b.node(sid,'sieve',x,cy,2);b.node(gid,'gate',x+10,cy);link(b,parent,[sid,'B']);b.wire(sid,'F',gid,'L').wire(sid,'R',gid);tree(level+1,index*2,codePrefix,[gid,'F']);tree(level+1,index*2+1,codePrefix+(1<<level),[gid,'R']);
 }
 tree(0,0,0,['code','F']);
 let round=0;while(leafNodes.length>1){let next=[];for(let i=0;i<leafNodes.length;i+=2){let x=57+depth*25+12+round*10,span=2**(round+1),cy=Math.round(12+(i/2*span+(span-1)/2)*11),id=`merge${round}-${i/2}`;b.node(id,'track',x,cy);link(b,leafNodes[i],[id,'B']);link(b,leafNodes[i+1],[id,'L']);next.push([id,'F']);}leafNodes=next;round++;}
 let rx=57+depth*25+12+round*10;b.w=Math.max(b.w,rx+28);b.node('decode','sieve',rx,Math.round(mid),2);link(b,leafNodes[0],['decode','B']);b.out('match',rx+15,Math.round(mid));b.wire('decode','F','match');b.node('remember','echo',rx,Math.round(mid)+14);b.wire('decode','R','remember');b.out('q',rx+15,Math.round(mid)+14);b.wire('remember','F','q').wire('remember','R','state-in','L');let bp=b.build();bp.meta.table=table;bp.meta.compiler='finite binary Mealy machine → physical decision tree';return bp;
}
function campaignBoard(id,title,kind){let b=new Board(id,title,40,30);if(kind==='route'){b.src('in',3,5);b.out('out',17,12);b.wire('in','F','out');}if(kind==='echo'){b.src('in',3,8);b.node('e','echo',11,8);b.out('upper',23,8);b.out('lower',18,18);b.wire('in','F','e').wire('e','F','upper').wire('e','R','lower');}if(kind==='fuse'){b.src('a',3,10);b.src('b',11,3);b.node('f','fuse',11,10);b.out('sum',24,10);b.wire('a','F','f').wire('b','F','f','L').wire('f','F','sum');}if(kind==='carry'){b.src('a',3,10);b.src('b',10,3);b.src('cin',20,3);b.node('a+b','fuse',10,10);b.node('abc','fuse',20,10);b.node('split','sieve',29,10,2);b.out('sum',36,10);b.out('carry',33,22);b.wire('a','F','a+b').wire('b','F','a+b','L').wire('a+b','F','abc').wire('cin','F','abc','L').wire('abc','F','split').wire('split','F','sum').wire('split','R','carry');}if(kind==='gate'){b.src('data',3,10);b.src('control',12,3);b.node('g','gate',12,10);b.out('zero',25,10);b.out('nonzero',20,22);b.wire('data','F','g').wire('control','F','g','L').wire('g','F','zero').wire('g','R','nonzero');}return b.build();}
const levelDefs=[
{id:'01-channel',title:'曲折的第一滴',brief:'用定向槽把入口连接到出口。零容量液滴也必须抵达。',allowed:['track'],kind:'route'},
{id:'02-echo',title:'同一滴，两次抵达',brief:'把每滴输入完整复制到两个出口。回声片的侧口与你的画布方向一起旋转。',allowed:['track','echo'],kind:'echo'},
{id:'03-rendezvous',title:'愿意等待的房间',brief:'让错峰到达的两列液滴逐对合流。先到的一侧必须等待。',allowed:['track','fuse','delay'],kind:'fuse'},
{id:'04-carry',title:'装不下的一位',brief:'把 a、b、cin 三个比特相加。sum 留下一位，carry 接走溢出的容量。',allowed:['track','cross','fuse','sieve'],kind:'carry'},
{id:'05-choice',title:'让另一滴决定方向',brief:'control 为零时 data 去 zero，非零时去 nonzero。每滴只能走一条支路。',allowed:['track','cross','gate','hold','delay'],kind:'gate'},
{id:'06-return',title:'它开始自己回来',brief:'只给一次种子，让 pulse0 从第 5 拍起每隔 16 拍出现。把一份回声送回自己。',allowed:['track','cross','echo','delay'],kind:'rhythm'}
];
export async function buildAll(){await mkdir(root+'blueprints',{recursive:true});await mkdir(root+'campaign',{recursive:true});let masterBps=[makeMux(),makeAdder(),makeSorter(),manualRhythm('rhythm','三重潮汐 · Three Tides',[11,13,17]),makeFSM(TABLE_101),makeFSM(TABLE_PARITY,'fsm-parity','Parity · 另一张转移表')];for(let bp of masterBps){await writeFile(root+`blueprints/${bp.meta.id}.json`,JSON.stringify(bp,null,2)+'\n');console.log(bp.meta.id,bp.width,bp.height,bp.cells.length);}
let levels=[];for(let d of levelDefs){let bp=d.kind==='rhythm'?manualRhythm(d.id,d.title,[16]):campaignBoard(d.id,d.title,d.kind);let anchors=bp.cells.filter(c=>c.type==='source'||c.type==='sink');let starter={...bp,cells:anchors.map(c=>({...c})),meta:{id:d.id,title:d.title,annotations:bp.meta.annotations??[]}};let ref={...metrics(bp),boardArea:bp.width*bp.height};await writeFile(root+`campaign/${d.id}.solution.json`,JSON.stringify(bp,null,2)+'\n');await writeFile(root+`campaign/${d.id}.starter.json`,JSON.stringify(starter,null,2)+'\n');levels.push({...d,starterFile:`campaign/${d.id}.starter.json`,solutionFile:`campaign/${d.id}.solution.json`,width:bp.width,height:bp.height,anchors,seeds:bp.seeds,referenceMetrics:ref,budget:d.kind==='rhythm'?134:180});}
const MASTERS=[
{id:'mux',title:'选择之织',subtitle:'Selector Weave',description:'两条数据先会合发出 ready，选择信号在蓄留井等待。两条被选路径严格等时，密集数据帧也不会追越。',file:'blueprints/mux.json',demo:[{port:'a',value:7,at:0},{port:'b',value:12,at:7},{port:'select',value:1,at:3}],budget:240},
{id:'adder',title:'进位织机',subtitle:'Carry Loom',description:'四级真实空间进位。每一级两次合流，容量为二的溢流室留下当前位，把进位送往下一行。',file:'blueprints/adder.json',demo:[...Array.from({length:4},(_,i)=>({port:`a${i}`,value:1,at:0})),...Array.from({length:4},(_,i)=>({port:`b${i}`,value:0,at:0})),{port:'cin',value:1,at:0}],budget:480},
{id:'sorter',title:'有序雨',subtitle:'Ordered Rain',description:'三组碰撞、复制与合流重建较大值。三值排序网络可持续处理错峰数据帧，内部 FIFO 保存尚未配对的液滴。',file:'blueprints/sorter.json',demo:Array.from({length:5},(_,i)=>[{port:'a',value:[9,0,7,4,12][i],at:i*12},{port:'b',value:[2,5,7,10,1][i],at:i*12+3},{port:'c',value:[5,1,3,4,6][i],at:i*12+8}]).flat(),budget:400},
{id:'rhythm',title:'三重潮汐',subtitle:'Three Tides',description:'仅在起点注入三滴种子。三个闭环以 11、13、17 拍持续返回，共同状态在 2431 拍后重现。',file:'blueprints/rhythm.json',demo:[],budget:4868},
{id:'fsm',title:'记忆路径',subtitle:'Remembering Path',description:'空间解码树识别二进制流中的 101。状态是一滴反馈液滴，转移由每片叶子的容量和线路决定。附另一张 parity 转移表以验证可编程性。',file:'blueprints/fsm.json',demo:[1,0,1,0,1,1,0,1].map((value,i)=>({port:'bit',value,at:i*12})),budget:6000}
];
for(let m of MASTERS){let bp=masterBps.find(b=>b.meta.id===m.id),e=new Engine(bp);for(let v of m.demo)e.schedule(v.port,v.value,v.at);e.run(m.budget);m.referenceMetrics={...metrics(bp),cycles:Math.max(0,...e.outputs.filter(o=>!o.port.startsWith('_')).map(o=>o.tick))};}
const saveFixtures=()=>writeFile(root+'src/fixtures.mjs','// Generated by tools/build-blueprints.mjs; fixture expectations are separate from engine semantics.\nexport const MASTERS = '+JSON.stringify(MASTERS,null,2)+';\nexport const LEVELS = '+JSON.stringify(levels,null,2)+';\nexport const FSM_TABLES = '+JSON.stringify({fsm:TABLE_101,'fsm-parity':TABLE_PARITY},null,2)+';\n');await saveFixtures();const {runLevel}=await import('../src/verify.mjs');const {readFile}=await import('node:fs/promises');for(let l of levels){let bp=JSON.parse(await readFile(root+l.solutionFile,'utf8')),r=runLevel(l.id,bp);if(!r.ok)throw Error('Reference fails '+l.id+' '+JSON.stringify(r.failures));l.referenceMetrics={...r.metrics,boardArea:bp.width*bp.height};}await saveFixtures();return {masterBps,levels};}
if(process.argv[1]===fileURLToPath(import.meta.url))await buildAll();
