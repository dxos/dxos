//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { type Decorator, type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import * as PreviewCapabilities from '@dxos/plugin-preview/PreviewCapabilities';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { PullRequestOverview, type PullRequestOverviewProps } from '../components/PullRequestOverview/index.ts';
import { githubLinkIcon, parseGitHubLink } from '../extensions/index.ts';
import { PULL_REQUEST_13348_BODY, PULL_REQUEST_13348_RUNS } from '../testing/index.ts';

/** Gives the overview the one capability it reads, as an app's start would delay the first render by an unbounded time. */
const withLinkResolver: Decorator = (Story) => {
  const manager = useMemo(
    () =>
      setupPluginManager({
        capabilities: [
          Capability.contribute(PreviewCapabilities.LinkResolver, [
            {
              match: (url) => parseGitHubLink(url) !== undefined,
              label: (url) => {
                const link = parseGitHubLink(url);
                return link?.number !== undefined ? `#${link.number}` : undefined;
              },
              icon: githubLinkIcon,
              resolve: () => Effect.succeed(undefined),
            },
          ]),
        ],
      }),
    [],
  );
  return (
    <PluginManagerProvider.Root value={manager}>
      <RegistryContext.Provider value={manager.registry}>
        <Story />
      </RegistryContext.Provider>
    </PluginManagerProvider.Root>
  );
};

const meta = {
  title: 'plugins/plugin-github/stories/PullRequestOverview',
  component: PullRequestOverview,
  decorators: [
    (Story) => (
      <Panel.Root>
        <Panel.Body>
          <Story />
        </Panel.Body>
      </Panel.Root>
    ),
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withLinkResolver,
  ],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof PullRequestOverview>;

export default meta;

type Story = StoryObj<typeof meta>;

const REAL_PULL_REQUEST: PullRequestOverviewProps = {
  body: PULL_REQUEST_13348_BODY,
  details: {
    reference: 'dxos/dxos#13348',
    state: 'open',
    checks: 'CI passing 22/22',
    branches: 'dm/wonderful-thompson-njcels → main',
  },
  runs: PULL_REQUEST_13348_RUNS,
};

/** dxos/dxos#13348 as GitHub returned it: R2 demo media as pills, footers as cards, every check. */
export const Default: Story = {
  args: { ...REAL_PULL_REQUEST },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = await canvas.findByTestId('pull-request.body');
    await expect(body).not.toHaveTextContent('Generated with');
    await expect(body).not.toHaveTextContent('Composer preview');
    await expect(canvas.getAllByTestId('pull-request.artifact.pill')).toHaveLength(3);
    // The masonry reveals its tiles only once measured.
    await expect(await canvas.findByTestId('pull-request.related.preview', {}, { timeout: 10_000 })).toHaveTextContent(
      'pr-13348-composer-dev',
    );
    await expect(await canvas.findByTestId('pull-request.related.claude')).toHaveTextContent(
      'session_016GM9fXXzbrr6JGNeeQBCmj',
    );
    await expect(canvas.getAllByTestId('pull-request.check')).toHaveLength(PULL_REQUEST_13348_RUNS.length);
    await expect(canvas.getByTestId('pull-request.checks.summary')).toHaveTextContent(/\d+ passed/);
  },
};

/** A failing, a running and a timed-out check sort above the passing ones. */
export const FailingChecks: Story = {
  args: {
    ...REAL_PULL_REQUEST,
    runs: [
      ...PULL_REQUEST_13348_RUNS.slice(2),
      { ...PULL_REQUEST_13348_RUNS[0], name: 'Check / test (shard=6)', outcome: 'failure', conclusion: 'failure' },
      { ...PULL_REQUEST_13348_RUNS[1], name: 'Check / e2e (shard=7)', outcome: 'failure', conclusion: 'timed_out' },
      { name: 'Check / storybook', outcome: 'pending', startedAt: new Date(Date.now() - 252_000).toISOString() },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second, third] = await canvas.findAllByTestId('pull-request.check');
    await expect(first).toHaveAttribute('data-outcome', 'failure');
    await expect(second).toHaveAttribute('data-outcome', 'failure');
    await expect(third).toHaveAttribute('data-outcome', 'pending');
    await expect(third).toHaveTextContent(/Running · \d+m \d+s/);
  },
};

/** Rows are navigated, not followed: a click or an arrow key moves the current row; the trailing button opens the logs. */
export const CheckNavigation: Story = {
  args: { ...REAL_PULL_REQUEST },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByTestId('pull-request.checks');
    // The tab's viewport scrolls, so the list must not trap wheel gestures in a scroller of its own.
    await expect(list.querySelector('.dx-scroll-viewport')).toBeNull();
    const [first, second] = canvas.getAllByTestId('pull-request.check');
    await expect(first).toHaveClass('dx-hover');
    await userEvent.click(first);
    await expect(first).toHaveAttribute('aria-current', 'true');
    await userEvent.keyboard('{ArrowDown}');
    await expect(second).toHaveAttribute('aria-current', 'true');
    await expect(first).not.toHaveAttribute('aria-current');
    await expect(within(first).getByTestId('pull-request.check.open')).toBeInTheDocument();
  },
};

/** A pill opens its demo video in place. */
export const ArtifactPreview: Story = {
  args: { ...REAL_PULL_REQUEST },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [videoPill] = await canvas.findAllByTestId('pull-request.artifact.pill');
    await userEvent.click(videoPill);
    const popover = within(canvasElement.ownerDocument.body);
    await expect(await popover.findAllByTestId('pull-request.artifact.video')).not.toHaveLength(0);
  },
};

/** No description, no footers, checks still loading. */
export const Empty: Story = {
  args: { details: { reference: 'dxos/dxos#1' } },
};
