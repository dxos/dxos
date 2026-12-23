//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react';
import { describe, test } from 'vitest';

import { resolveTargets } from './targets.ts';
import { useTargetEdits } from './useTargetEdits.ts';

describe('useTargetEdits', () => {
  test('selecting all before the bindings load does not bring back one removed before the save', ({ expect }) => {
    const { result, rerender } = render(new Map());
    act(() => result.current.selectAll());
    rerender({ bound: new Map([['a', 'A']]) });
    expect(result.current.selected).toEqual(['a', 'b']);

    rerender({ bound: new Map() });
    expect(save(result.current.edits, new Map())).toEqual(['b']);
  });

  test('selecting none before the bindings load stops them', ({ expect }) => {
    const { result, rerender } = render(new Map());
    act(() => result.current.selectNone());
    const bound = new Map([['a', 'A']]);
    rerender({ bound });
    expect(result.current.selected).toEqual([]);
    expect(save(result.current.edits, bound)).toEqual([]);
  });
});

const targets = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase() }));

const render = (bound: ReadonlyMap<string, string>) =>
  renderHook(({ bound }) => useTargetEdits(targets, bound), { initialProps: { bound } });

const save = (edits: ReadonlyMap<string, boolean>, bound: ReadonlyMap<string, string>) =>
  resolveTargets({ availableTargets: targets, bound, edits }).map(({ externalId }) => externalId);
