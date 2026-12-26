//
// Copyright 2026 DXOS.org
//

import { useEffect, useRef, useState } from 'react';

import { findPathByHash } from '../pull-request-link.ts';
import type * as PullRequestTarget from '../types/PullRequestTarget.ts';
import { type PatchFile } from '../walkthrough/patch.ts';

/** Selects the file a link points at once the diff has loaded, and returns the line it names in that file. */
export const useFollowTarget = (
  target: PullRequestTarget.PullRequestTarget | undefined,
  files: readonly PatchFile[],
  select: (path: string) => void,
): { path: string; line: PullRequestTarget.Line } | undefined => {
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
  return targetLine;
};
