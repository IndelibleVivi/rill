#!/usr/bin/env node
/** Read actual disk blueprints and apply the same trusted verifier used by the browser. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { MASTERS, LEVELS } from '../src/fixtures.mjs';
import { runMaster, runLevel } from '../src/verify.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const options = { quick: false };
let machineId = null, levelId = null, customPath = null, reportDir = resolve(ROOT, 'reports');
const HELP = `RILL deterministic verification\n\n  node tools/verify.mjs\n  node tools/verify.mjs --machine adder\n  node tools/verify.mjs --machine mux --blueprint ./my-machine.json\n  node tools/verify.mjs --level 04-carry --blueprint ./my-solution.json\n\nOptions:\n  --machine ID        Select one master (also fsm-parity).\n  --level ID          Select one trusted campaign contract.\n  --blueprint FILE    Load a custom JSON blueprint against that contract.\n  --report-dir DIR    Output verification.json and verification.md here.\n  --quick             Optional reduced development suite; never a full proof.\n  --list              List machine and level identifiers.\n  --help              Show this help.\n\nExit 0 requires every selected check to pass; exit 1 means verification failed.\nNo arguments reads all shipped master/reference JSON files from disk.\n`;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') { console.log(HELP); process.exit(0); }
  if (arg === '--list') { console.log([...MASTERS.map(m => `master  ${m.id}  ${m.title}`), 'master  fsm-parity  Alternate programmable FSM', ...LEVELS.map(l => `level   ${l.id}  ${l.title}`)].join('\n')); process.exit(0); }
  if (arg === '--quick') { options.quick = true; continue; }
  if (!['--machine', '--level', '--blueprint', '--report-dir'].includes(arg) || !args[i + 1] || args[i + 1].startsWith('--')) { console.error(`Invalid option: ${arg}\n${HELP}`); process.exit(2); }
  const value = args[++i];
  if (arg === '--machine') machineId = value;
  if (arg === '--level') levelId = value;
  if (arg === '--blueprint') customPath = resolve(process.cwd(), value);
  if (arg === '--report-dir') reportDir = resolve(process.cwd(), value);
}
if ((machineId && levelId) || (customPath && !machineId && !levelId)) { console.error('Choose exactly one --machine or --level for a custom blueprint.'); process.exit(2); }
if (machineId && !MASTERS.some(m => m.id === machineId) && machineId !== 'fsm-parity') { console.error(`Unknown machine: ${machineId}`); process.exit(2); }
if (levelId && !LEVELS.some(l => l.id === levelId)) { console.error(`Unknown level: ${levelId}`); process.exit(2); }

const tasks = [];
for (const m of MASTERS) if (!levelId && (!machineId || machineId === m.id)) tasks.push({ mode: 'master', id: m.id, title: m.title, file: customPath ?? resolve(ROOT, m.file), budget: m.budget });
if (!levelId && (!machineId || machineId === 'fsm-parity')) tasks.push({ mode: 'master', id: 'fsm-parity', title: '备用 parity 状态表', file: customPath ?? resolve(ROOT, 'blueprints/fsm-parity.json'), budget: MASTERS.find(m => m.id === 'fsm')?.budget });
for (const l of LEVELS) if (!machineId && (!levelId || levelId === l.id)) tasks.push({ mode: 'level', id: l.id, title: l.title, file: customPath ?? resolve(ROOT, l.solutionFile), budget: l.budget });

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sources = {};
for (const path of ['src/engine.mjs', 'src/fixtures.mjs', 'src/verify.mjs']) sources[path] = hash(await readFile(resolve(ROOT, path)));
const results = [], began = performance.now();
for (const task of tasks) {
  const start = performance.now();
  let result, sha256 = null;
  try {
    const bytes = await readFile(task.file);
    sha256 = hash(bytes);
    const blueprint = JSON.parse(bytes.toString('utf8'));
    result = await (task.mode === 'master' ? runMaster(task.id, blueprint, options) : runLevel(task.id, blueprint, options));
    if (!result || !Number.isInteger(result.total) || result.total < 1 || !Number.isInteger(result.passed) || result.passed < 0 || result.passed > result.total || typeof result.ok !== 'boolean') throw new Error('Verifier returned an invalid or empty acceptance report');
    if (result.ok && result.passed !== result.total) throw new Error('Verifier declared success with incomplete checks');
  } catch (error) {
    result = { ok: false, passed: 0, total: 1, failures: [{ error: error.message }] };
  }
  const testedBudgets = (result.checks ?? []).map(c => c.budget).filter(Number.isFinite);
  const record = { mode: task.mode, id: task.id, title: task.title, file: relative(ROOT, task.file), sha256, demoBudget: task.budget, budget: testedBudgets.length ? Math.max(...testedBudgets) : task.budget, durationMs: Math.round((performance.now() - start) * 100) / 100, ...result };
  results.push(record);
  console.log(`${record.ok ? 'PASS' : 'FAIL'}  ${task.id.padEnd(18)}  ${record.passed}/${record.total}  ${record.durationMs.toFixed(1)} ms`);
  if (!record.ok) console.error(JSON.stringify(record.failures?.slice(0, 3) ?? record, null, 2));
}
const total = results.reduce((n, r) => n + r.total, 0), passed = results.reduce((n, r) => n + r.passed, 0);
const report = {
  schema: 'rill-verification/1',
  generatedAt: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, architecture: process.arch },
  mode: options.quick ? 'quick-development-check' : 'full-selected-suite',
  scope: customPath ? 'custom-blueprint' : machineId || levelId ? 'selected-shipped-blueprint' : 'all-shipped-masters-and-references',
  command: ['node', 'tools/verify.mjs', ...args],
  sources,
  results,
  summary: { ok: results.every(r => r.ok) && results.length > 0, passed, total, blueprints: results.length, durationMs: Math.round((performance.now() - began) * 100) / 100 }
};
await mkdir(reportDir, { recursive: true });
await writeFile(resolve(reportDir, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
const escape = value => String(value ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const lines = [
  '# RILL — 可复跑验证报告', '',
  `生成时间：${report.generatedAt}。Node ${process.version}，${process.platform}/${process.arch}。`, '',
  `**${report.summary.ok ? 'PASS' : 'FAIL'} · ${passed}/${total} 检查 · ${results.length} 张磁盘蓝图**`, '',
  `运行范围：\`${report.scope}\`；模式：\`${report.mode}\`。`, '',
  '所有输入都进入从 JSON 加载的物理网格。数值结果、输出数量与时钟预算由独立验收逻辑判断。原语单元测试另运行 `npm test`。', '',
  '| 蓝图 | 类型 | 检查 | 占用格 | 包围面积 | 最后结果周期 | 最大批量测试预算 |',
  '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ...results.map(r => `| ${escape(r.title)} (${r.id}) | ${r.mode} | ${r.passed}/${r.total} | ${escape(r.metrics?.occupied ?? r.metrics?.area)} | ${escape(r.metrics?.boundingArea ?? r.metrics?.bounds)} | ${escape(r.maxOutputTick ?? r.maxCycle ?? r.metrics?.cycles ?? r.metrics?.maxOutputTick)} | ${escape(r.budget)} |`), '',
  '时钟列记录整批输入的最晚输出与整批运行预算，不能直接用作单帧延迟。展示样例预算单独保存在 JSON 的 `demoBudget`。', '',
  '## 重跑', '',
  '```bash', 'npm test', 'npm run verify', '```', '',
  '单独验证自写蓝图：', '',
  '```bash', 'node tools/verify.mjs --machine adder --blueprint my-adder.json', 'node tools/verify.mjs --level 04-carry --blueprint my-solution.json', '```', '',
  '## 完整性记录', '',
  '以下 SHA-256 锁定本次实际读入的执行语义与验收逻辑。每张蓝图的哈希、所有失败详情、用例统计在同目录 `verification.json`。', '',
  '| 文件 | SHA-256 |', '| --- | --- |', ...Object.entries(sources).map(([path, digest]) => `| ${path} | \`${digest}\` |`), '',
  '## 证明边界', '',
  '这些结果证明列明测试域、输入序列与有限时钟预算下的精确行为。穷举域以验证器中的声明为准；有界测试不构成无限整数域或任意未来运行的数学证明。有限状态机的空间编译构造与表达力论证见 `docs/EXPRESSIVENESS.md`。', ''
];
if (results.some(r => !r.ok)) lines.push('## 失败详情', '', '```json', JSON.stringify(results.filter(r => !r.ok).map(r => ({ id: r.id, failures: r.failures })), null, 2), '```', '');
await writeFile(resolve(reportDir, 'verification.md'), lines.join('\n'));
console.log(`\n${report.summary.ok ? 'PASS' : 'FAIL'}  ${passed}/${total} checks; report: ${relative(process.cwd(), resolve(reportDir, 'verification.json'))}`);
process.exitCode = report.summary.ok ? 0 : 1;
