#!/usr/bin/env node
/** Byte-for-byte freeze check. The baseline was recorded before Studio edits. */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(await readFile(resolve(root, 'reports/studio/baseline/lock.json'), 'utf8'));
const failures = [];
for (const [file, expected] of Object.entries(lock.protectedFiles)) {
  const actual = createHash('sha256').update(await readFile(resolve(root, file))).digest('hex');
  if (actual !== expected) failures.push({ file, expected, actual });
}
const result = {
  schema: 'rill-studio-freeze/1',
  ok: failures.length === 0,
  baselineCommit: lock.baselineCommit,
  protectedFiles: Object.keys(lock.protectedFiles).length,
  blueprints: lock.blueprintCount,
  mismatches: failures,
};
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
