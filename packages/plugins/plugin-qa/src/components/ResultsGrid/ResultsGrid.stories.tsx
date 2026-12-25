//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useState } from 'react';

import { type Matrix, type MatrixRow } from '@dxos/qa';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DashboardView, DEFAULT_VIEW, type Selection } from '#model';
import { translations } from '#translations';

import { QaNamespace } from '../../namespace.ts';
import { DashboardStory, seedClient } from '../../testing/DashboardStory.tsx';
import { ResultsGrid } from './ResultsGrid.tsx';
import { resultsGridTranslations } from './translations.ts';

const seeded = Effect.runSync(seedClient.getMatrix({}));

/** The seeded rows repeated under numbered packages, so the grid is as long as a real nightly run. */
const makeLargeMatrix = (copies: number): Matrix => ({
  ...seeded,
  rows: Array.from({ length: copies }, (_, copy) => copy).flatMap((copy) =>
    seeded.rows.map((row, index): MatrixRow => ({
      ...row,
      testId: `${copy}:${row.testId}`,
      path: [`suite-${String(copy + 1).padStart(2, '0')}`, ...row.path],
      // Only some copies keep the failures, as most packages are green.
      cells:
        copy % 5 === 0
          ? row.cells
          : row.cells.map((cell) =>
              cell && cell.status !== 'skipped' && index % 7 !== copy % 7
                ? { ...cell, status: 'passed', score: cell.score === 0 ? 1 : cell.score }
                : cell,
            ),
    })),
  ),
});

const testIdOf = (title: string): string => {
  const row = seeded.rows.find(({ path, stage }) => stage === undefined && path.at(-1) === title);
  if (!row) {
    throw new Error(`The seed has no test ${title}.`);
  }
  return row.testId;
};

const StressStory = ({ copies }: { copies: number }) => {
  const [matrix] = useState(() => makeLargeMatrix(copies));
  const [view, setView] = useState<DashboardView>({ ...DEFAULT_VIEW, measure: 'durationMs' });
  const [selection, setSelection] = useState<Selection>();
  return (
    <ResultsGrid
      matrix={matrix}
      view={view}
      onViewChange={setView}
      selection={selection}
      onSelectionChange={setSelection}
    />
  );
};

const meta = {
  title: 'plugins/plugin-qa/components/ResultsGrid',
  component: DashboardStory,
  args: { dashboard: ResultsGrid },
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, { 'en-US': { [QaNamespace.key]: resultsGridTranslations } }],
  },
} satisfies Meta<typeof DashboardStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Marks only: what is failing now, what was fixed, what is flaky. */
export const Status: Story = {};

/** The slow regression in "open project" darkens run by run. */
export const Score: Story = { args: { view: { measure: 'score' } } };

/** The regression and the improvement side by side, each against its own row. */
export const Duration: Story = { args: { view: { measure: 'durationMs' } } };

/** One column per metric of the latest run. */
export const Metrics: Story = { args: { view: { axis: 'metrics' } } };

/** The score to scale, with a tick at the usual score, and the change. */
export const ScoreOnly: Story = { args: { view: { axis: 'score' } } };

/** Only tests that failed or were flaky in a run shown. */
export const OnlyFailing: Story = { args: { view: { onlyTroubled: true } } };

/** A stage in an older run: the row, the run's column and the cell are marked. */
export const Selected: Story = {
  args: {
    view: { measure: 'durationMs' },
    selection: { testId: testIdOf('Projects with tasks'), stage: 'open project', runId: seeded.runs[24].run.id },
  },
};

/** About a thousand rows over thirty runs. */
export const Stress: StoryObj<typeof StressStory> = {
  render: () => <StressStory copies={22} />,
};
