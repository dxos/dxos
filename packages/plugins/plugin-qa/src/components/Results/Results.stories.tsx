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
import { Results } from './Results.tsx';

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

/** The seeded runs, four to a day as on a busy branch. */
const makeBusyMatrix = (): Matrix => ({
  ...seeded,
  runs: seeded.runs.map((summary, index) => ({
    ...summary,
    run: {
      ...summary.run,
      startedAt: new Date(2026, 11, 1 + Math.floor(index / 4), 8 + (index % 4) * 3).toISOString(),
    },
  })),
});

const testIdOf = (title: string): string => {
  const row = seeded.rows.find(({ path, stage }) => stage === undefined && path.at(-1) === title);
  if (!row) {
    throw new Error(`The seed has no test ${title}.`);
  }
  return row.testId;
};

type StoryArgs = {
  by?: 'package' | 'flow';
  matrix?: () => Matrix;
  view?: Partial<DashboardView>;
  /** The id of the node in focus. */
  chosenId?: string;
  selection?: Selection;
};

const DefaultStory = ({
  by = 'package',
  matrix: read = () => seeded,
  view: initial,
  chosenId,
  selection: selected,
}: StoryArgs) => {
  const [matrix] = useState(read);
  const [view, setView] = useState<DashboardView>({ ...DEFAULT_VIEW, ...initial });
  const [selection, setSelection] = useState(selected);
  const chosen = useMemo(() => Atom.make(chosenId).pipe(Atom.keepAlive), [chosenId]);
  const toggled = useMemo(() => Atom.make<ReadonlyMap<string, boolean>>(new Map()).pipe(Atom.keepAlive), []);
  return (
    <CommitsProvider client={seedClient} runs={matrix.runs}>
      <Results
        matrix={matrix}
        view={view}
        onViewChange={setView}
        flows={by === 'flow' ? seedFlows : undefined}
        chosen={chosen}
        toggled={toggled}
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

/** The last run of tests; a demo was uploaded after it. */
const NIGHTLY = seeded.runs.findLastIndex(({ run }) => run.name !== 'Demo');

const PROJECTS = testIdOf('Projects with tasks');

/** The button on a row shows only what is under it, and the pills lead back. */
export const Table: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = await canvas.findByRole('treegrid');
    const row = within(grid).getByText('echo-client').closest<HTMLElement>('[role=row]');
    if (!row) {
      throw new Error('The package has no row.');
    }
    await userEvent.hover(row);
    await userEvent.click(within(row).getByRole('button', { name: 'Show only echo-client' }));
    const trail = canvas.getByRole('navigation', { name: 'What is shown' });
    await waitFor(() => expect(trail).toHaveTextContent('echo-client'));
    await expect(within(grid).queryByText('sends a reply')).toBeNull();
    await userEvent.click(within(trail).getByRole('button', { name: 'All tests' }));
    await expect(await within(grid).findByText('sends a reply')).toBeInTheDocument();
    await expect(trail).not.toHaveTextContent('echo-client');
  },
};

/** One run says what the score is, and not where it is going. */
export const FirstRun: Story = {
  args: {
    matrix: () => ({
      ...seeded,
      runs: [seeded.runs[NIGHTLY]],
      rows: seeded.rows.map((row) => ({ ...row, cells: [row.cells[NIGHTLY]] })),
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect((await canvas.findAllByTestId('qa.grid.current')).length).toBeGreaterThan(0);
    await expect(canvas.queryByRole('img', { name: 'Steady' })).toBeNull();
  },
};

/** The regression and the improvement side by side, each against its own row. */
export const Duration: Story = { args: { view: { measure: 'durationMs' } } };

/** One column per metric, each row with the latest run that measured it. */
export const Metrics: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('radio', { name: 'Metrics' }));
    await expect(await canvas.findByRole('columnheader', { name: 'heapBytes' })).toBeInTheDocument();
  },
};

/** The timeline's menu: the runs of a day share a column until the reader asks for each. */
export const Timeline: Story = {
  args: { matrix: makeBusyMatrix },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const grid = await canvas.findByRole('treegrid');
    // The menu's region bounds the table, which scrolls within it.
    await waitFor(() => expect(grid.scrollHeight).toBeGreaterThan(grid.clientHeight));
    const columns = () => within(grid).getAllByRole('columnheader').length;
    const byDay = columns();
    const choose = async (name: string) => {
      await userEvent.pointer({ keys: '[MouseRight]', target: grid });
      await userEvent.click(await page.findByRole('menuitemcheckbox', { name }));
    };
    await choose('Group runs per day');
    await waitFor(() => expect(columns()).toBeGreaterThan(byDay * 2));
    await expect(canvas.getByText(/only main/)).toBeInTheDocument();
    await choose('Show only main branch');
    await waitFor(() => expect(canvas.queryByText(/only main/)).toBeNull());
    await choose('Group runs per day');
    await waitFor(() => expect(columns()).toBe(byDay));
  },
};

/** A run in the middle of a day marks the day's column. */
export const SelectedInDay: Story = {
  args: {
    matrix: makeBusyMatrix,
    selection: { testId: PROJECTS, runId: seeded.runs[21].run.id },
  },
  play: async ({ canvasElement }) => {
    const headers = await within(canvasElement).findAllByRole('columnheader');
    const marked = headers.filter((header) => header.getAttribute('aria-current') === 'true');
    await expect(marked).toHaveLength(1);
    await expect(marked[0]).toHaveTextContent('6');
  },
};

/** The run of another branch, which has no column here, marks none. */
export const SelectedElsewhere: Story = {
  args: { matrix: makeBusyMatrix, selection: { testId: PROJECTS, runId: 'elsewhere' } },
  play: async ({ canvasElement }) => {
    const headers = await within(canvasElement).findAllByRole('columnheader');
    await expect(headers.filter((header) => header.getAttribute('aria-current') === 'true')).toHaveLength(0);
  },
};

/** The blank cell of a day without the test chooses that day, and not the day chosen before. */
export const BlankDay: Story = {
  args: {
    matrix: () => {
      const matrix = makeBusyMatrix();
      const lastDay = Math.floor((matrix.runs.length - 1) / 4) * 4;
      return {
        ...matrix,
        rows: matrix.rows.map((row) =>
          row.testId === PROJECTS
            ? { ...row, cells: row.cells.map((cell, index) => (index < lastDay ? cell : null)) }
            : row,
        ),
      };
    },
    selection: { testId: PROJECTS, runId: seeded.runs[21].run.id },
  },
  play: async ({ canvasElement }) => {
    const grid = await within(canvasElement).findByRole('treegrid');
    const row = within(grid).getByText('Projects with tasks').closest<HTMLElement>('[role=row]');
    const cell = row && within(row).getAllByRole('gridcell').at(-1);
    if (!cell) {
      throw new Error('The test has no cells.');
    }
    await userEvent.click(cell);
    await waitFor(() =>
      expect(within(grid).getAllByRole('columnheader').at(-1)).toHaveAttribute('aria-current', 'true'),
    );
  },
};

/** Only tests that failed or were flaky in a run shown. */
export const OnlyFailing: Story = { args: { view: { onlyTroubled: true } } };

/** A stage in an older run: the row, the run's column and the cell are marked. */
export const Selected: Story = {
  args: {
    view: { measure: 'durationMs' },
    selection: { testId: PROJECTS, stage: 'open project', runId: seeded.runs[24].run.id },
  },
};

/** The specs' flows, most of which no test automates. */
export const Flows: Story = { args: { by: 'flow' } };

/** A flow whose test fails. */
export const FlowWithTests: Story = {
  args: { by: 'flow', chosenId: 'org.dxos.plugin.inbox#QA-3' },
};

/** No test runs this flow, but someone recorded it. */
export const FlowWithDemo: Story = {
  args: { by: 'flow', chosenId: 'org.dxos.plugin.qa#QA-1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('No automated test covers this flow')).toBeInTheDocument();
    await expect(canvas.getByTestId('qa.flow.watch')).toBeInTheDocument();
  },
};

/** The tests named by the spec have never been pushed. */
export const FlowWithoutRuns: Story = {
  args: { by: 'flow', chosenId: 'org.dxos.app.composer#QA-1' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('The tests of this flow have no runs yet')).toBeInTheDocument();
  },
};

/** About a thousand rows over thirty runs. */
export const Stress: Story = { args: { matrix: () => makeLargeMatrix(22), view: { measure: 'durationMs' } } };
