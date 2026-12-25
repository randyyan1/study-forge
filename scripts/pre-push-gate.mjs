/**
 * Pre-push gate: same file checks and tests as StudyForge CI Quality Gate.
 * Exit 0 only when every check passes.
 *
 * Manual run checks the working tree:
 *   node scripts/pre-push-gate.mjs
 *
 * Hook run checks each commit Git is about to push:
 *   node scripts/pre-push-gate.mjs --pre-push
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(scriptPath), '..');
const ZERO_SHA = /^(0{40}|0{64})$/;

class GateError extends Error {
  constructor(message, status = 1) {
    super(message);
    this.status = status;
  }
}

function fail(message, status = 1) {
  throw new GateError(message, status);
}

function git(args, cwd = repoRoot) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
  });
  if (result.error) fail(`git ${args.join(' ')} failed to start: ${result.error.message}`);
  if (result.status !== 0) {
    fail((result.stderr || result.stdout || `git ${args.join(' ')} failed.`).trim(), result.status ?? 1);
  }
  return (result.stdout || '').trim();
}

function run(label, command, args, cwd, extraEnv = {}) {
  console.log(`\n==> ${label}`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) fail(`${label} failed to start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed.`, result.status ?? 1);
}

function list(root, dir, suffix) {
  return fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith(suffix))
    .sort()
    .map((name) => `${dir}/${name}`);
}

function runChecks(root) {
  const syntaxFiles = [
    ...list(root, 'js', '.js'),
    'desktop/main.js',
    'desktop/preload.js',
    'desktop/ibkr-relay-template.mjs',
    'desktop/sf-serve.mjs',
    'desktop/sf-cloud.mjs',
    'desktop/sf-game-link.mjs',
    ...list(root, 'tests', '.mjs'),
    ...list(root, 'scripts', '.mjs'),
  ];

  console.log(`Study Forge pre-push gate (${root})`);
  for (const file of syntaxFiles) {
    run(`syntax check ${file}`, process.execPath, ['--check', file], root);
  }

  run('module contracts', process.execPath, ['tests/verify-modules.mjs'], root);
  run('unit tests', process.execPath, ['--test', 'tests/studyforge.test.mjs'], root, {
    SF_TEST_IMPORT: '1',
  });
  run('CI file audit', process.execPath, ['scripts/ci-audit.mjs'], root);

  console.log('\nPre-push gate passed.');
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (error) {
    if (error && error.code === 'EAGAIN') return '';
    throw error;
  }
}

function commitsFromPushRefs(stdinText) {
  const commits = [];
  const seen = new Set();
  for (const rawLine of stdinText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) fail(`Unrecognized pre-push ref line: ${line}`);
    const localSha = parts[1];
    if (ZERO_SHA.test(localSha)) continue;
    const commit = git(['rev-parse', '--verify', `${localSha}^{commit}`]);
    if (!seen.has(commit)) {
      seen.add(commit);
      commits.push(commit);
    }
  }
  return commits;
}

function checkCommit(commit) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-pre-push-'));
  const tree = path.join(tmp, 'tree');
  try {
    console.log(`\nChecking pushed commit ${commit}`);
    git(['worktree', 'add', '--detach', tree, commit]);
    runChecks(tree);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', tree], {
      cwd: repoRoot,
      stdio: 'ignore',
    });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

try {
  if (process.argv.includes('--pre-push')) {
    process.chdir(repoRoot);
    const commits = commitsFromPushRefs(readStdin());
    if (commits.length === 0) {
      console.log('Pre-push gate: no commits to check.');
    } else {
      for (const commit of commits) checkCommit(commit);
    }
  } else {
    const root = process.env.SF_GATE_ROOT
      ? path.resolve(process.env.SF_GATE_ROOT)
      : process.cwd();
    runChecks(root);
  }
} catch (error) {
  if (error instanceof GateError) {
    console.error(error.message);
    process.exit(error.status);
  }
  throw error;
}
