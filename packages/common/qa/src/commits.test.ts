//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { failureTurn, headsOf, historyOf, lineFrom, suspectsOf } from './commits.ts';
import { type RunSummary } from './matrix.ts';
import { type Commit, type TestStatus } from './report.ts';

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

const runOn = (commit: string, order: number, branch?: string): RunSummary => ({
  run: { id: `run-${order}`, name: 'Nightly', trigger: 'nightly', startedAt: new Date(order).toISOString() },
  source: source(commit, branch),
  machines: [],
  counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
  durationMs: 0,
});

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
    const runs = [runOn('c1', 1), runOn('c9', 3), runOn('b1', 2, 'work')];
    expect(headsOf(runs).map(({ head }) => head)).toEqual(['c9', 'b1']);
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
});
