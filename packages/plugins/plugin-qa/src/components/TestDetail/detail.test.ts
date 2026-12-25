//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { testId } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { type CommitHistory, historyOf } from '#model';

import { budgetOf, budgetsOf } from './budget.ts';
import { changeOf, pointsOf } from './change.ts';
import { viewOf } from './detail.ts';

describe('budgetOf', () => {
  test('passes at the target, warns up to the limit and fails past it', ({ expect }) => {
    const states = [10, 15, 20, 21].map((value) => budgetOf({ value, target: 10, limit: 20 })?.state);
    expect(states).toEqual(['pass', 'warn', 'warn', 'fail']);
  });

  test('uses more of the budget as a higher-is-better value falls', ({ expect }) => {
    const budget = { direction: 'higher', target: 100, limit: 50 } as const;
    expect(budgetOf({ ...budget, value: 100 })).toEqual({ state: 'pass', usage: 0.5, targetUsage: 0.5 });
    expect(budgetOf({ ...budget, value: 25 })).toEqual({ state: 'fail', usage: 2, targetUsage: 0.5 });
  });

  test('handles a missing budget and a budget of zero', ({ expect }) => {
    expect(budgetOf({ value: 1 })).toBeUndefined();
    expect(budgetOf({ value: 0, limit: 0 })).toEqual({ state: 'pass', usage: 0 });
    expect(budgetOf({ value: 1, limit: 0 })).toEqual({ state: 'fail', usage: Infinity });
  });
});

describe('viewOf', () => {
  const client = makeMemoryClient(seedReports());
  const id = testId({ path: ['@dxos/composer-app', 'Projects with tasks'], variant: 'chromium' });

  test('adds budgets and offsets from the run that is selected, and only from it', ({ expect }) => {
    const history = Effect.runSync(client.getHistory({ testId: id }));
    const newest = history?.entries[0].run.run.id ?? '';
    const detail = Effect.runSync(client.getRun({ runId: newest })) ?? undefined;
    if (!history || !detail) {
      throw new Error('The seed has no such test.');
    }
    expect(viewOf(history, detail)?.test?.stages?.[1].offsetMs).toBeGreaterThan(0);
    expect(viewOf(history, detail, history.entries[1].run.run.id)?.test).toBeUndefined();
    expect(viewOf(history, detail, 'another')).toBeUndefined();
    // A run whose reports can be read before its rows are in the history.
    const behind = { ...history, entries: history.entries.slice(1) };
    expect(viewOf(behind, detail, newest)?.stages).toHaveLength(5);
  });
});

describe('budgetsOf', () => {
  const metric = (value: number) => ({ value, target: 10, limit: 20 });
  const result = {
    path: ['package', 'test'],
    kind: 'perf',
    status: 'passed',
    score: 1,
    durationMs: 1,
    metrics: { own: metric(5), free: { value: 1 } },
    stages: [
      {
        name: 'boot',
        status: 'passed',
        durationMs: 1,
        metrics: { kept: metric(10), close: metric(15), missed: metric(30), free: { value: 2 } },
      },
    ],
  } as const;
  const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name);

  test('lists its own budgets and the ones a stage missed, the worst first', ({ expect }) => {
    const { budgeted, listed, met, plain } = budgetsOf(result);
    expect(names(listed)).toEqual(['missed', 'close', 'own']);
    expect([met, budgeted.length]).toEqual([2, 4]);
    expect(names(plain)).toEqual(['free']);
  });

  test('lists every budget of a chosen stage, and none without a test', ({ expect }) => {
    expect(names(budgetsOf(result, 'boot').listed)).toEqual(['kept', 'close', 'missed']);
    expect(budgetsOf(undefined)).toEqual({ budgeted: [], listed: [], met: 0, plain: [] });
  });
});

describe('changeOf', () => {
  const client = makeMemoryClient(seedReports());
  const read = (path: string[], variant?: string, stage?: string) => {
    const history = Effect.runSync(client.getHistory({ testId: testId({ path, variant }) }));
    const newest = history?.entries.at(0)?.run;
    if (!history || !newest) {
      throw new Error(`The seed has no test ${path.join(' ')}.`);
    }
    const { repository, commit } = newest.source;
    const { commits } = Effect.runSync(client.listCommits({ repository, head: commit, limit: 500 }));
    return { points: pointsOf(history.entries, 'durationMs', stage), history: historyOf([commits]) };
  };
  const measure = 'durationMs';

  test('is of the failure when the run in view failed', ({ expect }) => {
    const options = read(['@dxos/composer-e2e', 'Inbox', 'sends a reply'], 'webkit');
    const change = changeOf({ ...options, measure, selectedId: options.points.at(-1)?.run.run.id });
    expect(change.turned).toBe('failed');
    expect(change.suspects?.type === 'commits' && change.suspects.commits.length).toBe(4);
  });

  test('is of the trend when a stage got slower', ({ expect }) => {
    const options = read(['@dxos/composer-app', 'Projects with tasks'], 'chromium', 'open project');
    expect(changeOf({ ...options, measure }).turned).toBe('worse');
  });

  test('names no suspects without a history, and nothing for a steady test', ({ expect }) => {
    const options = read(['@dxos/composer-e2e', 'Inbox', 'sends a reply'], 'webkit');
    const none: CommitHistory = new Map();
    expect(changeOf({ ...options, history: none, measure })).toEqual({ suspects: undefined, turned: 'failed' });
    expect(changeOf({ ...read(['@dxos/echo', 'Query', 'filters by type']), measure })).toEqual({});
  });
});
