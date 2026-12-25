//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import { expect, userEvent, within } from 'storybook/test';

import * as Service from '@dxos/compute/Service';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { seedClient } from '../../testing/DashboardStory.tsx';
import { QaDashboard } from './Dashboard.tsx';

/** What Composer shows: a design with the selected test's detail beside it, over the seeded service. */
const meta: Meta<typeof QaDashboard> = {
  title: 'plugins/plugin-qa/components/Dashboard',
  component: QaDashboard,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', classNames: 'flex bg-base-surface' })],
  parameters: { layout: 'fullscreen', translations },
  args: { client: seedClient },
};

export default meta;

type Story = StoryObj<typeof QaDashboard>;

export const Triage: Story = { args: { design: 'triage' } };

export const Grid: Story = { args: { design: 'grid' } };

export const Trends: Story = { args: { design: 'trends' } };

/** Before the results are there. */
export const Loading: Story = {
  args: { design: 'triage', client: { ...seedClient, getMatrix: () => Effect.never } },
};

/** The results are there and the commits are not yet: their lines keep their room. */
export const LoadingCommits: Story = {
  args: { design: 'triage', client: { ...seedClient, listCommits: () => Effect.never } },
};

/** Every commit was tested, so what broke a test is one commit, named on its line. */
export const EveryCommitTested: Story = {
  args: {
    design: 'triage',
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
    design: 'triage',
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
