//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { type Matrix, type MatrixRow } from '@dxos/qa';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type DashboardView, DEFAULT_VIEW, type Selection } from '#model';
import { translations } from '#translations';

import { seedClient, seedFlows } from '../../testing/seed.ts';
import { CommitsProvider } from '../Commits/index.ts';
import { Results, type ResultsContent } from './Results.tsx';
import { type Structure } from './TestTree.tsx';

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

type StoryArgs = {
  structure?: Structure;
  matrix?: () => Matrix;
  content?: ResultsContent;
  view?: Partial<DashboardView>;
  /** The id of the node chosen in the tree. */
  chosenId?: string;
  selection?: Selection;
};

const DefaultStory = ({
  structure = 'code',
  matrix: read = () => seeded,
  content,
  view: initial,
  chosenId,
  selection: selected,
}: StoryArgs) => {
  const [matrix] = useState(read);
  const [view, setView] = useState<DashboardView>({ ...DEFAULT_VIEW, ...initial });
  const [selection, setSelection] = useState(selected);
  const chosen = useMemo(() => Atom.make(chosenId).pipe(Atom.keepAlive), [chosenId]);
  return (
    <CommitsProvider client={seedClient} runs={matrix.runs}>
      <Results
        matrix={matrix}
        view={view}
        onViewChange={setView}
        flows={structure === 'flows' ? seedFlows : undefined}
        chosen={chosen}
        content={content}
        selection={selection}
        onSelectionChange={setSelection}
      />
    </CommitsProvider>
  );
};

const meta = {
  title: 'plugins/plugin-qa/components/Results',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

const PROJECTS = testIdOf('Projects with tasks');

/** What is chosen in the tree stays chosen when the table gives way to charts, and back. */
export const Table: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tree = await canvas.findByRole('tree', { name: 'Tests by package' });
    await userEvent.click(await within(tree).findByText('echo-client'));
    const trail = canvas.getByRole('navigation', { name: 'What is shown' });
    await waitFor(() => expect(trail).toHaveTextContent('echo-client'));
    await expect(within(canvas.getByRole('treegrid')).queryByText('sends a reply')).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: 'Charts' }));
    await waitFor(() => expect(canvas.queryByRole('treegrid')).toBeNull());
    await expect(trail).toHaveTextContent('echo-client');
    await userEvent.click(canvas.getByRole('radio', { name: 'Table' }));
    await expect(await canvas.findByRole('treegrid')).toBeInTheDocument();
    await expect(trail).toHaveTextContent('echo-client');
  },
};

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
    selection: { testId: PROJECTS, stage: 'open project', runId: seeded.runs[24].run.id },
  },
};

/** A chart per package. */
export const Charts: Story = { args: { content: 'charts' } };

/** "open project" climbs out of its band; the other stages stay in theirs. */
export const ChartsOfStages: Story = {
  args: { content: 'charts', chosenId: PROJECTS, view: { measure: 'durationMs' } },
};

export const ChartsByMetric: Story = {
  args: { content: 'charts', chosenId: PROJECTS, view: { axis: 'metrics' } },
};

export const ChartOfScore: Story = {
  args: { content: 'charts', chosenId: PROJECTS, view: { axis: 'score' } },
};

export const ChartsOfSelectedRun: Story = {
  args: {
    content: 'charts',
    chosenId: PROJECTS,
    view: { measure: 'durationMs' },
    selection: { testId: PROJECTS, stage: 'open project', runId: seeded.runs[20].run.id },
  },
};

/** The specs' flows, most of which no test automates. */
export const Flows: Story = { args: { structure: 'flows' } };

/** A flow whose test fails. */
export const FlowWithTests: Story = {
  args: { structure: 'flows', chosenId: 'org.dxos.plugin.inbox#QA-3' },
};

/** No test runs this flow, but someone recorded it. */
export const FlowWithDemo: Story = {
  args: { structure: 'flows', chosenId: 'org.dxos.plugin.qa#QA-1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('No automated test covers this flow')).toBeInTheDocument();
    await expect(canvas.getByTestId('qa.flow.watch')).toBeInTheDocument();
  },
};

/** The tests named by the spec have never been pushed. */
export const FlowWithoutRuns: Story = {
  args: { structure: 'flows', chosenId: 'org.dxos.app.composer#QA-1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('The tests of this flow have no runs yet')).toBeInTheDocument();
  },
};

/** About a thousand rows over thirty runs. */
export const Stress: Story = { args: { matrix: () => makeLargeMatrix(22), view: { measure: 'durationMs' } } };
