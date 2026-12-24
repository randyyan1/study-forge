/**
 * Pre-push gate: same file checks and tests as StudyForge CI Quality Gate.
 * Exit 0 only when every check passes.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function fail(message, status = 1) {
  console.error(message);
  process.exit(status);
}

function run(label, command, args, extraEnv = {}) {
  console.log(`\n==> ${label}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) fail(`${label} failed to start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed.`, result.status ?? 1);
}

function list(dir, suffix) {
  return fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith(suffix))
    .sort()
    .map((name) => `${dir}/${name}`);
}

const syntaxFiles = [
  ...list('js', '.js'),
  'desktop/main.js',
  'desktop/preload.js',
  'desktop/ibkr-relay-template.mjs',
  'desktop/sf-serve.mjs',
  'desktop/sf-cloud.mjs',
  ...list('tests', '.mjs'),
  ...list('scripts', '.mjs'),
];

console.log('Study Forge pre-push gate');
for (const file of syntaxFiles) {
  run(`syntax check ${file}`, process.execPath, ['--check', file]);
}

run('module contracts', process.execPath, ['tests/verify-modules.mjs']);
run('unit tests', process.execPath, ['--test', 'tests/studyforge.test.mjs'], {
  SF_TEST_IMPORT: '1',
});
run('CI file audit', process.execPath, ['scripts/ci-audit.mjs']);

console.log('\nPre-push gate passed.');
