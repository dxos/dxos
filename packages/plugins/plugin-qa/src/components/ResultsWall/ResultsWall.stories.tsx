//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useMemo, useState } from 'react';

import { type TestResult, type TestStatus, testId } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DashboardView, DEFAULT_VIEW, type Selection, viewTree } from '#model';
import { translations } from '#translations';

import { QaNamespace } from '../../namespace.ts';
import { DashboardStory, type DashboardStoryProps } from '../../testing/DashboardStory.tsx';
import { ResultsWall } from './ResultsWall.tsx';
import { resultsWallTranslations } from './translations.ts';
import { triage } from './triage.ts';

const DefaultStory = (props: Omit<DashboardStoryProps, 'dashboard'>) => (
  <DashboardStory dashboard={ResultsWall} {...props} />
);

/** The seeded runs without the tests that need attention. */
const HealthyStory = () => {
  const [view, setView] = useState<DashboardView>(DEFAULT_VIEW);
  const [selection, setSelection] = useState<Selection>();
  const matrix = useMemo(() => {
    const reports = seedReports();
    const all = Effect.runSync(makeMemoryClient(reports).getMatrix({}));
    const { healthy } = triage({ tree: viewTree(all, DEFAULT_VIEW), metrics: all.metrics, view: DEFAULT_VIEW });
    const ids = new Set(healthy.flatMap(({ lines }) => lines.map(({ testId }) => testId)));
    const calm = reports.map((report) => ({ ...report, tests: report.tests.filter((test) => ids.has(testId(test))) }));
    return Effect.runSync(makeMemoryClient(calm).getMatrix({}));
  }, []);
  return (
    <ResultsWall
      matrix={matrix}
      view={view}
      onViewChange={setView}
      selection={selection}
      onSelectionChange={setSelection}
    />
  );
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

const MixedStory = ({ runs }: { runs: readonly TestResult[][] }) => {
  const [view, setView] = useState<DashboardView>(DEFAULT_VIEW);
  const [selection, setSelection] = useState<Selection>();
  const matrix = useMemo(() => makeMixed(runs), [runs]);
  return (
    <ResultsWall
      matrix={matrix}
      view={view}
      onViewChange={setView}
      selection={selection}
      onSelectionChange={setSelection}
    />
  );
};

const meta = {
  title: 'plugins/plugin-qa/components/ResultsWall',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, { 'en-US': { [QaNamespace.key]: resultsWallTranslations } }],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Duration: Story = { args: { view: { measure: 'durationMs' } } };

export const Metrics: Story = { args: { view: { axis: 'metrics' } } };

export const Score: Story = { args: { view: { axis: 'score' } } };

export const OnlyFailing: Story = { args: { view: { onlyTroubled: true } } };

/** The test that failed for five runs, seen in the run it broke in. */
export const Selected: Story = {
  args: {
    selection: {
      testId: testId({ path: ['@dxos/echo-client', 'Replication', 'resumes from a stored cursor'] }),
      runId: String(20380000000 + 9 * 7919),
    },
  },
};

export const AllHealthy: Story = { render: HealthyStory };

export const MixedRuns: Story = { render: () => <MixedStory runs={MIXED} /> };

/** The first run of a suite, after a run of another: there is nothing to compare it with. */
export const NothingToCompare: Story = { render: () => <MixedStory runs={MIXED_FIRST} /> };
