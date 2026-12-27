//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

import { useViewState, useViewStateActions } from '@dxos/react-ui-attention';

import * as PullRequestTarget from '../types/PullRequestTarget.ts';

/**
 * The part of the pull request the last followed link points at. Taken out of the view state once read, so
 * reopening the pull request starts afresh and following the same link again takes the reader back.
 */
export const usePullRequestTarget = (pullRequestId: string): PullRequestTarget.PullRequestTarget | undefined => {
  const next = useViewState(PullRequestTarget.aspect, pullRequestId);
  const { clear } = useViewStateActions(PullRequestTarget.aspect, pullRequestId);
  const [target, setTarget] = useState<PullRequestTarget.PullRequestTarget>();
  useEffect(() => {
    if (next.files) {
      setTarget(next);
      clear();
    }
  }, [next, clear]);
  return target;
};
