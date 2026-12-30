//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { type PullRequest } from '@dxos/types';

import { translations } from '#translations';

import { PullRequestApproval } from './PullRequestApproval.tsx';

const APPROVALS: PullRequest.Approval['state'][] = ['approved', 'outdated', 'changes_requested'];

/** Pull requests nobody answered: an open one waits for a review, a merged one does not, and unread ones say so. */
const UNANSWERED: { state: PullRequest.State; reviewed: boolean }[] = [
  { state: 'open', reviewed: true },
  { state: 'merged', reviewed: true },
  { state: 'open', reviewed: false },
];

const make = (state: PullRequest.Approval['state']): PullRequest.Approval => ({
  state,
  verdicts: [
    {
      login: 'dmaretskyi',
      state: state === 'changes_requested' ? 'changes_requested' : 'approved',
      at: '2026-12-27T20:03:35Z',
    },
  ],
});

/** Every state in every size: the tag, the tag among inline ones, and the glyph alone. */
const DefaultStory = () => (
  <Layout.Flex column gap='md' align='start'>
    {APPROVALS.map(make).map((approval) => (
      <Layout.Flex key={approval.state} gap='md' align='center'>
        <PullRequestApproval state='open' reviewed approval={approval} />
        <PullRequestApproval state='open' reviewed approval={approval} inline />
        <PullRequestApproval state='open' reviewed approval={approval} iconOnly />
      </Layout.Flex>
    ))}
    {UNANSWERED.map((props, index) => (
      <Layout.Flex key={index} gap='md' align='center'>
        <PullRequestApproval {...props} />
        <PullRequestApproval {...props} inline />
        <PullRequestApproval {...props} iconOnly />
      </Layout.Flex>
    ))}
  </Layout.Flex>
);

const meta: Meta<typeof DefaultStory> = {
  title: 'ui/react-ui-task/PullRequestApproval',
  component: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const marks = await within(canvasElement).findAllByRole('img');
    await expect(marks.map((mark) => mark.dataset.approval)).toEqual(
      [...APPROVALS, 'pending', 'unreviewed', 'unknown'].flatMap((state) => [state, state, state]),
    );
    // The glyph alone still says who and when.
    await expect(marks[2].getAttribute('aria-label')).toMatch(/^Approved: dmaretskyi, /);
  },
};
