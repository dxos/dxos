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

import { type Design, DESIGNS } from '#model';
import { translations } from '#translations';

import { seedClient, seedFlows } from '../../testing/seed.ts';
import { QaDashboard } from './Dashboard.tsx';

/** Goes from one dashboard to another as Composer does, which leaves the one before. */
const Navigable = ({ start = 'overview' }: { start?: Design }) => {
  const [design, setDesign] = useState<Design>(start);
  // What a reader chose is kept with the client, so each story has its own.
  const [client] = useState(() => makeMemoryClient(seedReports()));
  return (
    <div className='dx-fill flex flex-col'>
      <nav className='flex gap-2 p-2'>
        {DESIGNS.map((option) => (
          <button key={option} type='button' onClick={() => setDesign(option)}>{`Go to ${option}`}</button>
        ))}
      </nav>
      <div className='dx-grow flex'>
        <QaDashboard key={design} client={client} flows={seedFlows} design={design} onOpen={setDesign} />
      </div>
    </div>
  );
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

/** Newer runs of another branch, where everything fails, are not on the overview. */
export const OnlyMain: Story = {
  args: {
    design: 'overview',
    client: makeMemoryClient(
      seedReports().flatMap((report) => {
        const id = `${report.run.id}-feature`;
        const startedAt = new Date(Date.parse(report.run.startedAt) + 60_000).toISOString();
        return [
          report,
          {
            ...report,
            id,
            run: { ...report.run, id, startedAt },
            source: { ...report.source, branch: 'feature' },
            tests: report.tests.map((test) => ({ ...test, status: 'failed' as const })),
          },
        ];
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const latest = await within(canvasElement).findByTestId('qa.overview.latest');
    await expect(await within(latest).findByTestId('qa.overview.count.failed')).toHaveTextContent(/^Failed1$/);
  },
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

/** What is chosen on a page is still chosen after another one, and the selectors are the same on both. */
export const KeepsChoices: Story = {
  render: () => <Navigable start='tests' />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const goTo = (design: Design) => userEvent.click(canvas.getByRole('button', { name: `Go to ${design}` }));
    const troubled = () => canvas.findByRole('button', { name: 'Failing or flaky' });
    await userEvent.click(within(await canvas.findByRole('treegrid')).getByText('Projects with tasks'));
    await expect(await canvas.findByTestId('qa.detail.chart')).toBeInTheDocument();
    await userEvent.click(await troubled());

    await goTo('flows');
    await expect(await troubled()).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.queryByTestId('qa.detail.chart')).toBeNull();

    await goTo('tests');
    await expect(await troubled()).toHaveAttribute('aria-pressed', 'true');
    await expect(await canvas.findByTestId('qa.detail.chart')).toBeInTheDocument();
    // The selectors are saved in the browser, so another story would start with them.
    await userEvent.click(await troubled());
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
