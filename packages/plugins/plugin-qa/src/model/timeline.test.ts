//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Commit, type RunSummary, type TestStatus, historyOf, suspectsOf } from '@dxos/qa';

import { turnOf } from './measure.ts';
import { type TestedRun, timelineOf } from './timeline.ts';

/** `c0` is the oldest; each commit's parent is the one before it. */
const makeLine = (length: number, prefix = 'c'): Commit[] =>
  Array.from({ length }, (_, index) => ({
    hash: `${prefix}${index}`,
    ...(index > 0 ? { parent: `${prefix}${index - 1}` } : {}),
    title: `change ${index}`,
    author: 'Ada Moss',
    committedAt: new Date(index * 1000).toISOString(),
  })).reverse();

const history = historyOf([makeLine(20)]);

const source = (commit: string, branch = 'main') => ({ repository: 'dxos/dxos', commit, branch });

const runOn = (commit: string, status: TestStatus, order: number, branch?: string): TestedRun => {
  const run: RunSummary = {
    run: {
      id: `run-${order}`,
      attempt: 1,
      name: 'Nightly',
      trigger: 'nightly',
      startedAt: new Date(order).toISOString(),
    },
    source: source(commit, branch),
    machines: [],
    counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
    durationMs: 0,
  };
  return { run, status };
};

const hashes = (commits: readonly Commit[]) => commits.map(({ hash }) => hash);

describe('turnOf', () => {
  test('a value that left what was normal, however one run in it did', ({ expect }) => {
    const steady = [100, 101, 99, 100, 102, 98, 100];
    expect(turnOf([...steady, 150, 151, undefined, 100, 149, 150, 152], { unit: 'ms' })).toEqual({ before: 6, at: 7 });
    expect(turnOf([...steady, ...steady], { unit: 'ms' })).toBeUndefined();
  });
});

describe('timelineOf', () => {
  const runs = [
    runOn('c18', 'failed', 9),
    runOn('c15', 'failed', 8),
    runOn('c12', 'passed', 7),
    runOn('c9', 'passed', 6),
    runOn('c6', 'flaky', 5),
    runOn('c3', 'passed', 4),
  ];
  const suspects = suspectsOf(history, source('c12'), source('c15'));
  const outline = (rows: ReturnType<typeof timelineOf>) =>
    rows.map((row) => (row.type === 'fold' ? row.commits.length : `${row.commit.hash}${row.suspect ? '?' : ''}`));

  test('keeps the suspects and the runs around them, and folds the rest', ({ expect }) => {
    expect(outline(timelineOf({ history, runs, suspects }))).toEqual(['c18', 2, 'c15?', 'c14?', 'c13?', 'c12', 9]);
  });

  test('keeps the selected run, and every commit is in one row', ({ expect }) => {
    const rows = timelineOf({ history, runs, suspects, selectedRunId: 'run-6' });
    expect(outline(rows)).toEqual(['c18', 2, 'c15?', 'c14?', 'c13?', 'c12', 2, 'c9', 6]);
    const all = rows.flatMap((row) => (row.type === 'fold' ? row.commits : [row]));
    expect(hashes(all.map(({ commit }) => commit))).toEqual(hashes(makeLine(20)).slice(1, 17));
  });

  test('a long range is folded too, apart from the commits around it', ({ expect }) => {
    const far = [runs[0], runOn('c1', 'passed', 1)];
    const rows = timelineOf({ history, runs: far, suspects: suspectsOf(history, source('c1'), source('c18')) });
    expect(outline(rows)).toEqual(['c18?', 16, 'c1']);
    expect(rows[1].suspect).toBe(true);
  });

  test('a run on another branch is not on the line', ({ expect }) => {
    const branch = runOn('b0', 'failed', 10, 'work');
    expect(outline(timelineOf({ history, runs: [branch, ...runs], selectedRunId: 'run-9' }))[0]).toBe('c18');
    expect(timelineOf({ history, runs: [branch] })).toEqual([]);
  });
});
