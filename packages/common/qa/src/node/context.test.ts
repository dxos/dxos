//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Commit } from '../report.ts';
import { readCommits } from './context.ts';

describe('readCommits', () => {
  let repository: string;

  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', '-c', 'commit.gpgsign=false', ...args],
      {
        cwd: repository,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ).trim();

  const commit = (title: string) => {
    git('commit', '--allow-empty', '-m', title);
    return git('rev-parse', 'HEAD');
  };

  beforeEach(() => {
    repository = mkdtempSync(path.join(tmpdir(), 'qa-commits-'));
    git('init', '--initial-branch=main');
  });

  afterEach(() => rmSync(repository, { recursive: true }));

  test('a merged branch is one change, and each commit names the one before it', ({ expect }) => {
    const first = commit('first');
    git('checkout', '-b', 'feature');
    commit('work on the branch');
    git('checkout', 'main');
    const second = commit('second: with | and "quotes"');
    git('merge', '--no-ff', '-m', 'merge feature', 'feature');
    const merge = git('rev-parse', 'HEAD');

    const commits = readCommits(repository, merge);
    expect(commits.map(({ hash, parent, title, author }) => ({ hash, parent, title, author }))).toEqual([
      { hash: merge, parent: second, title: 'merge feature', author: 'Ada' },
      { hash: second, parent: first, title: 'second: with | and "quotes"', author: 'Ada' },
      { hash: first, parent: undefined, title: 'first', author: 'Ada' },
    ]);
    expect(Schema.is(Schema.Array(Commit))(commits)).toBe(true);
    expect(readCommits(repository, second)).toHaveLength(2);
  });

  test('a commit the checkout does not hold has no history', ({ expect }) => {
    commit('first');
    expect(readCommits(repository, 'f'.repeat(40))).toEqual([]);
  });
});
