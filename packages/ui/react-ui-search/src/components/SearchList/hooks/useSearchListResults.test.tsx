//
// Copyright 2026 DXOS.org
//

import { act, renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { useSearchListResults } from './useSearchListResults.ts';

describe('useSearchListResults', () => {
  test('keeps the query when the items refresh', () => {
    const { result, rerender } = renderHook(({ items }) => useSearchListResults({ items, fuzzy: false }), {
      initialProps: { items: ['apple', 'pear'] },
    });
    act(() => result.current.handleSearch('app'));
    expect(result.current.results).toEqual(['apple']);

    rerender({ items: ['apple', 'pear', 'pineapple'] });
    expect(result.current.query).toBe('app');
    expect(result.current.results).toEqual(['apple', 'pineapple']);
  });
});
