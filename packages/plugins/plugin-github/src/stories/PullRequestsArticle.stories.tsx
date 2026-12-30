//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { Ref } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { type Space } from '@dxos/react-client/echo';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { PullRequest, Task } from '@dxos/types';

import { translations } from '#translations';

import { PullRequestsArticle } from '../containers/PullRequestsArticle/PullRequestsArticle.tsx';
import { APPROVAL_FIXTURES, FIXTURE_HEAD } from '../testing/index.ts';

const DAY = 24 * 60 * 60_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

/** What the poll stores of a pull request read with the space's connection. */
const read = (
  checks: PullRequest.CheckState | undefined,
  approval: keyof typeof APPROVAL_FIXTURES = 'none',
): Partial<Parameters<typeof PullRequest.make>[0]> => ({
  headSha: FIXTURE_HEAD,
  checks,
  reviews: APPROVAL_FIXTURES[approval],
});

const seed = (space: Pick<Space, 'db'>) => {
  const make = (props: Partial<Parameters<typeof PullRequest.make>[0]> & { number: number; title: string }) =>
    space.db.add(
      PullRequest.make({
        owner: 'dxos',
        repo: 'dxos',
        state: 'open',
        ...props,
        // One read reports both, so they agree on when GitHub last changed it.
        ...(props.reviews && props.updatedAt ? { reviews: { ...props.reviews, updatedAt: props.updatedAt } } : {}),
      }),
    );

  const failing = make({
    number: 13410,
    ...read('failure', 'approved'),
    title: 'echo: memoize the index rebuild across reconnects',
    author: 'wittjosiah',
    updatedAt: daysAgo(0.1),
  });
  make({
    number: 13402,
    ...read('success', 'approved'),
    title: 'plugin-github: pull request triage list',
    author: 'dmaretskyi',
    updatedAt: daysAgo(1),
  });
  make({
    number: 13398,
    ...read('pending', 'outdated'),
    title: 'react-ui-menu: generic sort and group menus',
    author: 'burdon',
    updatedAt: daysAgo(2),
  });
  make({
    number: 13377,
    ...read(undefined),
    title: 'docs: walkthrough fixtures',
    author: 'burdon',
    state: 'draft',
    updatedAt: daysAgo(6),
  });
  make({
    number: 13301,
    ...read('success', 'approved'),
    title: 'tasks: milestone grouping',
    author: 'richburdon',
    state: 'merged',
    updatedAt: daysAgo(9),
  });
  make({
    number: 13250,
    ...read(undefined),
    title: 'Revert flaky storybook watcher',
    author: 'wittjosiah',
    state: 'closed',
    updatedAt: daysAgo(20),
  });
  make({
    repo: 'edge',
    number: 412,
    ...read('success', 'changesRequested'),
    title: 'router: forward trace context to db-service',
    author: 'dmaretskyi',
    updatedAt: daysAgo(3),
  });

  space.db.add(Task.make({ title: 'Fix index rebuild', status: 'started', artifacts: [Ref.make(failing)] }));
};

const DefaultStory = ({ db }: Partial<Pick<Space, 'db'>>) => (
  <div className='dx-expand'>
    <PullRequestsArticle role='article' attendableId='story' db={db} />
  </div>
);

const meta = {
  title: 'plugins/plugin-github/stories/PullRequestsArticle',
  render: (_args, { loaded }) => <DefaultStory db={loaded.db} />,
  // Storybook awaits a loader before `play`, so no test's wait has to cover opening and filling the database.
  loaders: [
    async () => {
      const builder = await new EchoTestBuilder().open();
      const { db } = await builder.createDatabase({ types: [PullRequest.PullRequest, Task.Task] });
      seed({ db });
      await db.flush({ indexes: true });
      return { db };
    },
  ],
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      capabilities: [Capability.contribute(AppCapabilities.Translations, translations)],
      plugins: CorePlugins.make(),
    }),
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Ordered by relevance: the open pull request with failing CI (and a task tracking it) leads. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = await canvas.findAllByTestId('pull-requests.row', {}, { timeout: 10_000 });
    await expect(rows).toHaveLength(7);
    await waitFor(
      () => expect(within(rows[0]).getByTestId('pull-requests.row.checks').textContent).toContain('CI failing'),
      { timeout: 10_000 },
    );
    // Approved, and still first: failing checks are not hidden by it.
    await expect(within(rows[0]).getByTestId('pull-request.approval').dataset.approval).toBe('approved');
    await expect(
      canvas
        .getAllByTestId('pull-request.approval')
        .map((tag) => tag.dataset.approval)
        .sort(),
    ).toEqual(['approved', 'approved', 'approved', 'changes_requested', 'outdated', 'unreviewed', 'unreviewed']);
    await expect(within(rows[0]).getByTestId('pull-requests.row.tasks').textContent).toContain('Fix index rebuild');

    // Nothing answers the refresh in a story, and the button must come back from that.
    const refresh = canvas.getByTestId('pull-requests.refresh');
    await userEvent.click(refresh);
    await waitFor(() => expect(refresh).toBeEnabled());
    await expect(canvas.getAllByTestId('pull-requests.row')).toHaveLength(7);
  },
};
