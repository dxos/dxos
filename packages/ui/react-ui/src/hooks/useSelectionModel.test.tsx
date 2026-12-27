//
// Copyright 2026 DXOS.org
//

import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import React, { act } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { type UseSelectionModelOptions, useSelectionModel } from './useSelectionModel.ts';

const setup = (options: UseSelectionModelOptions) => {
  const onSelect = vi.fn();
  const { result } = renderHook(() => useSelectionModel({ onSelect, ...options }));
  return { onSelect, model: () => result.current, ids: () => [...result.current.value] };
};

const List = (options: UseSelectionModelOptions) => {
  const { bind } = useSelectionModel(options);
  return (
    <>
      {['a', 'b', 'c'].map((id) => (
        <div key={id} role='option' {...bind(id)}>
          {id}
        </div>
      ))}
    </>
  );
};

const click = (name: string, init?: MouseEventInit) => fireEvent.click(screen.getByRole('option', { name }), init);
const selected = () => screen.queryAllByRole('option', { selected: true }).map((element) => element.textContent);

describe('useSelectionModel', () => {
  afterEach(cleanup);

  test('multi: selects, extends, toggles and clears', () => {
    const { model, ids, onSelect } = setup({ mode: 'multi' });
    act(() => model().select(['a', 'b']));
    expect(ids()).toEqual(['a', 'b']);
    act(() => model().extend(['b', 'c']));
    expect(ids()).toEqual(['a', 'b', 'c']);
    act(() => model().toggle('a'));
    expect(ids()).toEqual(['b', 'c']);
    act(() => model().toggle('a'));
    expect(ids()).toEqual(['b', 'c', 'a']);
    act(() => model().clear());
    expect(ids()).toEqual([]);
    expect(onSelect).toHaveBeenCalledTimes(5);
  });

  test('single: never holds more than one', () => {
    const { model, ids } = setup({ mode: 'single' });
    act(() => model().select(['a', 'b']));
    expect(ids()).toEqual(['b']);
    act(() => model().extend(['c']));
    expect(ids()).toEqual(['c']);
    act(() => model().toggle('a'));
    expect(ids()).toEqual(['a']);
    act(() => model().toggle('a'));
    expect(ids()).toEqual([]);
  });

  test('single: keeps the last of several ids it is given or left with by a change of mode', () => {
    const several = new Set(['a', 'b']);
    expect(setup({ mode: 'single', defaultValue: several }).ids()).toEqual(['b']);
    expect(setup({ mode: 'single', value: several }).ids()).toEqual(['b']);

    const initialProps: UseSelectionModelOptions = { mode: 'multi', defaultValue: several };
    const { result, rerender } = renderHook((options: UseSelectionModelOptions) => useSelectionModel(options), {
      initialProps,
    });
    expect([...result.current.value]).toEqual(['a', 'b']);
    rerender({ ...initialProps, mode: 'single' });
    expect([...result.current.value]).toEqual(['b']);
    expect(result.current.bind('a')['aria-selected']).toBe(false);
  });

  test('does not emit when the selection would not change', () => {
    const { model, onSelect } = setup({ mode: 'multi', defaultValue: new Set(['a', 'b']) });
    act(() => model().select(['b', 'a']));
    act(() => model().extend(['a']));
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a controlled value changes only when the caller changes it', () => {
    const { model, ids, onSelect } = setup({ mode: 'multi', value: new Set(['a']) });
    act(() => model().select(['b']));
    expect(onSelect).toHaveBeenCalledWith(new Set(['b']));
    expect(ids()).toEqual(['a']);
  });

  test('multi: a click selects one, Shift adds and Cmd or Ctrl toggles', () => {
    render(<List mode='multi' />);
    click('a');
    expect(selected()).toEqual(['a']);
    click('b');
    expect(selected()).toEqual(['b']);
    click('b');
    expect(selected()).toEqual(['b']);
    click('c', { shiftKey: true });
    expect(selected()).toEqual(['b', 'c']);
    click('b', { metaKey: true });
    expect(selected()).toEqual(['c']);
    click('a', { ctrlKey: true });
    expect(selected()).toEqual(['a', 'c']);
  });

  test('single: Shift-click moves the selection and Cmd-click clears it', () => {
    render(<List mode='single' />);
    click('a');
    click('b', { shiftKey: true });
    expect(selected()).toEqual(['b']);
    click('b', { metaKey: true });
    expect(selected()).toEqual([]);
  });
});
