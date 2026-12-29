//
// Copyright 2026 DXOS.org
//

// Run: node --test .agents/skills/app-runner/scripts/runner.test.mjs

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { COMMIT_PATH, commitChanged, servedCommit } from './pinned-client.mjs';

const RUNNER = path.join(import.meta.dirname, 'runner.mjs');

// Reads the version once at startup and runs under a parent shell, as a real dev server runs under its task runner.
const SERVER = `
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
const body = JSON.stringify({
  version: readFileSync('version.txt', 'utf8').trim(),
  secret: readFileSync('secret.env', 'utf8').trim(),
  mode: process.env.MODE,
  leaked: Object.keys(process.env).filter((name) => /^CLAUDE|FAKE_/.test(name)),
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
    env: {
      ...process.env,
      CLAUDE_CODE_FAKE_TOKEN: 'secret',
      FAKE_API_KEY: 'secret',
      FAKE_DATABASE_URL: 'secret',
      LC_FAKE_KEY: 'secret',
    },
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
  writeFileSync(path.join(repo, '.gitignore'), '.worktrees/\nnode_modules\nsecret.env\n*.log\ndist/\n');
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

  // The state holds the `--env` values.
  const dir = path.dirname(tree);
  const modes = () => [dir, path.join(dir, 'state.json')].map((file) => statSync(file).mode & 0o777);
  assert.deepEqual(modes(), [0o700, 0o600]);
  chmodSync(dir, 0o755);
  chmodSync(path.join(dir, 'state.json'), 0o644);

  // The same commit again leaves a server alone once it has answered, and starts it again when it never did.
  const stateFile = path.join(dir, 'state.json');
  const readState = () => JSON.parse(readFileSync(stateFile, 'utf8'));
  const { pid } = readState();
  assert.match(ok('bump', 'app'), /Already serving/);
  assert.equal(readState().pid, pid);
  // The state is replaced, not written over: what a write that was cut short left is no part of it.
  writeFileSync(`${stateFile}.next`, '{"pid":', { mode: 0o644 });
  writeFileSync(stateFile, JSON.stringify({ ...readState(), answered: false }));
  ok('bump', 'app');
  assert.notEqual(readState().pid, pid);
  assert.equal(existsSync(`${stateFile}.next`), false);
  assert.equal(statSync(stateFile).mode & 0o777, 0o600);
  assert.equal((await served()).version, 'v2');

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

  assert.deepEqual(modes(), [0o700, 0o600], 'a state written before must be closed too');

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

  // Ignored, but no build made it; what builds make does not count.
  writeFileSync(path.join(tree, 'notes.log'), 'mine');
  writeFileSync(path.join(tree, 'app.log'), '');
  mkdirSync(path.join(tree, 'dist'));
  writeFileSync(path.join(tree, 'dist/index.js'), '');
  const ignored = runner('remove', 'app');
  assert.notEqual(ignored.status, 0);
  assert.match(ignored.stderr, /--force:\nnotes\.log$/m);
  assert.doesNotMatch(ignored.stderr, /dist|app\.log|secret\.env/);
  assert.equal((await served()).mode, 'pinned');

  ok('remove', 'app', '--force');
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

void test('runs one command at a time on a runner, and takes over from one that was killed', async (context) => {
  mkdirSync(path.join(repo, '.worktrees'), { recursive: true });
  const file = path.join(repo, '.worktrees/app-runner-locked.lock.db');
  const hold = `
    const { DatabaseSync } = require('node:sqlite');
    const lock = new DatabaseSync(process.argv[1]);
    lock.exec('BEGIN EXCLUSIVE');
    console.log('held');
    setInterval(() => lock, 1000);
  `;
  const holder = spawn(process.execPath, ['-e', hold, file], { stdio: ['ignore', 'pipe', 'ignore'] });
  context.after(() => holder.kill('SIGKILL'));
  await once(holder.stdout, 'data');
  assert.match(runner('stop', 'locked').stderr, /another command/);
  const exited = once(holder, 'exit');
  holder.kill('SIGKILL');
  await exited;
  // Several find the killed holder's lock at the same moment: one gets it, and only that one starts a server.
  const start = async () => {
    const args = ['start', 'locked', '--port', String(port), '--link', 'secret.env'];
    const child = spawn(process.execPath, [RUNNER, ...args, '--', 'node', 'server.mjs', String(port)], { cwd: repo });
    let errors = '';
    child.stderr.on('data', (data) => (errors += data));
    const [status] = await once(child, 'close');
    return { status, errors };
  };
  const results = await Promise.all(Array.from({ length: 6 }, start));
  assert.equal(results.filter(({ status }) => status === 0).length, 1);
  for (const { errors } of results.filter(({ status }) => status !== 0)) {
    assert.match(errors, /another command|already running/);
  }
  await served();
  ok('remove', 'locked');
  await assert.rejects(served(), 'the recorded server is the one that ran');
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

void test('an install gets the environment given for the runner', () => {
  const bin = path.join(repo, '.worktrees/bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'pnpm'), '#!/bin/sh\necho "proxy=$HTTPS_PROXY leaked=$FAKE_API_KEY"\nexit 1\n', {
    mode: 0o755,
  });
  writeFileSync(path.join(repo, 'pnpm-lock.yaml'), 'any');
  git('add', 'pnpm-lock.yaml');
  git('commit', '-qm', 'lockfile');
  const env = ['--env', `PATH=${bin}:${process.env.PATH}`, '--env', 'HTTPS_PROXY=http://proxy'];
  const result = spawnSync(
    process.execPath,
    [RUNNER, 'start', 'proxied', '--port', String(port), ...env, '--', 'true'],
    {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_API_KEY: 'secret' },
    },
  );
  assert.match(result.stderr, /proxy=http:\/\/proxy leaked=$/m);
  ok('remove', 'proxied');
  git('rm', '-q', 'pnpm-lock.yaml');
  git('commit', '-qm', 'no lockfile again');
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

void test('a page learns of a bump, and of nothing else', async (context) => {
  symlinkSync(path.join(import.meta.dirname, '../../../../node_modules'), path.join(repo, 'node_modules'));
  writeFileSync(path.join(repo, 'index.html'), '<!doctype html><title>app</title>');
  // Proves that the app's own config is still in effect.
  writeFileSync(
    path.join(repo, 'vite.config.mjs'),
    `export default { plugins: [{ name: 'app', transformIndexHtml: (html) => html.replace('app', 'configured') }] };`,
  );
  git('add', '.');
  git('commit', '-qm', 'vite');
  const commit = git('rev-parse', 'HEAD');
  const vitePort = await freePort();
  const origin = `http://127.0.0.1:${vitePort}`;
  const url = `${origin}${COMMIT_PATH}`;
  const command = `node_modules/.bin/vite dev --host 127.0.0.1 --port ${vitePort} --strictPort`.split(' ');
  const config = path.join(import.meta.dirname, 'pinned.vite.mjs');
  context.after(() => runner('stop', 'page'));
  const options = ['--port', String(vitePort), '--url', origin, '--link', 'node_modules'];
  ok('start', 'page', ...options, '--', ...command, '--config', config);

  const html = await (await fetch(origin)).text();
  assert.match(html, /<title>configured</);
  const [, script] = html.match(/src="([^"]*app-runner[^"]*)"/) ?? [];
  const client = await fetch(origin + script);
  assert.equal(client.status, 200);
  assert.match(await client.text(), /import\.meta\.hot = /, 'without a hot context the page gets no disconnect event');
  assert.equal(await servedCommit(url), commit);
  assert.match(html, new RegExp(`<meta name="app-runner-commit" content="${commit}">`));

  let changed = false;
  const waiting = commitChanged(url, commit, 50).then(() => (changed = true));
  await sleep(500);
  assert.equal(changed, false, 'a server that answers with the same commit is no reason to reload');
  ok('stop', 'page');
  ok('start', 'page');
  await sleep(500);
  assert.equal(changed, false, 'neither is a restart on the same commit');

  commitVersion('v-page');
  ok('bump', 'page');
  await waiting;
  assert.equal(await servedCommit(url), git('rev-parse', 'HEAD'));
});

void test('a page compares with the commit it was served from, whatever its first requests answer', async (context) => {
  const { fetch, document } = globalThis;
  context.after(() => Object.assign(globalThis, { fetch, document }));
  globalThis.document = { querySelector: () => ({ content: 'first' }) };
  let served;
  globalThis.fetch = async () => {
    if (served === undefined) {
      throw new TypeError('fetch failed');
    }
    return new Response(served);
  };

  /** Loads the page's script in a page of the first commit, and returns what Vite waits for before a reload. */
  const loadPage = async (id) => {
    const source = readFileSync(path.join(import.meta.dirname, 'pinned-client.mjs'), 'utf8');
    let listener;
    globalThis.hot = { on: (_event, handler) => (listener = handler) };
    const script = `import.meta.hot = globalThis.hot; // ${id}\n${source}`;
    await import(`data:text/javascript,${encodeURIComponent(script)}`);
    await sleep(50);
    return listener;
  };

  const offline = await loadPage('offline');
  served = 'first';
  let reloads = false;
  const waiting = offline().then(() => (reloads = true));
  await sleep(200);
  assert.equal(reloads, false, 'the same commit is no change, though the server did not answer at first');

  served = 'second';
  await waiting;
  const late = await loadPage('late');
  assert.equal(
    await Promise.race([late().then(() => 'reloads'), sleep(200).then(() => 'waits')]),
    'reloads',
    'a bump before the first request is a change',
  );
});
