#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

// Serves an app from a worktree pinned to one commit, so edits elsewhere never reach it. See ../SKILL.md.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { connect } from 'node:net';
import path from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `Usage: node runner.mjs <command>

  start <name> [options] -- <command...>  Create the pinned worktree, install, and serve.
  start <name>                            Serve again with the stored options.
  bump <name> [ref]                       Move to a commit (default: HEAD of the current directory) and restart.
  status [name]                           Commit, state and URL of one runner, or of all.
  logs <name>                             Last lines of the server log.
  stop <name>                             Stop the server; keep the worktree.
  remove <name> [--force]                 Stop the server and delete the worktree; --force drops its ignored files too.

Options for start:
  --port <port>       Port the command listens on (required the first time).
  --ref <ref>         Commit to pin (default: HEAD of the current directory).
  --url <url>         Address to report and probe (default: http://localhost:<port>/).
  --link <path>       Untracked file to symlink from the primary checkout (repeatable), e.g. .env or cert.pem.
  --env <KEY=VALUE>   Environment for the command and the install (repeatable); of your own only the basics (PATH, HOME, ...) pass.
  --timeout <sec>     How long the server may take to answer (default: 600).`;

const LOCKFILE = 'pnpm-lock.yaml';

class RunnerError extends Error {}

const fail = (message) => {
  throw new RunnerError(message);
};
const info = (message) => console.log(message);
const warn = (message) => console.error(`warning: ${message}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const tryGit = (cwd, ...args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : undefined;
};

/** The first worktree git lists is always the primary checkout, whichever worktree this runs from. */
const primary = git(process.cwd(), 'worktree', 'list', '--porcelain')
  .split('\n')[0]
  .replace(/^worktree /, '');
const home = path.join(primary, '.worktrees/app-runner');

const pathsOf = (name) => {
  if (!/^[\w.-]+$/.test(name ?? '') || name.startsWith('.')) {
    fail(`a runner needs a name of letters, digits, dots and dashes\n\n${USAGE}`);
  }
  const dir = path.join(home, name);
  return { dir, tree: path.join(dir, 'tree'), state: path.join(dir, 'state.json'), log: path.join(dir, 'server.log') };
};

const load = (name) => {
  const { state } = pathsOf(name);
  return existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : undefined;
};
const loadExisting = (name) => load(name) ?? fail(`no runner named '${name}'`);
/** The state holds the `--env` values, which may be credentials, so only its owner may read it. */
const save = (name, state) => {
  const { dir, state: file } = pathsOf(name);
  chmodSync(dir, 0o700);
  // Replaced as a whole, since a write cut short would lose the pid of a server that runs. `mode` applies only to a
  // new file, so what an earlier write left goes first.
  const next = `${file}.next`;
  rmSync(next, { force: true });
  writeFileSync(next, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  renameSync(next, file);
};

/** Start time of a process, which tells a recorded pid apart from a later process that reuses it. */
const birthOf = (pid) =>
  spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim() || undefined;
const isRunning = (state) => state.pid !== undefined && birthOf(state.pid) === state.birth;

// The default listener prints that `node:sqlite` is experimental on every command.
process.removeAllListeners('warning');
const { DatabaseSync } = await import('node:sqlite');

const SQLITE_BUSY = 5;

/**
 * Runs `action` with the runner to itself: two commands at once would overwrite each other's record of the server.
 * The lock is SQLite's on an empty database, which the system drops however its process ends.
 */
const withLock = async (name, action) => {
  pathsOf(name);
  const file = path.join(path.dirname(home), `app-runner-${name}.lock.db`);
  mkdirSync(path.dirname(file), { recursive: true });
  const lock = new DatabaseSync(file);
  try {
    try {
      lock.exec('BEGIN EXCLUSIVE');
    } catch (error) {
      if (error.errcode !== SQLITE_BUSY) {
        throw error;
      }
      fail(`another command is changing '${name}'; wait for it, or end it first`);
    }
    return await action();
  } finally {
    lock.close();
  }
};

const isPortTaken = async (port) => {
  const probe = (host) =>
    new Promise((resolve) => {
      const socket = connect({ port, host });
      const done = (taken) => {
        socket.destroy();
        resolve(taken);
      };
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
    });
  return (await Promise.all([probe('127.0.0.1'), probe('::1')])).some(Boolean);
};

/** Any HTTP answer counts; the certificate is not checked, since a dev one may be self-signed. */
const answers = (url) =>
  new Promise((resolve) => {
    const client = url.startsWith('https:') ? https : http;
    const request = client.get(url, { rejectUnauthorized: false, timeout: 5_000 }, (response) => {
      response.destroy();
      resolve(true);
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(false));
  });

const tail = (file, lines = 40) =>
  existsSync(file) ? readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines).join('\n') : '';

const resolveCommit = (ref) =>
  tryGit(process.cwd(), 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`) ?? fail(`unknown commit '${ref}'`);

const describe = (commit) => tryGit(primary, 'log', '-1', '--format=%h %s', commit) ?? commit;

const warnUncommitted = () => {
  if (tryGit(process.cwd(), 'status', '--porcelain', '--untracked-files=no')) {
    warn('this tree has uncommitted changes, which the runner will not have; commit them first to include them');
  }
};

const assertClean = (tree) => {
  const changes = tryGit(tree, 'status', '--porcelain', '--untracked-files=no');
  if (changes) {
    fail(`the pinned worktree ${tree} has edits; move them to a working tree, then restore these files:\n${changes}`);
  }
};

const GENERATED =
  /(^|\/)((node_modules|dist|gen|out|cache|coverage|test-results)\/|(app|test|test-browser)\.log|[^/]+\.tsbuildinfo)$/;

/** Refuses while the tree holds files that removing it would delete, except links and what builds generate. */
const assertNoNewFiles = (tree, links, force) => {
  const list = (...args) =>
    git(tree, 'ls-files', '--others', '--exclude-standard', '-z', ...args)
      .split('\0')
      .filter((file) => file !== '' && !links.includes(file));
  const ignored = force ? [] : list('--ignored', '--directory').filter((file) => !GENERATED.test(file));
  if (ignored.length > 0) {
    fail(
      `the pinned worktree ${tree} has ignored files; move what you need, then remove with --force:\n${ignored.join('\n')}`,
    );
  }
  const files = list();
  if (files.length > 0) {
    fail(`the pinned worktree ${tree} has new files; move them to a working tree first:\n${files.join('\n')}`);
  }
};

/** Git overwrites ignored files on a checkout unless told not to. */
const checkout = (tree, commit) => git(tree, 'checkout', '--quiet', '--detach', '--no-overwrite-ignore', commit);

const linkFiles = (tree, links) => {
  for (const link of links) {
    const source = path.join(primary, link);
    const target = path.join(tree, link);
    if (!existsSync(source)) {
      fail(`--link ${link}: no such file in ${primary}`);
    }
    if (!lstatSync(target, { throwIfNoEntry: false })) {
      mkdirSync(path.dirname(target), { recursive: true });
      symlinkSync(source, target);
    }
  }
};

/** Installs only when the lockfile differs from the one last installed. */
const install = (name, state) => {
  const { tree } = pathsOf(name);
  const lockfile = tryGit(tree, 'rev-parse', '--verify', '--quiet', `HEAD:${LOCKFILE}`);
  if (!lockfile || lockfile === state.installed) {
    return;
  }
  info('Installing dependencies...');
  // A failed install may have changed `node_modules` already, so the last lockfile no longer describes it.
  delete state.installed;
  save(name, state);
  const result = spawnSync('pnpm', ['install', '--frozen-lockfile'], {
    cwd: tree,
    encoding: 'utf8',
    // With the runner's own, since an install may need a proxy or a registry's credential.
    env: { ...inheritedEnv(), ...state.env },
  });
  if (result.status !== 0) {
    fail(`pnpm install failed:\n${`${result.stdout}${result.stderr}`.trimEnd().split('\n').slice(-30).join('\n')}`);
  }
  state.installed = lockfile;
  save(name, state);
};

const INHERITED = new Set([
  ...['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'ZDOTDIR', 'LANG', 'TERM', 'TZ', 'TMPDIR', 'XDG_CONFIG_HOME'],
  ...['LC_ALL', 'LC_COLLATE', 'LC_CTYPE', 'LC_MESSAGES', 'LC_MONETARY', 'LC_NUMERIC', 'LC_TIME'],
  ...['PROTO_HOME', 'PNPM_HOME', 'MOON_CONCURRENCY', 'NODE_OPTIONS'],
  ...['NODE_USE_SYSTEM_CA', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'],
]);

/** A list of what passes, since no pattern recognizes every credential by its name; the rest needs `--env`. */
const inheritedEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => INHERITED.has(name)));

const serve = async (name, state) => {
  const { tree, log } = pathsOf(name);
  if (await isPortTaken(state.port)) {
    fail(`port ${state.port} is in use by another process`);
  }
  const output = openSync(log, 'w');
  // A process group of its own, so that stopping reaches everything the command starts. The shell waits for a line and
  // then becomes the command: if this process dies before it has recorded the pid, the input closes and nothing starts.
  const child = spawn('sh', ['-c', 'read -r _ || exit 1; exec "$@" </dev/null', 'sh', ...state.command], {
    cwd: tree,
    detached: true,
    stdio: ['pipe', output, output],
    env: { ...inheritedEnv(), ...state.env },
  });
  closeSync(output);
  let exited = false;
  child.on('error', (error) => {
    exited = true;
    writeFileSync(log, String(error), { flag: 'a' });
  });
  child.on('exit', () => (exited = true));
  child.unref();
  if (child.pid !== undefined) {
    state.pid = child.pid;
    state.birth = birthOf(child.pid);
    state.answered = false;
    save(name, state);
    child.stdin.end('\n');
  }

  info(`Starting (log: ${log})...`);
  const deadline = Date.now() + state.timeout * 1_000;
  // An answer counts only while the command runs: once it has exited, something else gave it.
  while (!(await answers(state.url)) || exited) {
    if (exited || Date.now() > deadline) {
      await stop(name, state);
      fail(`the server ${exited ? 'exited' : 'did not answer in time'}:\n${tail(log)}`);
    }
    await sleep(500);
  }
  state.answered = true;
  save(name, state);
  info(`Serving ${describe(git(tree, 'rev-parse', 'HEAD').trim())}\n${state.url}`);
};

const signalGroup = (pid, signal) => {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
};

const stop = async (name, state) => {
  if (state.pid !== undefined) {
    // Descendants keep the group alive after its leader exits, but a reused pid must never be signalled.
    const birth = birthOf(state.pid);
    if (birth === undefined || birth === state.birth) {
      signalGroup(state.pid, 'SIGTERM');
      for (let waited = 0; waited < 10_000 && signalGroup(state.pid, 0); waited += 200) {
        await sleep(200);
      }
      signalGroup(state.pid, 'SIGKILL');
    }
  }
  delete state.pid;
  delete state.birth;
  save(name, state);
};

const START_OPTIONS = {
  port: { type: 'string' },
  ref: { type: 'string' },
  url: { type: 'string' },
  link: { type: 'string', multiple: true },
  env: { type: 'string', multiple: true },
  timeout: { type: 'string' },
};

const commands = {
  start: async (args) => {
    const split = args.indexOf('--');
    const command = split === -1 ? [] : args.slice(split + 1);
    const { values, positionals } = parseArgs({
      args: split === -1 ? args : args.slice(0, split),
      options: START_OPTIONS,
      allowPositionals: true,
    });
    const [name] = positionals;
    if (name !== args[0]) {
      fail(`the name comes first\n\n${USAGE}`);
    }
    const { dir, tree } = pathsOf(name);
    const stored = load(name);
    if (stored && isRunning(stored)) {
      fail(`'${name}' is already running at ${stored.url}; use bump to move it, or stop it first`);
    }
    if (stored) {
      // What the command started can outlive it, and is reachable only through the recorded pid.
      await stop(name, stored);
    }
    const port = values.port ? Number(values.port) : stored?.port;
    const state = {
      ...stored,
      command: command.length > 0 ? command : stored?.command,
      port,
      url: values.url ?? (values.port ? `http://localhost:${port}/` : stored?.url),
      links: values.link ?? stored?.links ?? [],
      env: values.env
        ? Object.fromEntries(values.env.map((entry) => entry.split(/=(.*)/s).slice(0, 2)))
        : (stored?.env ?? {}),
      timeout: Number(values.timeout ?? stored?.timeout ?? 600),
    };
    if (!state.command || !port) {
      fail(`the first start of a runner needs --port and a command\n\n${USAGE}`);
    }
    if (await isPortTaken(port)) {
      fail(`port ${port} is in use by another process`);
    }

    const commit = values.ref || !stored ? resolveCommit(values.ref ?? 'HEAD') : undefined;
    if (existsSync(tree)) {
      assertClean(tree);
      if (commit) {
        checkout(tree, commit);
      }
    } else {
      warnUncommitted();
      mkdirSync(dir, { recursive: true });
      git(primary, 'worktree', 'add', '--quiet', '--detach', tree, commit ?? resolveCommit('HEAD'));
    }
    save(name, state);
    linkFiles(tree, state.links);
    install(name, state);
    await serve(name, state);
  },

  bump: async ([name, ref = 'HEAD']) => {
    const state = loadExisting(name);
    const { tree } = pathsOf(name);
    // Everything that can refuse does so before the running app is touched.
    const commit = resolveCommit(ref);
    assertClean(tree);
    if (ref === 'HEAD') {
      warnUncommitted();
    }
    const previous = git(tree, 'rev-parse', 'HEAD').trim();
    // A launch cut short leaves a process that may never have answered; that one is started again.
    if (previous === commit && isRunning(state) && state.answered !== false) {
      info(`Already serving ${describe(commit)}\n${state.url}`);
      return;
    }
    await stop(name, state);
    try {
      checkout(tree, commit);
      install(name, state);
      await serve(name, state);
    } catch (error) {
      fail(`${error.message}\n\nTo go back: node ${process.argv[1]} bump ${name} ${previous.slice(0, 12)}`);
    }
  },

  status: async ([name]) => {
    const names = name ? [name] : existsSync(home) ? readdirSync(home) : [];
    for (const name of names) {
      const state = loadExisting(name);
      const { tree } = pathsOf(name);
      const commit = tryGit(tree, 'rev-parse', 'HEAD') ?? 'no worktree';
      info(`${name}: ${isRunning(state) ? 'running' : 'stopped'} ${state.url}\n  ${describe(commit)}\n  ${tree}`);
    }
  },

  logs: async ([name]) => {
    loadExisting(name);
    info(tail(pathsOf(name).log, 100));
  },

  stop: async ([name]) => {
    await stop(name, loadExisting(name));
    info(`Stopped ${name}`);
  },

  remove: async ([name, ...options]) => {
    const { values } = parseArgs({ args: options, options: { force: { type: 'boolean' } } });
    const state = loadExisting(name);
    const { dir, tree } = pathsOf(name);
    if (existsSync(tree)) {
      assertClean(tree);
      assertNoNewFiles(tree, state.links, values.force);
    }
    await stop(name, state);
    if (existsSync(tree)) {
      // Forced because installed dependencies and links are untracked; edits and new files were refused above.
      git(primary, 'worktree', 'remove', '--force', tree);
    }
    rmSync(dir, { recursive: true, force: true });
    info(`Removed ${name}`);
  },
};

const CHANGES_STATE = ['start', 'bump', 'stop', 'remove'];

const [command, ...args] = process.argv.slice(2);
try {
  const run = commands[command] ?? (() => fail(USAGE));
  await (CHANGES_STATE.includes(command) ? withLock(args[0], () => run(args)) : run(args));
} catch (error) {
  console.error(error instanceof RunnerError ? error.message : error);
  process.exitCode = 1;
}
