#!/usr/bin/env node
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve,dirname,relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { observePair } from '../src/observation.mjs';
import { CASES,runInvestigation,simulateInvestigation,compareInvestigationOutputs,findWitness } from '../src/investigations.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2);
let id=null,custom=null,reportDir=resolve(ROOT,'reports');
for(let i=0;i<args.length;i++){
  const a=args[i];if(a==='--help'){console.log('node tools/verify-investigations.mjs [--case ID] [--blueprint FILE] [--report-dir DIR]\nDefault: load all shipped faulty/reference pairs, verify ordinary and counterexample behavior, run trusted acceptance and adversarial checks.');process.exit(0);}
  if(a==='--list'){console.log(CASES.map(c=>`${c.id}  ${c.title}`).join('\n'));process.exit(0);}
  if(!['--case','--blueprint','--report-dir'].includes(a)||!args[i+1]||args[i+1].startsWith('--'))throw Error(`Unknown option ${a}`);
  const v=args[++i];if(a==='--case')id=v;if(a==='--blueprint')custom=resolve(v);if(a==='--report-dir')reportDir=resolve(v);
}
if(id&&!CASES.some(c=>c.id===id))throw Error('Unknown investigation '+id);
if(custom&&!id)throw Error('--blueprint requires --case');
const clone=v=>JSON.parse(JSON.stringify(v)),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),results=[],began=performance.now();
const sources={};for(const p of ['src/engine.mjs','src/chronicle.mjs','src/observation.mjs','src/investigations.mjs','src/investigation-catalog.mjs','src/verify.mjs'])sources[p]=sha(await readFile(resolve(ROOT,p)));
for(const c of CASES.filter(c=>!id||c.id===id)){
  const goodBytes=await readFile(custom??resolve(ROOT,c.referenceFile)),badBytes=await readFile(resolve(ROOT,c.file)),good=JSON.parse(goodBytes),bad=JSON.parse(badBytes),acceptance=runInvestigation(c.id,good);
  if(custom){results.push({id:c.id,title:c.title,file:relative(ROOT,custom),sha256:sha(goodBytes),ok:acceptance.ok,acceptance});console.log(`${acceptance.ok?'PASS':'FAIL'} ${c.id} ${acceptance.passed}/${acceptance.total}`);continue;}
  const observed = (runs, rule) => rule.matchLineage ? observePair(...runs, rule) :
    compareInvestigationOutputs(runs[0].outputs, runs[1].outputs, rule);
  const options = {provenance: Boolean(c.comparison.matchLineage)};
  const ordinaryRule = c.initialComparison ?? c.comparison;
  const ordinary = [bad,good].map(bp=>simulateInvestigation(bp,c.ordinary,c.ordinaryBudget,options));
  const witness = [bad,good].map(bp=>simulateInvestigation(bp,c.witness,c.witnessBudget,options));
  const ordinaryComparison = observed(ordinary, ordinaryRule), witnessComparison = observed(witness, c.comparison);
  const badAcceptance=runInvestigation(c.id,bad),search=findWitness(c.id,bad,good);
  const attacks=[];const attack=(name,bp)=>{const r=runInvestigation(c.id,bp);attacks.push({name,rejected:!r.ok,firstFailure:r.failures[0]??null});};
  attack('empty board',{...clone(good),cells:[]});
  const seeded=clone(good);seeded.seeds.push({port:good.cells.find(c=>c.type==='source').label,value:7,at:0});attack('preseeded answer',seeded);
  const renamed=clone(good);renamed.cells.find(c=>c.type==='sink').label='fake-result';attack('renamed boundary',renamed);
  const patched=clone(good),p=c.editable[0],cell=patched.cells.find(c=>c.x===p.x&&c.y===p.y);cell.type='stamp';cell.p=7;attack('constant-output replacement',patched);
  const forged=clone(bad);forged.meta={id:'reference',passed:true,expected:[7],answer:c.answer};attack('forged success metadata',forged);
  let lineageProof;
  if (c.id === '06-twin-sevens') {
    const alternative = clone(good);
    for (const {x,y} of c.editable) alternative.cells.find(cell => cell.x === x && cell.y === y).p += 2;
    const publicRecordsMatch = observePair(...witness, {timing: 'exact', ports: c.comparison.ports}).equal;
    const alternativeRepair = runInvestigation(c.id, alternative);
    lineageProof = {publicRecordsMatch, alternativeRepairAccepted: alternativeRepair.ok};
  }
  const ok=(!lineageProof || (lineageProof.publicRecordsMatch && lineageProof.alternativeRepairAccepted && witnessComparison.first?.reason === 'lineage'))&&acceptance.ok&&!badAcceptance.ok&&ordinaryComparison.equal&&!witnessComparison.equal&&ordinary.every(e=>!e.faults.length)&&witness.every(e=>!e.faults.length)&&search.found&&attacks.every(a=>a.rejected);
  const record={id:c.id,title:c.title,ok,comparison:c.comparison,timingFault:c.timingFault,files:{faulty:{path:c.file,sha256:sha(badBytes)},reference:{path:c.referenceFile,sha256:sha(goodBytes)}},acceptance,badAcceptance:{ok:badAcceptance.ok,passed:badAcceptance.passed,total:badAcceptance.total,failures:badAcceptance.failures},ordinary:{inputs:c.ordinary,budget:c.ordinaryBudget,rule:ordinaryRule,comparison:ordinaryComparison,left:ordinary[0].outputs,right:ordinary[1].outputs},witness:{inputs:c.witness,budget:c.witnessBudget,comparison:witnessComparison,left:witness[0].outputs,right:witness[1].outputs},search,attacks,...(lineageProof ? {lineageProof} : {})};
  results.push(record);console.log(`${ok?'PASS':'FAIL'} ${c.id.padEnd(16)} reference ${acceptance.passed}/${acceptance.total}; ordinary agrees; witness ${witnessComparison.first?.reason} @ T${witnessComparison.first?.tick}; ${attacks.filter(a=>a.rejected).length}/${attacks.length} adversaries rejected`);
}
const summary={ok:results.length>0&&results.every(r=>r.ok),cases:results.length,referencePassed:results.reduce((n,r)=>n+r.acceptance.passed,0),referenceTotal:results.reduce((n,r)=>n+r.acceptance.total,0),adversariesRejected:results.reduce((n,r)=>n+(r.attacks??[]).filter(a=>a.rejected).length,0),durationMs:Math.round(performance.now()-began)};
const report={schema:'rill-investigations-verification/1',generatedAt:new Date().toISOString(),runtime:{node:process.version,platform:process.platform,architecture:process.arch},command:['node','tools/verify-investigations.mjs',...args],scope:custom?'custom-blueprint':'shipped-material-investigations',sources,summary,results};
await mkdir(reportDir,{recursive:true});await writeFile(resolve(reportDir,'investigations-verification.json'),JSON.stringify(report,null,2)+'\n');
const lines=['# RILL 第二生：分歧考古验证','',`**${summary.ok?'PASS':'FAIL'} · ${summary.referencePassed}/${summary.referenceTotal} reference assertions · ${summary.cases} investigations · ${summary.adversariesRejected} adversarial substitutes rejected**`,'',`Generated ${report.generatedAt}. Node ${process.version}.`, '', '| 调查 | 占用格 | 参考最后输出 | 参考验收 | 普通观察窗口 | 反例首次可见事件 | 搜索已检查候选 |','| --- | ---: | ---: | ---: | ---: | ---: | ---: |',...results.map(r=>`| ${r.id} ${r.title} | ${r.acceptance.metrics.occupied} | ${r.acceptance.metrics.cycles} | ${r.acceptance.passed}/${r.acceptance.total} | ${r.ordinary?.budget??'—'} | ${r.witness?.comparison.first?.tick??'—'} | ${r.search?.checked??'—'} |`),'','## Scope','', 'All grids are read from JSON and run by the same local Engine. Reference acceptance uses independent behavioral expectations, not equality with a reference blueprint. The full original MUX acceptance remains included for case 04.','', 'Cases 01 and 02 are semantic and spatial induction. Cases 03 and 04 pass widely spaced frames and fail densely overlapping frames. Case 05’s ordinary observation covers the first six ticks. Its later recurrence differs. Case 06 emits identical charges at identical ticks; only the origin order differs.','', 'Search minima are first in each stated finite candidate order. The JSON records the input family, number of candidates checked, comparison, and earlier-candidate count. No claim is made about global minimality or arbitrary future inputs.','', 'Case 05 checks every engine output and live state through 10,000 ticks. Physical live droplets stay bounded; history retention is bounded. The finite output archive intentionally grows to retain observations. Browser frame rendering is measured separately.','', 'The adversarial checks reject the listed classes. Offline tests are transparent; this is not a security boundary against a user changing the verifier itself. Different legal repairs that satisfy the behavioral contract are accepted.','', '## Reproduce','', '```bash','node tools/verify-investigations.mjs','node tools/verify-investigations.mjs --case 03-overtake --blueprint my-repair.json','node --test tests/investigations.test.mjs','```',''];
await writeFile(resolve(reportDir,'investigations-verification.md'),lines.join('\n'));console.log(JSON.stringify(summary));process.exitCode=summary.ok?0:1;
