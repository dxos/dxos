//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useObject } from '@dxos/echo-react';
import { pullRequestStateIcon } from '@dxos/react-ui-task';
import * as Icon from '@dxos/react-ui/Icon';
import { type PullRequest } from '@dxos/types';

import { useSyncPullRequest } from '../hooks/index.ts';
import { GitHubCard } from './GitHubCard.tsx';

/**
 * Header icon for a pull request card: reflects `open`, `draft`, `merged`, or `closed` instead of the
 * type's static open-green default, so the header never disagrees with the state badge below it.
 */
export const PullRequestCardIcon = ({ subject }: AppSurface.CardProps<PullRequest.PullRequest>) => {
  const [pullRequest] = useObject(subject);
  const { icon, classNames } = pullRequestStateIcon(pullRequest?.state);
  return <Icon.Icon icon={icon} classNames={classNames} />;
};

PullRequestCardIcon.displayName = 'PullRequestCardIcon';

/**
 * A pull request's card, re-synced from GitHub whenever it is shown: the card is often where a stale
 * pull request is first read, e.g. in a task list's popover.
 */
export const PullRequestCard = ({ role, subject }: AppSurface.ObjectCardProps<PullRequest.PullRequest>) => {
  // Subscribed so the fields the sync writes back re-render the card.
  useObject(subject);
  useSyncPullRequest(subject);
  return <GitHubCard role={role} subject={subject} />;
};
