//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { type KeyEventLike } from '../../model/index.ts';
import { useSceneKeys3D } from './useSceneKeys3D.ts';

const press = (type: 'keydown' | 'keyup', key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, { key, ...init }));
  });

const setup = () => {
  const canvas = document.createElement('canvas');
  const onAxisChange = vi.fn();
  const hook = renderHook(() => useSceneKeys3D({ canvas: { current: canvas }, onAxisChange }));
  return { canvas, onAxisChange, hook };
};

/** A key event on the layer as React passes it: what was typed on, and the layer the handler is on. */
const keyOn = (target: EventTarget, currentTarget: EventTarget, key: string, init: Partial<KeyEventLike> = {}) => ({
  target,
  currentTarget,
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...init,
});

describe('useSceneKeys3D', () => {
  test('Alt held frees the gesture from the grid until it is let go', () => {
    const { hook } = setup();
    expect(hook.result.current.alt).toBe(false);
    press('keydown', 'Alt', { altKey: true });
    expect(hook.result.current.alt).toBe(true);
    press('keyup', 'Alt');
    expect(hook.result.current.alt).toBe(false);
  });

  test('X, Y or Z held holds the axis, a chord holds none, and losing focus drops it', () => {
    const { hook, onAxisChange } = setup();
    press('keydown', 'x');
    expect(hook.result.current.axis.current).toBe('x');
    press('keydown', 'z', { metaKey: true });
    expect(hook.result.current.axis.current).toBe('x');
    press('keyup', 'y');
    expect(hook.result.current.axis.current).toBe('x');
    press('keyup', 'x');
    expect(hook.result.current.axis.current).toBeUndefined();
    press('keydown', 'y');
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(hook.result.current.axis.current).toBeUndefined();
    expect(onAxisChange).toHaveBeenCalledTimes(4);
  });

  test('a key on the scene or its canvas names its action from the shared bindings; one typed in a panel names none', () => {
    const { canvas, hook } = setup();
    const layer = document.createElement('div');
    const field = document.createElement('input');
    const { actionOf } = hook.result.current;
    expect(actionOf(keyOn(canvas, layer, 'Escape'))).toBe('cancel');
    expect(actionOf(keyOn(layer, layer, 'Backspace'))).toBe('delete');
    expect(actionOf(keyOn(canvas, layer, 'a', { metaKey: true }))).toBe('selectAll');
    expect(actionOf(keyOn(field, layer, 'Escape'))).toBeUndefined();
    expect(actionOf(keyOn(canvas, layer, 'q'))).toBeUndefined();
  });
});
