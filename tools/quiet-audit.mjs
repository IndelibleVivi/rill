#!/usr/bin/env node
/** Fast bilingual checks on the generated v3 web and standalone artifacts. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

const read = name => readFile(new URL(`../dist/${name}`, import.meta.url), 'utf8');
const [manifestJSON, bundle, worker, css, packageJSON] = await Promise.all([
  read('build-manifest.json'), read('bundle.js'), read('worker.js'), read('style.css'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
]);
const manifest = JSON.parse(manifestJSON);
assert.equal(manifest.version, JSON.parse(packageJSON).version, 'Build version differs from package.json');
assert.equal(manifest.bundleBytes, Buffer.byteLength(bundle), 'Bundle size differs from the manifest');
assert.ok(css.trim(), 'Empty built stylesheet');
assert.ok(bundle.includes(`globalThis.RILL_VERSION = ${JSON.stringify(manifest.version)};`), 'Runtime and manifest versions differ');
new Script(bundle, { filename: 'dist/bundle.js' });
new Script(worker, { filename: 'dist/worker.js' });

const entries = {
  'zh-CN': { web: 'index.html', offline: 'RILL-Studio.html', alternate: 'en.html' },
  en: { web: 'en.html', offline: 'RILL-Studio-en.html', alternate: 'index.html' },
};
for (const [locale, { web, offline, alternate }] of Object.entries(entries)) {
  assert.deepEqual(manifest.entryPoints[locale], { web, offline });
  for (const [file, standalone] of [[web, false], [offline, true]]) {
    const html = await read(file);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, new RegExp(`<html\\b[^>]*\\blang="${locale}"`), file);

    // Executable payloads contain both languages. Check localized markup itself.
    const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
    const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, `Duplicate IDs in ${file}`);
    for (const id of ['app', 'field', 'step']) assert.ok(ids.includes(id), `${file} lacks #${id}`);
    if (locale === 'en') assert.doesNotMatch(markup, /\p{Script=Han}/u, file);
    else assert.match(markup, /\p{Script=Han}/u, file);

    if (standalone) {
      assert.ok(html.includes(css.replaceAll('</style', '<\\/style')), `${file} lacks its built stylesheet`);
      assert.ok(html.includes(bundle.replaceAll('</script', '<\\/script')), `${file} lacks its built script`);
      assert.doesNotMatch(html, /<script\b[^>]*\bsrc=|<link\b[^>]*\brel="stylesheet"/i, file);
    } else {
      assert.match(html, /<script\s+src="bundle\.js"/, file);
      assert.match(html, /<link\s+rel="stylesheet"\s+href="style\.css"/, file);
      const languageLink = html.match(/<a\b[^>]*\bid="language-link"[^>]*>/)?.[0];
      assert.ok(languageLink?.includes(`href="${alternate}"`), `${file} lacks the alternate locale link`);
    }
    console.log(`PASS ${locale} ${file}`);
  }
}
