#!/usr/bin/env node
/** A static figure of actual RILL captures. This is not browser rendering or UI verification. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Engine } from '../src/engine.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const OUT=resolve(ROOT,'reports'),TICKS=10000;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const n=x=>Number(x.toFixed(3));
const gcd=(a,b)=>b?gcd(b,a%b):a;

async function run(label,path){
  const bytes=await readFile(resolve(ROOT,path)),bp=JSON.parse(bytes),engine=new Engine(bp,{trace:false});let maxLive=0;
  for(let tick=0;tick<TICKS;tick++){
    engine.step();const state=engine.snapshot();maxLive=Math.max(maxLive,state.pending+state.waiting);
    if(engine.halted||engine.tick!==tick+1)throw Error(`${label} halted at ${tick}: ${JSON.stringify(engine.faults)}`);
  }
  const events=engine.outputs.filter(e=>!e.port.startsWith('_'));
  const ports=[...new Set(events.map(e=>e.port))],measurements={};
  for(const port of ports){
    const lane=events.filter(e=>e.port===port),intervals=lane.slice(1).map((e,i)=>e.tick-lane[i].tick),unique=[...new Set(intervals)];
    if(unique.length!==1)throw Error(`Nonuniform measured period in ${label}/${port}`);
    measurements[port]={value:lane[0].value,count:lane.length,firstTick:lane[0].tick,lastTick:lane.at(-1).tick,period:unique[0]};
  }
  const both=events.filter(e=>e.port===ports[0]).map(e=>e.tick).filter(t=>events.some(e=>e.port===ports[1]&&e.tick===t));
  const jointPeriod=measurements[ports[0]].period/gcd(measurements[ports[0]].period,measurements[ports[1]].period)*measurements[ports[1]].period;
  return{label,blueprint:{path,sha256:sha(bytes),seeds:bp.seeds,cells:bp.cells.length},ticks:engine.tick,eventCount:events.length,maxLiveDroplets:maxLive,measurements,jointPeriod,jointArrivals:both,events};
}

const a=await run('A','investigations/05-returns.faulty.json');
const b=await run('B','investigations/05-returns.reference.json');
const ports=[...new Set([...a.events,...b.events].map(e=>e.port))];
const periods=ports.map(p=>b.measurements[p].period),cycle=periods.reduce((a,b)=>a/gcd(a,b)*b,1);
const divergences=[];
for(const port of ports){const aa=a.events.filter(e=>e.port===port),bb=b.events.filter(e=>e.port===port);for(let i=0;i<Math.min(aa.length,bb.length);i++)if(aa[i].tick!==bb[i].tick||aa[i].value!==bb[i].value){divergences.push({port,ordinal:i+1,left:aa[i],right:bb[i],earliestObservedTick:Math.min(aa[i].tick,bb[i].tick)});break;}}
divergences.sort((x,y)=>x.earliestObservedTick-y.earliestObservedTick);
const first=divergences[0];if(!first)throw Error('The authored phase fault did not produce a measured divergence');

const W=1440,H=1120,parts=[];
parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">`);
parts.push('<title id="title">RILL / Residual Phase — two real output histories</title>');
parts.push(`<desc id="desc">Static engine-event figure. Both grids run 10,000 ticks from two initial seeds. A produces ${a.eventCount} captures with periods16 and19. B produces ${b.eventCount} captures with periods17 and19. Every plotted point is a captured output. This is not a workbench screenshot or browser verification.</desc>`);
parts.push('<defs><style>text{font-family:"DejaVu Sans",sans-serif}.mono{font-family:"DejaVu Sans Mono",monospace}.muted{fill:#8ca4a4}.fine{fill:#6e8c90}.ink{fill:#e3e9dc}.small{font-size:13px}.caption{font-size:15px}</style></defs>');
parts.push(`<rect width="${W}" height="${H}" fill="#11191b"/>`);
parts.push('<path d="M44 48H1396 M44 181H1396 M44 804H1396 M44 1058H1396" stroke="#385057" stroke-width="1"/>');
parts.push('<text x="46" y="85" class="mono muted" font-size="13" letter-spacing="2">RILL / THE SECOND LIFE</text>');
parts.push('<text x="44" y="137" class="ink" font-size="43" letter-spacing="-1.2">Residual Phase</text>');
parts.push('<text x="1396" y="94" text-anchor="end" class="mono muted" font-size="13">10,000 TICKS · TWO INITIAL SEEDS</text>');
parts.push('<text x="1396" y="126" text-anchor="end" class="ink caption">One altered delay. Two measurable histories.</text>');
parts.push('<text x="1396" y="153" text-anchor="end" class="fine small">STATIC ENGINE FIGURE / NO BROWSER CAPTURE</text>');

function panel(run,cx,color,heading,subheading){
  const cy=480,r=245,x0=cx-306;
  parts.push(`<text x="${x0}" y="221" fill="${color}" class="mono" font-size="14" letter-spacing="1">${esc(heading)}</text>`);
  parts.push(`<text x="${x0}" y="249" class="muted caption">${esc(subheading)}</text>`);
  parts.push(`<g aria-label="${run.label} phase plot">`);
  for(const f of [.4,.6,.8,1])parts.push(`<circle cx="${cx}" cy="${cy}" r="${n(r*f)}" fill="none" stroke="#2b4147" stroke-width="0.8"/>`);
  for(let i=0;i<12;i++){const angle=i*Math.PI/6-Math.PI/2;parts.push(`<path d="M${n(cx+Math.cos(angle)*r*1.02)},${n(cy+Math.sin(angle)*r*1.02)} L${n(cx+Math.cos(angle)*r*1.045)},${n(cy+Math.sin(angle)*r*1.045)}" stroke="#577075" stroke-width="0.9"/>`);}
  parts.push(`<text x="${cx}" y="${cy-r-22}" text-anchor="middle" class="mono fine small">0 / ${cycle} T</text>`);
  const points=run.events.map(e=>{const angle=e.tick%cycle/cycle*Math.PI*2-Math.PI/2,radius=r*(.45+.12*ports.indexOf(e.port)+.3*e.tick/TICKS);return {e,x:n(cx+Math.cos(angle)*radius),y:n(cy+Math.sin(angle)*radius)};});
  const polyline=points.map(p=>`${p.x},${p.y}`).join(' ');
  parts.push(`<polyline points="${polyline}" fill="none" stroke="${color}" stroke-opacity="0.19" stroke-width="0.65" stroke-linejoin="round"/>`);
  for(const {e,x,y} of points)parts.push(`<circle cx="${x}" cy="${y}" r="${run.label==='A'?1.45:1.75}" fill="${run.label==='A'?color:'none'}" stroke="${color}" stroke-opacity="0.78" stroke-width="0.75" data-port="${esc(e.port)}" data-tick="${e.tick}" data-value="${e.value}"><title>${run.label} · ${e.port} = ${e.value} · T${e.tick}</title></circle>`);
  parts.push('</g>');
  parts.push(`<text x="${cx}" y="755" text-anchor="middle" fill="${color}" class="mono" font-size="20">${run.eventCount.toLocaleString('en-US')} CAPTURES</text>`);
  parts.push(`<text x="${cx}" y="782" text-anchor="middle" class="muted small">${ports.map(p=>`${p}: ${run.measurements[p].period} T / ${run.measurements[p].count} drops`).join('     ')}</text>`);
}
panel(a,363,'#b7efca','A / ALTERED RETURN','Measured periods: 16 + 19 ticks');
panel(b,1077,'#e2c18b','B / RESTORED RETURN','Measured periods: 17 + 19 ticks');
parts.push('<path d="M720 200V785" stroke="#2d4147" stroke-width="0.8"/>');

parts.push('<text x="44" y="844" class="mono ink" font-size="14" letter-spacing="1.1">THE FIRST SEPARATING EVENT</text>');
parts.push(`<text x="44" y="874" class="muted caption">${first.port}, output ${first.ordinal}: A at T${first.left.tick}; B at T${first.right.tick}. Both began at T5.</text>`);
const rx=145,rw=715,ry=932,scale=rw/50;
for(let tick=0;tick<=50;tick+=5){const x=rx+tick*scale;parts.push(`<path d="M${x} 908V999" stroke="#273c42" stroke-width="0.8"/><text x="${x}" y="1021" text-anchor="middle" class="mono fine small">${tick}</text>`);}
for(const [run,y,color]of[[a,ry,'#b7efca'],[b,ry+44,'#e2c18b']]){
  parts.push(`<text x="44" y="${y+5}" fill="${color}" class="mono caption">${run.label} pulse0</text><path d="M${rx} ${y}H${rx+rw}" stroke="#486067" stroke-width="1"/>`);
  for(const e of run.events.filter(e=>e.port==='pulse0'&&e.tick<=50)){const x=rx+e.tick*scale;parts.push(`<circle cx="${x}" cy="${y}" r="4" fill="${color}"/><text x="${x}" y="${y-13}" text-anchor="middle" fill="${color}" class="mono small">T${e.tick}</text>`);}
}
const ax=rx+first.left.tick*scale,bx=rx+first.right.tick*scale;
parts.push(`<path d="M${ax} ${ry+7}L${bx} ${ry+37}" stroke="#ef8c73" stroke-width="1.4"/>`);
parts.push('<text x="947" y="927" class="ink caption">Shared angular ruler: 323 T</text>');
parts.push('<text x="947" y="953" class="muted small">Measured from B. The same map is applied to A.</text>');
parts.push('<text x="947" y="987" class="ink caption">Each point is a real output event.</text>');
parts.push('<text x="947" y="1013" class="muted small">Radius encodes its lane and absolute execution time.</text>');
parts.push(`<text x="44" y="1091" class="mono fine" font-size="12">ACTUAL CAPTURES ONLY · LIVE PHYSICAL STATE ≤ ${Math.max(a.maxLiveDroplets,b.maxLiveDroplets)} DROPS · NO EXTERNAL INPUT AFTER T0</text>`);
parts.push('<text x="1396" y="1091" text-anchor="end" class="fine small">Data: residual-phase-events.json</text>');
parts.push('</svg>');
// Presentation attributes keep the figure legible in SVG viewers without CSS support.
const svg=(parts.join('\n')+'\n').replace(/<text\b([^>]*)>/g,(_all,attrs)=>{
  const cls=/class="([^"]*)"/.exec(attrs)?.[1]??'';
  const color=cls.includes('ink')?'#e3e9dc':cls.includes('muted')?'#8ca4a4':'#6e8c90';
  if(!/\bfill=/.test(attrs))attrs+=` fill="${color}"`;
  if(!/font-size=/.test(attrs))attrs+=` font-size="${cls.includes('caption')?15:13}"`;
  attrs+=` font-family="${cls.includes('mono')?'monospace':'sans-serif'}"`;
  return `<text${attrs}>`;
});
const summary={ticks:TICKS,initialSeedsPerBranch:2,externalInputs:0,anglePeriod:cycle,firstDivergence:first,totalPlottedEvents:a.eventCount+b.eventCount,left:{periods:Object.values(a.measurements).map(x=>x.period),captures:a.eventCount,maxLiveDroplets:a.maxLiveDroplets,jointPeriod:a.jointPeriod},right:{periods:Object.values(b.measurements).map(x=>x.period),captures:b.eventCount,maxLiveDroplets:b.maxLiveDroplets,jointPeriod:b.jointPeriod}};
const report={schema:'rill-residual-phase-events/1',kind:'static-engine-event-figure',browserVerification:false,engine:{path:'src/engine.mjs',sha256:sha(await readFile(resolve(ROOT,'src/engine.mjs')))},summary,projection:{source:'src/app.mjs drawPalimpsest',angle:'(tick % measuredReferenceJointPeriod) / measuredReferenceJointPeriod * 2π - π/2',radius:'plotRadius * (0.45 + 0.12 * outputPortIndex + 0.3 * tick / 10000)',ports,links:'consecutive captures in actual engine output order; links have no physical effect',layout:'two panels sharing the same reference-derived angle and radial scales',plottedPointLimit:3000,allEventsFitLimit:true},figure:{path:'reports/residual-phase.svg',sha256:sha(svg),width:W,height:H},branches:{A:a,B:b}};
await mkdir(OUT,{recursive:true});await writeFile(resolve(OUT,'residual-phase.svg'),svg);const json=JSON.stringify(report,null,2)+'\n';await writeFile(resolve(OUT,'residual-phase-events.json'),json);
console.log(JSON.stringify({summary,svg:{bytes:Buffer.byteLength(svg),sha256:sha(svg)},events:{bytes:Buffer.byteLength(json),sha256:sha(json)}},null,2));
