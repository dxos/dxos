//
// Copyright 2026 DXOS.org
//

import { type RefObject, useEffect } from 'react';

import { type DiffLineTarget, findDiffLine } from '@dxos/ui-editor';

/** Keeps a line of the diff rendered under `rootRef` in view for as long as `line` is set. */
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
    return () => observer.disconnect();
  }, [rootRef, diff, line]);
};
