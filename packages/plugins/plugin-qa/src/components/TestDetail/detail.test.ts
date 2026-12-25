//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { testId } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { budgetOf } from './budget.ts';
import { changeOf, viewOf } from './detail.ts';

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

test('changeOf ignores noise and reads the direction', ({ expect }) => {
  expect(changeOf(105, 100)?.verdict).toBe('same');
  expect(changeOf(150, 100)?.verdict).toBe('worse');
  expect(changeOf(150, 100, { direction: 'higher' })?.verdict).toBe('better');
  expect(changeOf(1, 0)).toBeUndefined();
});

describe('viewOf', () => {
  const client = makeMemoryClient(seedReports());
  const id = testId({ path: ['composer-app', 'perf', 'Projects with tasks'], variant: 'chromium' });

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
