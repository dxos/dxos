//
// Copyright 2026 DXOS.org
//

import { useCallback, useMemo, useRef, useState } from 'react';

/** Edits naming the same step in a row are undone together; `within` ends the step after a pause that long, in ms. */
export type HistoryStep = { key: string; within?: number };

export type History<T> = {
  canUndo: boolean;
  canRedo: boolean;
  /** Keeps `snapshot`, the state an edit is about to replace, unless the edit continues the step before it. */
  record: (snapshot: T, step?: HistoryStep) => void;
  /** The state to go back to, given the one being left; `undefined` when there is none. */
  undo: (current: T) => T | undefined;
  redo: (current: T) => T | undefined;
  /** Forgets every step: what they would restore no longer follows from the state. */
  clear: () => void;
};

type Log<T> = { undo: T[]; redo: T[]; step?: string; at: number };

const HISTORY_LIMIT = 100;

/** Snapshots of an editor's state to step back and forward through; a drag or a run of typing is one step. */
export const useHistory = <T>(limit = HISTORY_LIMIT): History<T> => {
  const log = useRef<Log<T>>({ undo: [], redo: [], at: 0 });
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });
  const sync = useCallback(() => {
    const { undo, redo } = log.current;
    setDepth((depth) =>
      depth.undo === undo.length && depth.redo === redo.length ? depth : { undo: undo.length, redo: redo.length },
    );
  }, []);

  const record = useCallback(
    (snapshot: T, step?: HistoryStep) => {
      const current = log.current;
      const now = Date.now();
      const joins =
        step !== undefined &&
        current.step === step.key &&
        (step.within === undefined || now - current.at < step.within);
      if (!joins) {
        current.undo = [...current.undo, snapshot].slice(-limit);
      }
      current.redo = [];
      current.step = step?.key;
      current.at = now;
      sync();
    },
    [limit, sync],
  );

  const restore = useCallback(
    (from: 'undo' | 'redo', state: T): T | undefined => {
      const current = log.current;
      const snapshot = current[from].at(-1);
      if (snapshot === undefined) {
        return undefined;
      }
      const to = from === 'undo' ? 'redo' : 'undo';
      current[from] = current[from].slice(0, -1);
      current[to] = [...current[to], state];
      current.step = undefined;
      sync();
      return snapshot;
    },
    [sync],
  );
  const undo = useCallback((state: T) => restore('undo', state), [restore]);
  const redo = useCallback((state: T) => restore('redo', state), [restore]);

  const clear = useCallback(() => {
    log.current = { undo: [], redo: [], at: 0 };
    sync();
  }, [sync]);

  const [canUndo, canRedo] = [depth.undo > 0, depth.redo > 0];
  return useMemo(
    () => ({ canUndo, canRedo, record, undo, redo, clear }),
    [canUndo, canRedo, record, undo, redo, clear],
  );
};
