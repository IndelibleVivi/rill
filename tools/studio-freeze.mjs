#!/usr/bin/env node
/** Check the v2 release's historical locks against the pinned Git tree. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const release = '4e4ea2fdfdd5b4aea6cf7db5ab10c18da1f4f253';
const locks = ['reports/studio/baseline/lock.json', 'reports/quiet/baseline/lock.json'];

function readRelease(path) {
  return execFileSync('git', ['--no-replace-objects', 'cat-file', 'blob', `${release}:${path}`], { cwd: root });
}

try {
  const reports = locks.map(path => {
    const lock = JSON.parse(readRelease(path));
    const files = Object.entries(lock.protectedFiles);
    if (!files.length) throw new Error(`Empty historical lock: ${path}`);
    const mismatches = files.flatMap(([file, expected]) => {
      const actual = createHash('sha256').update(readRelease(file)).digest('hex');
      return actual === expected ? [] : [{ file, expected, actual }];
    });
    return { lock: path, baselineCommit: lock.baselineCommit, protectedFiles: files.length, mismatches };
  });
  const ok = reports.every(report => report.mismatches.length === 0);
  console.log(JSON.stringify({ schema: 'rill-archive-v2/1', ok, release, reports }, null, 2));
  if (!ok) process.exitCode = 1;
} catch (error) {
  console.error(`Could not verify frozen v2 release ${release}. The checkout needs the pinned Git tree.\n${error.message}`);
  process.exitCode = 1;
}
