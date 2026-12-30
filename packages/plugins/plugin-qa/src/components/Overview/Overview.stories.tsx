//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import { type Matrix, type TestResult, type TestStatus, testId } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';
import { Dnd } from '@dxos/react-ui-dnd';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type Selection, buildTree } from '#model';
import { translations } from '#translations';

import { seedClient, seedFlows } from '../../testing/seed.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { overviewLayout } from './layout.ts';
import { Overview, type OverviewProps } from './Overview.tsx';
import { triage } from './triage.ts';

type StoryArgs = { matrix: () => Matrix; selection?: Selection } & Pick<OverviewProps, 'current'>;

const DefaultStory = ({ matrix: read, selection: selected, current }: StoryArgs) => {
  const [matrix] = useState(read);
  const [selection, setSelection] = useState(selected);
  const [runId, setRunId] = useState<string>();
  const [layout, setLayout] = useState(overviewLayout);
  return (
    <Dnd.Root>
      <CommitsProvider client={seedClient} runs={matrix.runs}>
        <Overview
          matrix={matrix}
          flows={seedFlows}
          layout={layout}
          onLayoutChange={setLayout}
          runId={runId}
          onRunChange={setRunId}
          selection={selection}
          onSelectionChange={setSelection}
          onOpen={() => {}}
          current={current}
        />
      </CommitsProvider>
    </Dnd.Root>
  );
};

const readSeed = () => Effect.runSync(seedClient.getMatrix({}));

/** The seeded runs without the tests that need attention. */
const readHealthy = () => {
  const reports = seedReports();
  const all = Effect.runSync(makeMemoryClient(reports).getMatrix({}));
  const troubled = new Set(
    Object.values(triage(buildTree(all), all.metrics)).flatMap((lines) => lines.map(({ testId }) => testId)),
  );
  const calm = reports.map((report) => ({
    ...report,
    tests: report.tests.filter((test) => !troubled.has(testId(test))),
  }));
  return Effect.runSync(makeMemoryClient(calm).getMatrix({}));
};

const suite = (name: string, kind: TestResult['kind'], counts: Partial<Record<TestStatus, number>>): TestResult[] =>
  (['failed', 'skipped', 'passed'] as const)
    .flatMap((status) => Array.from({ length: counts[status] ?? 0 }, () => status))
    .map((status, index) => ({
      path: [`@dxos/${name}`, `test ${index}`],
      kind,
      status,
      durationMs: 1_000,
      score: status === 'failed' ? 0 : 1,
      metrics: {},
    }));

/** Runs of different suites in turn, as CI makes them, on a branch with a long name. */
const MIXED = [
  suite('composer-e2e', 'e2e', { skipped: 280, passed: 149 }),
  suite('echo', 'unit', { passed: 2_000 }),
  suite('composer-e2e', 'e2e', { failed: 8, skipped: 102, passed: 319 }),
];

const MIXED_FIRST = MIXED.slice(1);

const makeMixed = (runs: readonly TestResult[][]) => {
  const reports = seedReports().filter(({ shard }) => shard === 'tests');
  const mixed = runs.map((tests, index) => {
    const report = reports[reports.length - runs.length + index];
    return { ...report, tests, source: { ...report.source, branch: 'worktree-a-branch-with-a-rather-long-name' } };
  });
  return Effect.runSync(makeMemoryClient(mixed).getMatrix({}));
};

const meta = {
  title: 'plugins/plugin-qa/components/Overview',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations },
  args: { matrix: readSeed, current: { counts: Effect.runSync(seedClient.getCurrentCounts({})) } },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Every test by its last result; the demo recorded after the last nightly is not one. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const latest = await canvas.findByTestId('qa.overview.latest');
    await expect(within(latest).getByTestId('qa.overview.count.failed')).toHaveTextContent('1');
    await expect(canvas.queryByText('Work through a test plan')).toBeNull();
  },
};

/** The service is older than the dashboard, or did not answer: the other tiles still work. */
export const WithoutCounts: Story = {
  args: { current: { problem: 'The QA service is at another version.' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('qa.overview.current.problem')).toHaveTextContent('another version');
    await expect(canvas.getByTestId('qa.overview.packages')).toHaveTextContent('echo-client');
  },
};

/** As many tests as the repository has. */
export const ManyTests: Story = {
  args: {
    current: {
      counts: {
        counts: { failed: 9, flaky: 0, passed: 27_907, skipped: 609 },
        newestAt: '2026-12-23T17:00:00.000Z',
        days: 7,
        readAt: '2026-12-24T02:00:00.000Z',
        truncated: false,
      },
    },
  },
};

/** The test that failed for five runs, seen in the run it broke in. */
export const Selected: Story = {
  args: {
    selection: {
      testId: testId({ path: ['@dxos/echo-client', 'Replication', 'resumes from a stored cursor'] }),
      runId: String(20380000000 + 9 * 7919),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to all tests' }));
    await expect(await canvas.findByText('All tests')).toBeInTheDocument();
  },
};

/** Nothing needs anyone, and each tile says so. */
export const AllHealthy: Story = { args: { matrix: readHealthy } };

export const MixedRuns: Story = { args: { matrix: () => makeMixed(MIXED) } };

/** The first run of a suite, after a run of another: there is nothing to compare it with. */
export const NothingToCompare: Story = { args: { matrix: () => makeMixed(MIXED_FIRST) } };
