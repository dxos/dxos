//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { type SizedGrid, evenGridTracks } from '../../grid/index.ts';
import { GridView } from './index.ts';

/** A page of three columns and two rows, with a gutter between the first column and the others. */
const PAGE: SizedGrid = {
  width: 640,
  height: 360,
  cols: [{ unit: 'fr', value: 1 }, { unit: 'px', value: 16 }, ...evenGridTracks(2)],
  rows: evenGridTracks(2),
  cells: [
    { id: 'a1', name: 'Side', col: 0, row: 0, colSpan: 1, rowSpan: 2 },
    { id: 'c1', name: 'Top', col: 2, row: 0, colSpan: 2, rowSpan: 1 },
    { id: 'c2', name: 'Left', col: 2, row: 1, colSpan: 1, rowSpan: 1 },
    { id: 'd2', name: 'Right', col: 3, row: 1, colSpan: 1, rowSpan: 1 },
  ],
};

type StoryProps = {
  /** Draws the grid's lines over what it holds. */
  lines: boolean;
  /** How far the grid is scaled, as a slide is scaled to a thumbnail. */
  scale: number;
};

/**
 * A grid drawn at its own size and scaled, under `GridView.Debug`.
 *
 * Test:
 * 1. With `lines` off, only the cells are drawn.
 * 2. With `lines` on, a line is drawn at each edge of every track, the gutter's two edges included.
 * 3. Change `scale`: the lines stay one pixel of the screen thick.
 */
const DefaultStory = ({ lines, scale }: StoryProps) => (
  <GridView.Debug lines={lines}>
    <div style={{ width: PAGE.width * scale, height: PAGE.height * scale }}>
      <div className='origin-top-left' style={{ width: PAGE.width, transform: `scale(${scale})` }}>
        <GridView.Root grid={PAGE} data-testid='grid-view.story'>
          {PAGE.cells.map((cell) => (
            <GridView.Cell key={cell.id} placement={cell} classNames='p-2 bg-group-surface'>
              {cell.name}
            </GridView.Cell>
          ))}
        </GridView.Root>
      </div>
    </div>
  </GridView.Debug>
);

const meta = {
  title: 'ui/react-ui-grid-layout/GridView',
  render: DefaultStory,
  decorators: [withLayout({ classNames: 'p-4' }), withTheme()],
  args: { lines: true, scale: 1 },
  argTypes: {
    lines: { control: 'boolean' },
    scale: { control: { type: 'range', min: 0.1, max: 1, step: 0.1 } },
  },
} satisfies Meta<StoryProps>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const lines = (canvasElement: HTMLElement, axis: 'cols' | 'rows') => [
  ...canvasElement.querySelectorAll<HTMLElement>(`[data-testid="grid-view.lines"] [data-axis="${axis}"]`),
];

/** No line is drawn until asked for. */
export const PlainTest: Story = {
  args: { lines: false },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId('grid-view.story');
    await expect(canvasElement.querySelector('[data-testid="grid-view.lines"]')).toBeNull();
  },
};

/** A line at each edge of every track, at the track's place, one pixel of the screen thick at any scale. */
export const LinesTest: Story = {
  args: { lines: true, scale: 0.25 },
  play: async ({ canvasElement }) => {
    const grid = (await within(canvasElement).findByTestId('grid-view.story')).getBoundingClientRect();
    // 1. Four columns and two rows have five and three lines.
    const [cols, rows] = [lines(canvasElement, 'cols'), lines(canvasElement, 'rows')];
    await expect(cols).toHaveLength(5);
    await expect(rows).toHaveLength(3);
    // 2. The lines stand where the tracks do: the gutter is 16 of the page's 640 pixels wide.
    const middle = (line: HTMLElement) => {
      const { left, width } = line.getBoundingClientRect();
      return left + width / 2 - grid.left;
    };
    await expect(middle(cols[0])).toBeCloseTo(0, 0);
    await expect(middle(cols[4])).toBeCloseTo(grid.width, 0);
    await expect(middle(cols[2]) - middle(cols[1])).toBeCloseTo((16 / 640) * grid.width, 0);
    // 3. Scaled to a quarter, a line is still one pixel thick.
    await expect(cols[1].getBoundingClientRect().width).toBeCloseTo(1, 1);
    await expect(rows[1].getBoundingClientRect().height).toBeCloseTo(1, 1);
    // 4. The lines take no press from what the grid holds.
    const cell = canvasElement.ownerDocument.elementFromPoint(grid.left + 8, grid.top + 8);
    await expect(cell?.closest('[data-testid="grid-view.lines"]')).toBeNull();
  },
};
