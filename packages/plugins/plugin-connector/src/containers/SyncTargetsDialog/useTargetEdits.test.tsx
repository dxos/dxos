//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react';
import { describe, test } from 'vitest';

import { getUnlistedTargets, resolveTargets } from './targets.ts';
import { useTargetEdits } from './useTargetEdits.ts';

describe('useTargetEdits', () => {
  test('selecting all before the bindings load does not bring back one removed before the save', ({ expect }) => {
    const { result, rerender } = render(new Map());
    act(() => result.current.selectAll());
    rerender({ bound: new Map([['a', 'A']]) });
    expect(result.current.selected).toEqual(['a', 'b']);

    rerender({ bound: new Map() });
    expect(save(result.current, new Map())).toEqual([
      { externalId: 'a', name: 'A', keep: true },
      { externalId: 'b', name: 'B' },
    ]);
  });

  test('selecting none before the bindings load stops them, listed or not', ({ expect }) => {
    const { result, rerender } = render(new Map());
    act(() => result.current.selectNone());
    const bound = new Map([
      ['a', 'A'],
      ['archived', 'Archived'],
    ]);
    rerender({ bound });
    expect(result.current.selected).toEqual([]);
    expect(save(result.current, bound)).toEqual([]);
  });

  test('selecting none stops a binding that only the save has seen', ({ expect }) => {
    const { result } = render(new Map());
    act(() => result.current.selectNone());
    expect(save(result.current, new Map([['archived', 'Archived']]))).toEqual([]);
  });

  test('a target selected again after selecting none stays selected as bindings change', ({ expect }) => {
    const { result, rerender } = render(new Map([['archived', 'Archived']]));
    act(() => result.current.selectNone());
    act(() => result.current.select(['archived']));
    rerender({
      bound: new Map([
        ['archived', 'Archived'],
        ['b', 'B'],
      ]),
    });
    expect(result.current.selected).toEqual(['archived']);
  });
});

const targets = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase() }));

const render = (bound: ReadonlyMap<string, string>) =>
  renderHook(({ bound }) => useTargetEdits([...targets, ...getUnlistedTargets(targets, bound)], bound), {
    initialProps: { bound },
  });

const save = ({ getEdits }: ReturnType<typeof useTargetEdits>, bound: ReadonlyMap<string, string>) =>
  resolveTargets({ availableTargets: targets, bound, edits: getEdits(bound) });
