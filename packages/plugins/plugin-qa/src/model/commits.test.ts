//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Commit, type RunSummary, type TestStatus } from '@dxos/qa';

import { type TestedRun, failureTurn, headsOf, historyOf, lineFrom, suspectsOf, timelineOf } from './commits.ts';
import { turnOf } from './measure.ts';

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

describe('suspectsOf', () => {
  test('the commits after the good run, up to and with the bad one', ({ expect }) => {
    const several = suspectsOf(history, source('c4'), source('c8'));
    expect(several?.type === 'commits' && hashes(several.commits)).toEqual(['c8', 'c7', 'c6', 'c5']);
    const one = suspectsOf(history, source('c4'), source('c5'));
    expect(one?.type === 'commits' && hashes(one.commits)).toEqual(['c5']);
  });

  test('says why no commit can be named', ({ expect }) => {
    expect(suspectsOf(history, source('c4'), source('c4'))).toEqual({ type: 'same' });
    expect(suspectsOf(history, undefined, source('c4'))).toEqual({ type: 'no-earlier' });
    expect(suspectsOf(history, source('elsewhere'), source('c4'))).toEqual({ type: 'unknown' });
    // The good run tested a later commit, so nothing on the bad one's line came after it.
    expect(suspectsOf(history, source('c8'), source('c4'))).toEqual({ type: 'unknown' });
    expect(suspectsOf(history, source('c3'), { ...source('c4'), dirty: true })).toEqual({ type: 'uncommitted' });
  });

  test('says nothing without a history', ({ expect }) => {
    expect(suspectsOf(historyOf([]), source('c3'), source('c4'))).toBeUndefined();
  });
});

describe('history', () => {
  test('lines that meet are joined, and one that loops ends', ({ expect }) => {
    const [head, ...rest] = makeLine(5);
    const { parent: _, ...cut } = rest[0];
    expect(hashes(lineFrom(historyOf([[head, ...rest], [cut]]), 'c4'))).toEqual(['c4', 'c3', 'c2', 'c1', 'c0']);
    const looped = historyOf([[{ ...head, parent: 'c4' }]]);
    expect(hashes(lineFrom(looped, 'c4'))).toEqual(['c4']);
  });

  test('one head for each branch, the newest first', ({ expect }) => {
    const runs = [runOn('c1', 'passed', 1), runOn('c9', 'passed', 3), runOn('b1', 'passed', 2, 'work')];
    expect(headsOf(runs.map(({ run }) => run)).map(({ head }) => head)).toEqual(['c9', 'b1']);
  });
});

describe('where a test turned', () => {
  const outcomes = (text: string) =>
    [...text].map((letter): { status: TestStatus } | null =>
      letter === ' ' ? null : { status: letter === 'x' ? 'failed' : letter === '-' ? 'skipped' : 'passed' },
    );

  test('the failures around the selected run, or else the latest', ({ expect }) => {
    const runs = outcomes('.xx.. -x x.');
    expect(failureTurn(runs, 2)).toEqual({ before: 0, at: 1 });
    expect(failureTurn(runs, 9)).toEqual({ before: 4, at: 7 });
    expect(failureTurn(runs, 10)).toEqual({ before: 4, at: 7 });
    expect(failureTurn(outcomes('xx'), 1)).toEqual({ at: 0 });
    expect(failureTurn(outcomes('...'), 1)).toBeUndefined();
  });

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
