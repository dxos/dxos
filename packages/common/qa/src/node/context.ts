//
// Copyright 2026 DXOS.org
//

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { arch, availableParallelism, hostname, platform, totalmem } from 'node:os';

import { type Commit, type Machine, MAX_COMMITS, type Run, type Source } from '../report.ts';

export type Context = { run: Run; source: Source; machine: Machine; shard?: string };

type Env = Record<string, string | undefined>;

const git = (cwd: string, ...args: string[]): string | undefined => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return undefined;
  }
};

/**
 * The line of history that ends with `commit`, newest first: first parents only, so a merged branch is one change.
 * Empty in a checkout that does not hold the commit, because results without their history are still worth keeping.
 */
export const readCommits = (cwd: string, commit: string): Commit[] => {
  const format = ['%H', '%P', '%an', '%cI', '%s'].join('%x1f');
  const lines = git(cwd, 'log', '--first-parent', `--max-count=${MAX_COMMITS}`, `--format=${format}`, commit, '--');
  if (!lines) {
    return [];
  }
  return lines.split('\n').map((line) => {
    const [hash, parents, author, committedAt, title] = line.split('\x1f');
    const parent = parents.split(' ')[0];
    return { hash, ...(parent ? { parent } : {}), title, author, committedAt };
  });
};

/** The pull request a workflow runs for; `GITHUB_SHA` is then a merge commit no branch holds. */
const readPullRequest = (eventPath: string | undefined): { number: number; sha: string } | undefined => {
  if (!eventPath) {
    return undefined;
  }
  try {
    const { pull_request: pull } = JSON.parse(readFileSync(eventPath, 'utf8'));
    return typeof pull?.number === 'number' && typeof pull?.head?.sha === 'string'
      ? { number: pull.number, sha: pull.head.sha }
      : undefined;
  } catch {
    return undefined;
  }
};

const readMachine = (env: Env): Machine => {
  const cpus = availableParallelism();
  // A CI host is thrown away after the job, so its class is the only thing two runs share.
  const id = env.CI
    ? `${env.RUNNER_NAME?.split(/[\s_-]/)[0] ?? 'ci'}-${platform()}-${arch()}-${cpus}`
    : createHash('sha256').update(hostname()).digest('hex').slice(0, 12);
  return { id, os: platform(), arch: arch(), cpus, memoryBytes: totalmem() };
};

/** Where, when and on what these tests ran, from GitHub's environment or the local checkout. */
export const readContext = ({ cwd, env, startedAt }: { cwd: string; env: Env; startedAt: string }): Context => {
  const machine = readMachine(env);
  if (env.GITHUB_ACTIONS && env.GITHUB_RUN_ID && env.GITHUB_SHA && env.GITHUB_REPOSITORY) {
    const pull = readPullRequest(env.GITHUB_EVENT_PATH);
    const repository = env.GITHUB_REPOSITORY;
    const branch = env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME;
    return {
      run: {
        id: env.GITHUB_RUN_ID,
        attempt: Number(env.GITHUB_RUN_ATTEMPT ?? 1),
        name: env.GITHUB_WORKFLOW ?? 'CI',
        trigger: env.GITHUB_EVENT_NAME === 'schedule' ? 'nightly' : 'ci',
        startedAt,
        url: `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repository}/actions/runs/${env.GITHUB_RUN_ID}`,
      },
      source: {
        repository,
        commit: pull?.sha ?? env.GITHUB_SHA,
        ...(branch ? { branch } : {}),
        ...(pull ? { pullRequest: pull.number } : {}),
      },
      machine,
      shard: env.DX_QA_SHARD || env.GITHUB_JOB,
    };
  }

  const commit = git(cwd, 'rev-parse', 'HEAD');
  if (!commit) {
    throw new Error(`${cwd} is not a git checkout, so the results cannot name the code they tested`);
  }
  const branch = git(cwd, 'branch', '--show-current');
  const remote = git(cwd, 'remote', 'get-url', 'origin');
  return {
    run: { id: `local-${machine.id}-${Date.parse(startedAt)}`, name: 'local', trigger: 'local', startedAt },
    source: {
      repository: remote?.match(/([^/:]+\/[^/]+?)(?:\.git)?$/)?.[1] ?? 'unknown',
      commit,
      ...(branch ? { branch } : {}),
      dirty: Boolean(git(cwd, 'status', '--porcelain', '--untracked-files=no')),
    },
    machine,
  };
};
