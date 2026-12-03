//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useLayoutEffect, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { translations as menuTranslations } from '@dxos/react-ui-menu/translations';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type Grid, formatGridTracks, gridToHtml } from '../../grid/index.ts';
import { GridEditor } from './index.ts';

type StoryProps = {
  /** The grid the story starts from. */
  grid: Grid;
  /** How far apart the lines are that a dragged guide is put on, in `rem`. */
  unit?: number;
};

/** A grid of no stated size, which takes the space it is given, beside its tracks and its markup. */
const DefaultStory = ({ grid, unit }: StoryProps) => {
  const [value, setValue] = useState(grid);
  useLayoutEffect(() => setValue(grid), [grid]);
  const inner = value.cells.find((cell) => cell.grid)?.grid;

  return (
    <div className='grid grid-cols-[2fr_1fr] size-full'>
      <GridEditor.Root value={value} onChange={setValue} unit={unit}>
        <Panel.Root>
          <Panel.Header>
            <GridEditor.Toolbar />
          </Panel.Header>
          <Panel.Body>
            <GridEditor.Content />
          </Panel.Body>
        </Panel.Root>
      </GridEditor.Root>
      <dl className='overflow-auto p-4 font-mono text-xs'>
        <dt className='text-fg-subtle'>cols</dt>
        <dd data-testid='grid-editor.story.cols'>{formatGridTracks(value.cols)}</dd>
        <dt className='mt-2 text-fg-subtle'>rows</dt>
        <dd data-testid='grid-editor.story.rows'>{formatGridTracks(value.rows)}</dd>
        <dt className='mt-2 text-fg-subtle'>cols of the first grid in a cell</dt>
        <dd data-testid='grid-editor.story.inner'>{inner ? formatGridTracks(inner.cols) : 'none'}</dd>
        <dt className='mt-2 text-fg-subtle'>tailwind</dt>
        <dd>
          <pre data-testid='grid-editor.story.html' className='whitespace-pre-wrap'>
            {gridToHtml(value)}
          </pre>
        </dd>
      </dl>
    </div>
  );
};

const EVEN: Grid = {
  cols: [1, 2, 3].map(() => ({ unit: 'fr', value: 1 })),
  rows: [1, 2].map(() => ({ unit: 'fr', value: 1 })),
  cells: [],
};

/** A heading over three cells, the middle of which holds a grid of its own with two cells. */
const NESTED: Grid = {
  ...EVEN,
  cells: [
    { id: 'heading', col: 0, row: 0, colSpan: 3, rowSpan: 1 },
    { id: 'left', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
    {
      id: 'middle',
      col: 1,
      row: 1,
      colSpan: 1,
      rowSpan: 1,
      grid: {
        cols: [{ unit: 'fr', value: 1 }],
        rows: [
          { unit: 'fr', value: 1 },
          { unit: 'fr', value: 1 },
        ],
        cells: [
          { id: 'upper', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
          { id: 'lower', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
        ],
      },
    },
  ],
};

const meta = {
  title: 'ui/react-ui-grid-layout/GridEditor',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations: [...translations, ...menuTranslations],
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * A grid with no page: it takes the space the editor has, and one of its cells holds a grid of its own.
 *
 * Test:
 * 1. The grid fills the panel beside its rulers, whatever the panel's shape; resize the window and it follows.
 * 2. Drag a guide: it stops every rem, and the tracks on the right are named in rem.
 * 3. Drag across empty tracks to draw a cell; drag a cell to move it; double-click it to name it.
 * 4. The cell "middle" shows the grid it holds. Double-click it: the editor shows that grid alone, and the line
 *    under it reads "Grid / middle". Guides, tracks and cells are now those of that grid.
 * 5. Press Escape (twice if something is selected), or "Back to the grid around", to go back.
 * 6. Select a cell and press "Divide the cell with a grid" to give it one; "Remove the grid in the cell" takes it
 *    away with every cell in it.
 */
export const Default: Story = {
  args: { grid: NESTED },
};

/** Three even columns of two rows and no cells. */
export const Blank: Story = {
  args: { grid: EVEN },
};

/** Guides stop every two rem. */
export const CoarseUnit: Story = {
  args: { grid: EVEN, unit: 2 },
};

/** Guides stop every half rem. */
export const FineUnit: Story = {
  args: { grid: EVEN, unit: 0.5 },
};

const query = (canvasElement: HTMLElement, testId: string) => [
  ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
];

const text = (canvasElement: HTMLElement, testId: string) => query(canvasElement, testId)[0]?.textContent;

const cells = (canvasElement: HTMLElement) => query(canvasElement, 'grid-editor.cell');

const required = <T,>(value: T | undefined): T => {
  if (value === undefined) {
    throw new Error('Not found');
  }
  return value;
};

/** Drags the first column's guide `distance` screen pixels, and gives the size the first column is then stated at. */
const dragFirstGuide = async (canvasElement: HTMLElement, distance: number): Promise<number> => {
  await waitFor(() => expect(query(canvasElement, 'grid-editor.guide.cols')).toHaveLength(2));
  const [guide] = query(canvasElement, 'grid-editor.guide.cols');
  const box = guide.getBoundingClientRect();
  const from = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const pointer = { pointerId: 1, button: 0 };
  await fireEvent.pointerDown(guide, { ...pointer, ...from });
  await fireEvent.pointerMove(guide, { ...pointer, ...from, clientX: from.clientX + distance });
  await fireEvent.pointerUp(guide, { ...pointer, ...from, clientX: from.clientX + distance });
  await waitFor(() => expect(text(canvasElement, 'grid-editor.story.cols')).toMatch(/^[\d.]+rem /));
  return Number(/^([\d.]+)rem /.exec(text(canvasElement, 'grid-editor.story.cols') ?? '')?.[1]);
};

export const FillTest: Story = {
  args: Blank.args,
  play: async ({ canvasElement }) => {
    // The grid has no shape of its own: it is as wide and as tall as the space beside the rulers.
    await waitFor(() => expect(query(canvasElement, 'grid-editor.page')).toHaveLength(1));
    const content = query(canvasElement, 'grid-editor.content')[0];
    const spare = () => {
      const page = query(canvasElement, 'grid-editor.page')[0].getBoundingClientRect();
      const space = content.getBoundingClientRect();
      return Math.max((space.width - page.width) / 48, (space.height - page.height) / 72);
    };
    await waitFor(() => expect(spare()).toBeLessThan(1));
    // With no unit stated a guide stops every rem.
    await expect((await dragFirstGuide(canvasElement, 37)) % 1).toBe(0);
  },
};

export const CoarseUnitTest: Story = {
  args: CoarseUnit.args,
  play: async ({ canvasElement }) => {
    await expect((await dragFirstGuide(canvasElement, 37)) % 2).toBe(0);
  },
};

export const FineUnitTest: Story = {
  args: FineUnit.args,
  play: async ({ canvasElement }) => {
    const size = await dragFirstGuide(canvasElement, 37);
    await expect((size * 2) % 1).toBe(0);
  },
};

export const NestTest: Story = {
  args: Default.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const cell = (id: string) => cells(canvasElement).find((cell) => cell.dataset.cell === id);
    const depth = () => query(canvasElement, 'grid-editor.path')[0]?.dataset.depth;
    await waitFor(() => expect(cells(canvasElement)).toHaveLength(3));
    // 1. A cell that holds a grid shows it, and a double click edits that grid in place of naming the cell.
    await expect(cell('middle')?.dataset.nested).toBe('true');
    await expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr');
    await user.dblClick(required(cell('middle')));
    await waitFor(() => expect(depth()).toBe('1'));
    await expect(text(canvasElement, 'grid-editor.path')).toBe('Grid / middle');
    await waitFor(() => expect(cells(canvasElement).map((cell) => cell.dataset.cell)).toEqual(['upper', 'lower']));
    await expect(query(canvasElement, 'grid-editor.track.cols')).toHaveLength(1);
    // 2. An edit acts on that grid and leaves the one around it alone.
    await user.click(await canvas.findByTestId('grid-editor.columns'));
    await user.click(await body.findByTestId('grid-editor.columns.2'));
    await waitFor(() => expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr 1fr'));
    await expect(text(canvasElement, 'grid-editor.story.cols')).toBe('1fr 1fr 1fr');
    // 3. A cell of the inner grid is given a grid in turn, two deep.
    await user.click(required(cell('upper')));
    await waitFor(() => expect(cell('upper')?.getAttribute('aria-selected')).toBe('true'));
    await user.click(await canvas.findByTestId('grid-editor.nest'));
    await waitFor(() => expect(depth()).toBe('2'));
    await expect(text(canvasElement, 'grid-editor.path')).toBe('Grid / middle / upper');
    // 4. Escape goes back a grid at a time.
    const content = query(canvasElement, 'grid-editor.content')[0];
    await fireEvent.keyDown(content, { key: 'Escape' });
    await waitFor(() => expect(depth()).toBe('1'));
    await fireEvent.keyDown(content, { key: 'Escape' });
    await fireEvent.keyDown(content, { key: 'Escape' });
    await waitFor(() => expect(depth()).toBe('0'));
    await expect(cells(canvasElement)).toHaveLength(3);
    // 5. The markup holds each grid in the cell that has it.
    await expect(text(canvasElement, 'grid-editor.story.html')).toContain('data-cell="lower"');
    // 6. Undo goes back through the grids the edits were made in.
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await user.click(await canvas.findByTestId('grid-editor.undo'));
    await waitFor(() => expect(text(canvasElement, 'grid-editor.story.inner')).toBe('1fr'));
  },
};
