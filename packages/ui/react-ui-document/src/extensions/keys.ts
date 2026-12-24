//
// Copyright 2026 DXOS.org
//

import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

/**
 * Handles unmodified presses of the given keys ahead of the editor's key bindings. A binding cancels the browser's
 * default even when it declines; this cancels it only when `run` returns true, so a declined Tab still moves focus.
 */
export const keyHandler = (
  keys: readonly string[],
  run: (key: string, editor: Wordgard) => boolean,
): GardState.Extension =>
  GardState.prec.highest(
    Wordgard.domEventHandler(
      'keydown',
      (event, editor) =>
        keys.includes(event.key) &&
        !event.isComposing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        run(event.key, editor),
    ),
  );
