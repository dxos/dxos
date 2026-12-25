//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { type Matrix } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { DEFAULT_VIEW, fitView } from './view.ts';

const matrix = Effect.runSync(makeMemoryClient(seedReports()).getMatrix({}));
const [row] = matrix.rows;
const withDemo: Matrix = { ...matrix, rows: [...matrix.rows, { ...row, kind: 'demo' }] };

describe('fitView', () => {
  test('keeps what the results can show', ({ expect }) => {
    const view = { ...DEFAULT_VIEW, measure: 'score', kind: 'e2e', onlyTroubled: true } as const;
    expect(fitView(view, matrix)).toEqual(view);
  });

  test('a metric that no longer exists falls back, and the other choices stay', ({ expect }) => {
    expect(fitView({ ...DEFAULT_VIEW, axis: 'metrics', measure: 'gone' }, matrix)).toEqual({
      ...DEFAULT_VIEW,
      axis: 'metrics',
    });
  });

  test('demos are chosen only where there are demos', ({ expect }) => {
    const view = { ...DEFAULT_VIEW, kind: 'demo' } as const;
    expect(fitView(view, withDemo).kind).toBe('demo');
    expect(fitView(view, matrix).kind).toBeUndefined();
  });
});
