//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { PullRequestApproval } from '@dxos/react-ui-task';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import { type PullRequest } from '@dxos/types';

import { type GitHubOperation } from '#types';

import { GitHubNamespace } from '../../namespace.ts';

const stateHue: Record<PullRequest.State, string> = {
  open: 'green',
  closed: 'red',
  merged: 'purple',
  draft: 'neutral',
};

const ciHue: Record<GitHubOperation.CiState, string> = {
  success: 'green',
  failure: 'red',
  pending: 'amber',
  none: 'neutral',
};

export type PullRequestStatusProps = {
  /** `owner/repo`. */
  repository: string;
  number: number;
  /** The pull request's page, which its number links to. */
  url: string;
  title?: string;
  state?: PullRequest.State;
  approval?: PullRequest.Approval;
  /** Whether reviews and approval comments have been read; without that, no approval reads as unknown. */
  reviewed?: boolean;
  /** Absent until the live status has arrived; the CI tag reads as unknown until then. */
  ci?: { state: GitHubOperation.CiState; checks: GitHubOperation.CheckCounts };
};

/** One line answering where the pull request stands: open or merged, approved or not, CI green or red. */
export const PullRequestStatus = ({
  repository,
  number,
  url,
  title,
  state,
  approval,
  reviewed,
  ci,
}: PullRequestStatusProps) => {
  const { t } = Hooks.useTranslation(GitHubNamespace.key);
  return (
    <Layout.Flex
      align='center'
      gap='sm'
      role='status'
      classNames='px-3 py-1.5 border-b border-separator-subtle text-sm min-w-0'
      data-testid='pull-request.status'
    >
      <span className='dx-tag dx-tag-inline shrink-0' data-hue='neutral'>
        {repository}
      </span>
      <Layout.Flex align='baseline' gap='sm' grow classNames='min-w-0'>
        {title && <span className='truncate'>{title}</span>}
        <a
          className='dx-link-accent shrink-0'
          href={url}
          target='_blank'
          rel='noopener noreferrer'
          aria-label={t('open-number-on-github.label', { number })}
          data-testid='pull-request.status.number'
        >
          #{number}
        </a>
      </Layout.Flex>
      <Layout.Flex align='center' gap='sm' classNames='shrink-0 ml-auto'>
        {state && (
          <span className='dx-tag dx-tag-inline' data-hue={stateHue[state]} data-testid='pull-request.status.state'>
            {t(`pull-request-state.${state}.label`)}
          </span>
        )}
        {state && (approval || reviewed) ? (
          <PullRequestApproval state={state} reviewed={reviewed ?? false} approval={approval} inline />
        ) : (
          <span className='dx-tag dx-tag-inline' data-hue='neutral' data-testid='pull-request.status.review'>
            {t('review-status.unknown.label')}
          </span>
        )}
        <span
          className='dx-tag dx-tag-inline'
          data-hue={ci ? ciHue[ci.state] : 'neutral'}
          data-testid='pull-request.status.ci'
        >
          {ci ? t(`ci-status.${ci.state}.label`) : t('ci-status.unknown.label')}
          {ci && ci.checks.total > 0 && ` ${ci.checks.passed}/${ci.checks.total}`}
        </span>
      </Layout.Flex>
    </Layout.Flex>
  );
};
