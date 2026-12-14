//
// Copyright 2026 DXOS.org
//

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { useNow } from './useNow.ts';

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('ticks while active', () => {
    const { result } = renderHook(() => useNow(true, 1_000));
    expect(result.current).toBe(1_000_000);
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(result.current).toBe(1_003_000);
  });

  test('holds no timer while inactive', () => {
    const { result } = renderHook(() => useNow(false, 1_000));
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(result.current).toBe(1_000_000);
  });

  test('stops when it goes inactive and on unmount', () => {
    const { result, rerender, unmount } = renderHook(({ active }) => useNow(active, 1_000), {
      initialProps: { active: true },
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(1_001_000);
    rerender({ active: false });
    expect(vi.getTimerCount()).toBe(0);
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(result.current).toBe(1_001_000);
    rerender({ active: true });
    expect(result.current).toBe(1_006_000);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
