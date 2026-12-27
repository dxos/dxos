//
// Copyright 2026 DXOS.org
//

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import { type KeyAction, type KeyEventLike, keyAction } from '../../model/index.ts';

/** What `actionOf` reads of a key event on the layer: the chord, what it was typed on, and the layer itself. */
export type SceneKeyEvent = KeyEventLike & { target: EventTarget | null; currentTarget: EventTarget | null };

/** A world axis a held key holds a drag to. */
export type HeldAxis = 'x' | 'y' | 'z';

export type UseSceneKeys3DOptions = {
  /** The scene's canvas, which Babylon focuses: a key typed on it, or on the layer itself, is the scene's. */
  canvas: RefObject<HTMLCanvasElement | null>;
  /** The held axis changed: pressed, let go, or dropped when the window lost focus. */
  onAxisChange?: () => void;
};

export type SceneKeys3D = {
  /** Alt is held, which frees the gesture under way from the grid. */
  alt: boolean;
  /** The axis whose key (X, Y or Z) is down, which holds a body drag and a line being drawn to it. */
  axis: RefObject<HeldAxis | undefined>;
  /**
   * The action a key on the scene asks for, from the shared bindings (`keyAction`); undefined for a key typed in a panel
   * over it (a form field's), or one no binding names.
   */
  actionOf: (event: SceneKeyEvent) => KeyAction | undefined;
};

/**
 * The 3D interaction layer's keys, the counterpart of 2D's `useSceneKeys`: the chords come from the same bindings, and the
 * held keys (Alt, an axis letter) are read from the window, since a gesture holds them wherever the pointer is.
 */
export const useSceneKeys3D = ({ canvas, onAxisChange }: UseSceneKeys3DOptions): SceneKeys3D => {
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => setAlt(event.altKey);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);

  const axis = useRef<HeldAxis>(undefined);
  // The latest callback, so a re-render does not re-attach the window's listeners.
  const changed = useRef(onAxisChange);
  changed.current = onAxisChange;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      // A chord (undo is the command key with Z) holds no axis, and its letter's release is never reported on macOS.
      if ((key !== 'x' && key !== 'y' && key !== 'z') || event.metaKey || event.ctrlKey) {
        return;
      }
      const next = event.type === 'keydown' ? key : axis.current === key ? undefined : axis.current;
      if (next !== axis.current) {
        axis.current = next;
        changed.current?.();
      }
    };
    // A key let go while the window had lost focus never reports its release.
    const onBlur = () => {
      axis.current = undefined;
      changed.current?.();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const actionOf = useCallback(
    (event: SceneKeyEvent) =>
      event.target !== event.currentTarget && event.target !== canvas.current ? undefined : keyAction(event),
    [canvas],
  );

  return { alt, axis, actionOf };
};
