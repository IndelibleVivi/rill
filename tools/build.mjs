#!/usr/bin/env node
/** Dependency-free build: preserve module code once, embed programs, package offline. */
import { readFile, writeFile, mkdir, readdir, copyFile } from 'node:fs/promises';
import { resolve, dirname, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { englishShell } from './english-shell.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');
const literal = value => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

async function walk(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await walk(resolve(directory, entry.name), path));
    else if (entry.isFile()) files.push(path);
  }
  return files.sort();
}

async function moduleRegistry(entries) {
  const modules = new Map();
  async function visit(id) {
    if (modules.has(id)) return;
    modules.set(id, null);
    let source = await readFile(resolve(ROOT, id), 'utf8');
    const dependencies = [];
    const names = new Map();
    source = source.replace(/\bimport\s*\{([^}]+)\}\s*from\s*(['"])([^'"]+)\2\s*;?/g, (_whole, bindings, _quote, path) => {
      if (!path.startsWith('.')) throw new Error(`External runtime dependency in ${id}: ${path}`);
      const dependency = posix.normalize(posix.join(posix.dirname(id), path));
      if (dependency.startsWith('../')) throw new Error('Module outside project');
      dependencies.push(dependency);
      const converted = bindings.trim().split(',').map(b => b.trim()).filter(Boolean).map(b => b.replace(/\s+as\s+/, ': ')).join(', ');
      return `const { ${converted} } = __require(${literal(dependency)});`;
    });
    if (/^\s*import\s/m.test(source) || /\bimport\s*\(/.test(source)) throw new Error(`Unsupported import form in ${id}; use static named relative imports`);
    source = source.replace(/\bexport\s+(async\s+)?(function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g, (_whole, asyncKeyword = '', kind, name) => {
      names.set(name, name);
      return `${asyncKeyword}${kind} ${name}`;
    });
    source = source.replace(/\bexport\s*\{([^}]+)\}\s*;?/g, (_whole, bindings) => {
      for (const binding of bindings.split(',').map(x => x.trim()).filter(Boolean)) {
        const [local, exported = local] = binding.split(/\s+as\s+/);
        names.set(exported, local);
      }
      return '';
    });
    if (/^\s*export\s/m.test(source)) throw new Error(`Unsupported export in ${id}`);
    modules.set(id, source + `\nObject.assign(__exports, { ${[...names].map(([name, local]) => `${name}: ${local}`).join(', ')} });\n`);
    for (const dependency of dependencies) await visit(dependency);
  }
  for (const entry of entries) await visit(entry);
  let output = 'const __registry = Object.create(null), __cache = Object.create(null);\n';
  for (const [id, source] of modules) output += `\n__registry[${literal(id)}] = function(__exports, __require) {\n${source}\n};\n`;
  output += '\nfunction __require(id) { if (__cache[id]) return __cache[id]; const exports = __cache[id] = {}; if (!__registry[id]) throw new Error("Unknown module: " + id); __registry[id](exports, __require); return exports; }\n';
  return output;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  const local = [], central = []; let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8'), bytes = Buffer.from(entry.bytes), packed = deflateRawSync(bytes, { level: 9 }), crc = crc32(bytes);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8); header.writeUInt16LE(0x21, 12);
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(packed.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(name.length, 26);
    local.push(header, name, packed);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6); directory.writeUInt16LE(0x800, 8); directory.writeUInt16LE(8, 10); directory.writeUInt16LE(0x21, 14);
    directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(packed.length, 20); directory.writeUInt32LE(bytes.length, 24); directory.writeUInt16LE(name.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(directory, name); offset += header.length + name.length + packed.length;
  }
  const index = Buffer.concat(central), footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50, 0); footer.writeUInt16LE(entries.length, 8); footer.writeUInt16LE(entries.length, 10); footer.writeUInt32LE(index.length, 12); footer.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, index, footer]);
}

await mkdir(DIST, { recursive: true });
const data = {};
for (const folder of ['blueprints', 'campaign', 'investigations']) {
  for (const file of await walk(resolve(ROOT, folder))) {
    if (!file.endsWith('.json')) continue;
    const path = `${folder}/${file}`;
    data[path] = JSON.parse(await readFile(resolve(ROOT, path), 'utf8'));
  }
}
const workerRegistry = await moduleRegistry(['src/verify.mjs', 'src/investigations.mjs', 'src/divergence-probe.mjs']);
const worker = `'use strict';\n${workerRegistry}\nconst __verification = __require('src/verify.mjs'); const __investigation = __require('src/investigations.mjs');\nself.onmessage = async function(event) {\n  const message = event.data || {};\n  try {\n    if (message.mode === 'probe') { self.postMessage({requestId: message.requestId, result: __require('src/divergence-probe.mjs').boundedProbe(message.experiment)}); return; }\n    if (message.mode !== 'master' && message.mode !== 'level' && message.mode !== 'investigation') throw new Error('Unknown verification mode');\n    const result = await (message.mode === 'investigation' ? __investigation.runInvestigation(message.id, message.blueprint) : message.mode === 'master' ? __verification.runMaster(message.id, message.blueprint, message.options || {}) : __verification.runLevel(message.id, message.blueprint, message.options || {}));\n    self.postMessage({requestId: message.requestId, result});\n  } catch(error) { self.postMessage({requestId: message.requestId, error: error && error.message ? error.message : String(error)}); }\n};\n`;
const registry = await moduleRegistry(['src/app.mjs']);
const bundle = `/* RILL — generated directly from source modules; run node tools/build.mjs */\n(()=>{\n'use strict';\nglobalThis.RILL_DATA = ${literal(data)};\nglobalThis.RILL_WORKER_SOURCE = ${literal(worker)};\n${registry}\n__require('src/app.mjs');\n})();\n`;
const html = await readFile(resolve(ROOT, 'index.html'), 'utf8');
const en = englishShell(html);
const css = await readFile(resolve(ROOT, 'style.css'), 'utf8');
const license = await readFile(resolve(ROOT, 'LICENSE'), 'utf8');
const publicRevision = process.env.GITHUB_REPOSITORY?.toLowerCase() === 'indeliblevivi/rill'
  ? process.env.GITHUB_SHA : undefined;
const publicSource = /^[0-9a-f]{40}$/.test(publicRevision ?? '')
  ? `https://github.com/IndelibleVivi/rill/archive/${publicRevision}.zip`
  : 'https://indeliblevivi.github.io/rill/rill-source.zip';
await writeFile(resolve(DIST, 'bundle.js'), bundle);
await writeFile(resolve(DIST, 'worker.js'), worker);
await writeFile(resolve(DIST, 'index.html'), html);
await writeFile(resolve(DIST, 'en.html'), en);
await writeFile(resolve(DIST, 'style.css'), css);
function inlineShell(shell, offlineLabel, sourceLabel) {
  const output = shell
    .replace('data-entry="home"', 'data-entry="studio"')
    .replace(/<\/head>/i, () => `<!--
RILL is distributed under GPL-3.0-only.
Corresponding source: ${publicSource}

${license}-->
</head>`)
    .replace(/<link\s+rel=["']stylesheet["']\s+href=["']style\.css["']\s*\/?>/i, () => `<style>\n${css.replaceAll('</style', '<\\/style')}\n</style>`)
    .replace(/<script\s+src=["']bundle\.js["']\s*>\s*<\/script>/i, () => `<script>\n${bundle.replaceAll('</script', '<\\/script')}\n</script>`)
    .replace(/<a\b[^>]*\bid="language-link"[^>]*>[\s\S]*?<\/a>/i, '')
    .replace(/<a\b[^>]*\bid="source-link"[^>]*>[\s\S]*?<\/a>/i, `<span class="source-link">${offlineLabel} · GPL-3.0-only</span><a class="source-link" id="source-link" href="${publicSource}">${sourceLabel}</a>`);
  if (!output.includes('<style>') || !output.includes('<script>')) throw new Error('Offline shell could not inline required resources');
  return output;
}
const offline = inlineShell(html, '离线版 · 无网络依赖', '完整对应源码（联网下载）');
const offlineEn = inlineShell(en, 'Offline edition · No network required', 'Corresponding source (online download)');
await writeFile(resolve(DIST, 'RILL.html'), offline);
await writeFile(resolve(DIST, 'RILL-Studio.html'), offline);
await writeFile(resolve(DIST, 'RILL-Studio-en.html'), offlineEn);
await copyFile(resolve(ROOT,'tools/studio-viewports.html'),resolve(DIST,'RILL-Viewports.html'));
const viewportTemplate = await readFile(resolve(ROOT,'tools/quiet-viewports.html'),'utf8');
const geometrySource = await readFile(resolve(ROOT,'tools/quiet-dom-geometry.mjs'),'utf8');
await writeFile(resolve(DIST,'RILL-Quiet-Viewports.html'),viewportTemplate.replace(
  '/* RILL_QUIET_DOM_GEOMETRY */',
  ()=>geometrySource.replace('export function','function'),
));

for (const folder of ['src', 'blueprints', 'campaign', 'investigations', 'docs']) {
  let files = [];
  try { files = await walk(resolve(ROOT, folder)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const file of files) {
    const dest = resolve(DIST, folder, file);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(resolve(ROOT, folder, file), dest);
  }
}

const freezeLocks = [
  'reports/quiet/baseline/lock.json',
  'reports/studio/baseline/lock.json',
];
for (const file of freezeLocks) {
  const dest = resolve(DIST, file);
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(resolve(ROOT, file), dest);
}
await copyFile(resolve(ROOT, 'LICENSE'), resolve(DIST, 'LICENSE'));

const sourceEntries = [];
for (const file of await walk(ROOT)) {
  if (file.startsWith('dist/') || file.startsWith('node_modules/') || file.startsWith('artifacts/') || file.endsWith('.zip') || file.endsWith('.tar.gz') || file.endsWith('.png') || file.endsWith('.webm')) continue;
  if (file.startsWith('tools/') || file.startsWith('tests/') || file.startsWith('src/') || file.startsWith('docs/') || freezeLocks.includes(file) || file.startsWith('blueprints/') || file.startsWith('campaign/') || file.startsWith('investigations/') || ['index.html', 'style.css', 'package.json', 'README.md', 'README.en.md', 'LICENSE', 'CONTRACT.md'].includes(file)) sourceEntries.push({ name: `rill/${file}`, bytes: await readFile(resolve(ROOT, file)) });
}
const repairSpec = '.kiro/specs/repair-specimen/requirements.md';
await mkdir(dirname(resolve(DIST, repairSpec)), {recursive:true});
await copyFile(resolve(ROOT, repairSpec), resolve(DIST, repairSpec));
sourceEntries.push({name: 'rill/' + repairSpec, bytes: await readFile(resolve(ROOT, repairSpec))});
for (const file of ['index.html', 'en.html', 'style.css', 'bundle.js', 'worker.js', 'RILL.html', 'RILL-Studio.html', 'RILL-Studio-en.html', 'RILL-Viewports.html', 'RILL-Quiet-Viewports.html']) sourceEntries.push({ name: `rill/dist/${file}`, bytes: await readFile(resolve(DIST, file)) });
sourceEntries.push({ name: 'rill/RILL.html', bytes: Buffer.from(offline) });
sourceEntries.push({ name: 'rill/RILL-Studio.html', bytes: Buffer.from(offline) });
sourceEntries.push({ name: 'rill/RILL-Studio-en.html', bytes: Buffer.from(offlineEn) });
const archive = zip(sourceEntries.sort((a, b) => a.name.localeCompare(b.name)));
await writeFile(resolve(DIST, 'rill-source.zip'), archive);
await writeFile(resolve(DIST, 'RILL-Studio-source.zip'), archive);
const webFiles = [
  'index.html', 'en.html', 'style.css', 'bundle.js', 'worker.js',
  'RILL-Studio.html', 'RILL-Studio-en.html', 'rill-source.zip',
  'docs/examples/permission-before-after.experiment.json', 'LICENSE',
];
const webEntries = await Promise.all(webFiles.map(async name => ({
  name,
  bytes: await readFile(resolve(DIST, name)),
})));
await writeFile(resolve(DIST, 'rill-web.zip'), zip(webEntries));
const manifest = { format: 'rill-build/1', edition:'Quiet Architecture', version:JSON.parse(await readFile(resolve(ROOT,'package.json'),'utf8')).version, blueprints: Object.keys(data).length, bundleBytes: Buffer.byteLength(bundle), offlineBytes: Buffer.byteLength(offline), archiveBytes: archive.length, sourceFiles: sourceEntries.length, dependencies: 0, entryPoints:{'zh-CN':{web:'index.html',offline:'RILL-Studio.html'},en:{web:'en.html',offline:'RILL-Studio-en.html'}} };
await writeFile(resolve(DIST, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify(manifest, null, 2));
console.log(`Built ${relative(process.cwd(), DIST)}; open RILL-Studio.html or RILL-Studio-en.html directly, or serve dist/.`);
