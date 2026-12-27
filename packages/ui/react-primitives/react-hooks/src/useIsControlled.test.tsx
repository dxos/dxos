//
// Copyright 2026 DXOS.org
//

import { renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { useIsControlled } from './useIsControlled.ts';

describe('useIsControlled', () => {
  test('stays controlled once the host has passed a value', () => {
    const { result, rerender } = renderHook(({ value }: { value?: string }) => useIsControlled(value), {
      initialProps: {},
    });
    expect(result.current).toBe(false);
    rerender({ value: 'a' });
    expect(result.current).toBe(true);
    rerender({ value: undefined });
    expect(result.current).toBe(true);
  });
});
