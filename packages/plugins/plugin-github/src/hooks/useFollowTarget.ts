//
// Copyright 2026 DXOS.org
//

import { useEffect, useRef, useState } from 'react';

import { findPathByHash } from '../pull-request-link.ts';
import type * as PullRequestTarget from '../types/PullRequestTarget.ts';
import { type PatchFile } from '../walkthrough/patch.ts';

/** How long a linked line is kept in view, in milliseconds; past it, the reader's scroll wins. */
const REVEAL_PERIOD = 1_000;

/**
 * Selects the file a link points at once the diff has loaded, and returns the line to keep in view: only for a
 * moment, and only while `current`, the path on screen, is that file, so coming back to it opens it at its top.
 */
export const useFollowTarget = (
  target: PullRequestTarget.PullRequestTarget | undefined,
  files: readonly PatchFile[],
  current: string | undefined,
  select: (path: string) => void,
): PullRequestTarget.Line | undefined => {
  const [targetLine, setTargetLine] = useState<{ path: string; line: PullRequestTarget.Line }>();
  // Each link is followed once: a push changes the diff, and must not take the reader back to the linked file.
  const followed = useRef<PullRequestTarget.PullRequestTarget>(undefined);
  useEffect(() => {
    if (!target?.fileHash || target === followed.current || files.length === 0) {
      return;
    }
    let cancelled = false;
    void findPathByHash(
      files.map(({ path }) => path),
      target.fileHash,
    ).then((path) => {
      if (!cancelled && path) {
        followed.current = target;
        select(path);
        setTargetLine(target.line && { path, line: target.line });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [target, files, select]);

  useEffect(() => {
    if (!targetLine) {
      return;
    }
    if (targetLine.path !== current) {
      setTargetLine(undefined);
      return;
    }
    const timeout = setTimeout(() => setTargetLine(undefined), REVEAL_PERIOD);
    return () => clearTimeout(timeout);
  }, [targetLine, current]);

  return targetLine?.path === current ? targetLine?.line : undefined;
};
