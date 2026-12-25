//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import * as Service from '@dxos/compute/Service';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';
import { Dnd } from '@dxos/react-ui-dnd';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type Design } from '#model';
import { translations } from '#translations';

import { seedClient, seedFlows } from '../../testing/seed.ts';
import { QaDashboard } from './Dashboard.tsx';

/** Goes from one dashboard to another as Composer does. */
const Navigable = () => {
  const [design, setDesign] = useState<Design>('overview');
  return <QaDashboard key={design} client={seedClient} flows={seedFlows} design={design} onOpen={setDesign} />;
};

/** What Composer shows: a design with the selected test's detail beside it, over the seeded service. */
const meta: Meta<typeof QaDashboard> = {
  title: 'plugins/plugin-qa/components/Dashboard',
  component: QaDashboard,
  decorators: [
    // The deck provides it in Composer.
    (Story) => (
      <Dnd.Root>
        <Story />
      </Dnd.Root>
    ),
    withTheme(),
    withLayout({ layout: 'fullscreen', classNames: 'flex bg-base-surface' }),
  ],
  parameters: { layout: 'fullscreen', translations },
  args: { flows: seedFlows, client: seedClient },
};

export default meta;

type Story = StoryObj<typeof QaDashboard>;

export const Overview: Story = { args: { design: 'overview' } };

export const Tests: Story = { args: { design: 'tests' } };

export const Flows: Story = { args: { design: 'flows' } };

/** Read apart from the results, so it is there without them. */
export const Demos: Story = {
  args: { design: 'demos', client: { ...seedClient, getMatrix: () => Effect.never } },
};

/** A package chosen on the overview is what Tests opens at. */
export const OpenPackage: Story = {
  render: () => <Navigable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const packages = await canvas.findByTestId('qa.overview.packages');
    await userEvent.click(within(packages).getByText('echo-client'));
    const trail = await canvas.findByRole('navigation', { name: 'What is shown' });
    await expect(trail).toHaveTextContent('echo-client');
    await userEvent.click(within(trail).getByRole('button', { name: 'All tests' }));
    await expect(await within(canvas.getByRole('treegrid')).findByText('sends a reply')).toBeInTheDocument();
  },
};

/** Before the results are there. */
export const Loading: Story = {
  args: { design: 'overview', client: { ...seedClient, getMatrix: () => Effect.never } },
};

/** The results are there and the commits are not yet: their lines keep their room. */
export const LoadingCommits: Story = {
  args: { design: 'overview', client: { ...seedClient, listCommits: () => Effect.never } },
};

/** Every commit was tested, so what broke a test is one commit, named on its line. */
export const EveryCommitTested: Story = {
  args: {
    design: 'overview',
    client: makeMemoryClient(
      seedReports().map((report, _, reports) => {
        const tested = new Set(reports.map(({ source }) => source.commit));
        const line = (report.commits ?? []).filter(({ hash }) => tested.has(hash));
        return {
          ...report,
          commits: line.map(({ parent: _, ...commit }, index) => ({ ...commit, parent: line[index + 1]?.hash })),
        };
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const [broken] = await within(canvasElement).findAllByTestId('qa.suspects');
    await expect(broken).toHaveTextContent('react-ui: one focus ring for every list');
    await expect(broken).toHaveTextContent('Chen Wei');
  },
};

/** The service cannot give the commits: the dashboard shows hashes, and the detail says why. */
export const WithoutCommits: Story = {
  args: {
    design: 'overview',
    client: { ...seedClient, listCommits: () => Effect.fail(new Service.CallError()) },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('since 7b2b6c6')).toBeInTheDocument();
    await expect(canvas.queryByTestId('qa.suspects')).toBeNull();
    await userEvent.click(canvas.getByText('sends a reply'));
    await expect(await canvas.findByText(/The commits could not be read/)).toBeInTheDocument();
  },
};
