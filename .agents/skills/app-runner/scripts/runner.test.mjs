//
// Copyright 2026 DXOS.org
//

// Run: node --test .agents/skills/app-runner/scripts/runner.test.mjs

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const RUNNER = path.join(import.meta.dirname, 'runner.mjs');

// Reads the version once at startup and runs under a parent shell, as a real dev server runs under its task runner.
const SERVER = `
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
const body = JSON.stringify({
  version: readFileSync('version.txt', 'utf8').trim(),
  secret: readFileSync('secret.env', 'utf8').trim(),
  mode: process.env.MODE,
  leaked: Object.keys(process.env).filter((name) => /^CLAUDE|FAKE_API_KEY/.test(name)),
});
createServer((_, res) => res.end(body)).listen(Number(process.argv[2]), '127.0.0.1');
`;

let repo;
let port;

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const runner = (...args) =>
  spawnSync(process.execPath, [RUNNER, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CODE_FAKE_TOKEN: 'secret', FAKE_API_KEY: 'secret' },
  });
const ok = (...args) => {
  const result = runner(...args);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout;
};
// A pooled socket would still point at the server a bump replaced.
const served = async () => (await fetch(`http://127.0.0.1:${port}/`, { headers: { connection: 'close' } })).json();
const commitVersion = (version) => {
  writeFileSync(path.join(repo, 'version.txt'), version);
  git('commit', '-qam', version);
};
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

before(async () => {
  repo = realpathSync(mkdtempSync(path.join(tmpdir(), 'app-runner-')));
  port = await freePort();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  writeFileSync(path.join(repo, '.gitignore'), '.worktrees/\nsecret.env\n');
  writeFileSync(path.join(repo, 'server.mjs'), SERVER);
  writeFileSync(path.join(repo, 'secret.env'), 'from-primary');
  writeFileSync(path.join(repo, 'version.txt'), 'v1');
  git('add', '.');
  git('commit', '-qm', 'v1');
});

after(() => {
  runner('stop', 'app');
  rmSync(repo, { recursive: true, force: true });
});

void test('pins a commit, moves only on bump, and stops cleanly', async () => {
  const command = `node server.mjs ${port}; true`;
  ok('start', 'app', '--port', String(port), '--link', 'secret.env', '--env', 'MODE=pinned', '--', 'sh', '-c', command);
  assert.deepEqual(await served(), { version: 'v1', secret: 'from-primary', mode: 'pinned', leaked: [] });

  commitVersion('v2');
  assert.equal((await served()).version, 'v1', 'a commit elsewhere must not reach the running app');

  writeFileSync(path.join(repo, 'version.txt'), 'uncommitted');
  const bumped = runner('bump', 'app');
  assert.equal(bumped.status, 0, bumped.stderr);
  assert.match(bumped.stderr, /uncommitted/);
  assert.equal((await served()).version, 'v2');
  git('checkout', '-q', '--', 'version.txt');

  const tree = path.join(repo, '.worktrees/app-runner/app/tree');
  assert.equal(execFileSync('git', ['branch', '--show-current'], { cwd: tree, encoding: 'utf8' }).trim(), '');

  // Someone edited the pinned tree: refuse before stopping the server, and lose nothing.
  writeFileSync(path.join(tree, 'version.txt'), 'edited');
  const refused = runner('bump', 'app');
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /version\.txt/);
  assert.equal((await served()).version, 'v2');
  assert.equal(readFileSync(path.join(tree, 'version.txt'), 'utf8'), 'edited');
  execFileSync('git', ['checkout', '-q', '--', 'version.txt'], { cwd: tree });

  assert.notEqual(runner('bump', 'app', 'no-such-ref').status, 0);
  assert.equal((await served()).version, 'v2', 'a bad ref must leave the app running');

  assert.match(ok('status', 'app'), /running/);
  ok('stop', 'app');
  await assert.rejects(served(), 'stopping must also stop the processes the command started');
  assert.match(ok('status', 'app'), /stopped/);

  // The stored command, environment and links are reused.
  ok('start', 'app');
  assert.equal((await served()).mode, 'pinned');
  assert.match(runner('start', 'app').stderr, /already running/);

  // A new file may be the only copy of someone's work.
  writeFileSync(path.join(tree, 'new.txt'), 'new');
  const kept = runner('remove', 'app');
  assert.notEqual(kept.status, 0);
  assert.match(kept.stderr, /new\.txt/);
  assert.equal((await served()).mode, 'pinned');
  rmSync(path.join(tree, 'new.txt'));

  ok('remove', 'app');
  assert.equal(existsSync(tree), false);
});

void test('stops what a dead command left running before it starts again', async () => {
  // The leader exits at once; its child serves on.
  const command = `node server.mjs ${port} & sleep 2`;
  ok('start', 'orphan', '--port', String(port), '--link', 'secret.env', '--', 'sh', '-c', command);
  const state = JSON.parse(readFileSync(path.join(repo, '.worktrees/app-runner/orphan/state.json'), 'utf8'));
  while (spawnSync('ps', ['-o', 'stat=', '-p', String(state.pid)]).stdout.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await served();
  ok('start', 'orphan');
  ok('remove', 'orphan');
  await assert.rejects(served());
});

void test('runs one command at a time on a runner, and takes over from one that was killed', () => {
  const lock = path.join(repo, '.worktrees/app-runner-locked.lock');
  mkdirSync(path.dirname(lock), { recursive: true });
  const birth = spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout.trim();
  writeFileSync(lock, JSON.stringify({ pid: process.pid, birth }));
  assert.match(runner('stop', 'locked').stderr, /another command/);
  writeFileSync(lock, JSON.stringify({ pid: process.pid, birth: 'earlier' }));
  assert.match(runner('stop', 'locked').stderr, /no runner named/);
  assert.equal(existsSync(lock), false);
});

void test('a failed install is not taken for the one before it', () => {
  ok('start', 'install', '--port', String(port), '--link', 'secret.env', '--', 'node', 'server.mjs', String(port));
  const file = path.join(repo, '.worktrees/app-runner/install/state.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), installed: 'before' }));
  writeFileSync(path.join(repo, 'pnpm-lock.yaml'), 'not: a lockfile');
  git('add', 'pnpm-lock.yaml');
  git('commit', '-qm', 'broken lockfile');
  assert.match(runner('bump', 'install').stderr, /pnpm install failed/);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).installed, undefined);
  ok('remove', 'install');
  git('rm', '-q', 'pnpm-lock.yaml');
  git('commit', '-qm', 'no lockfile');
});

void test('refuses a port another process holds', async (context) => {
  const other = createServer();
  await new Promise((resolve) => other.listen(port, '127.0.0.1', resolve));
  context.after(() => other.close());
  const result = runner('start', 'app', '--port', String(port), '--', 'true');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /in use/);
});

void test('reports a server that exits before it answers', () => {
  const result = runner('start', 'broken', '--port', String(port), '--', 'sh', '-c', 'echo boom; exit 3');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /boom/);
  ok('remove', 'broken');
});
