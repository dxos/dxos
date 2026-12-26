//
// Copyright 2026 DXOS.org
//

import { type RefObject, useEffect } from 'react';

import { type DiffLineTarget, findDiffLine } from '@dxos/ui-editor';

/** How long after a file opens its line is kept in view, in milliseconds; past it, the reader's scroll wins. */
const REVEAL_PERIOD = 1_000;

/** Brings a line of the diff rendered under `rootRef` into view whenever the diff or the line changes. */
export const useRevealLine = (
  rootRef: RefObject<HTMLElement | null>,
  diff: string | undefined,
  line: Pick<DiffLineTarget, 'side' | 'line'> | undefined,
): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !diff || !line) {
      return;
    }
    // The editor renders the diff after mount, and renders it again once it has measured its width.
    const reveal = () => findDiffLine(root, line)?.scrollIntoView({ block: 'center' });
    reveal();
    const observer = new MutationObserver(reveal);
    observer.observe(root, { childList: true, subtree: true });
    const timeout = setTimeout(() => observer.disconnect(), REVEAL_PERIOD);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [rootRef, diff, line]);
};
