//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';

import { MAJOR_GRID } from '@dxos/scene';

import { DefaultStory, harness, storyMeta } from './Interaction2DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D/Move',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Moving with the Select tool, as 3D's `Move`.
 *
 * Test:
 * 1. A drag on B moves it by the distance dragged, snapped to the grid, and leaves it the selection.
 * 2. Escape part way through a drag puts B back and keeps it selected; the release then moves nothing.
 * 3. An arrow key nudges the selection to the right.
 */
export const MoveTest: Story = {
  play: async ({ canvasElement }) => {
    const { view, rect, centre, at, drag, press, selection } = await harness(canvasElement);
    const cell = MAJOR_GRID * (rect('a').width / 128);
    const start = rect('b');

    // 1.
    await drag(centre('b'), { x: centre('b').x, y: centre('b').y - 2 * cell });
    // Within half a cell, since the snap lands the box's corner on the grid the view draws, not on the pointer.
    await waitFor(() => expect(Math.abs(start.top - rect('b').top - 2 * cell)).toBeLessThan(cell / 2));
    await expect(rect('b').left).toBe(start.left);
    await expect(selection()).toBe('b');

    // 2.
    const moved = rect('b');
    const to = { x: centre('b').x + 2 * cell, y: centre('b').y };
    await press(centre('b'), to);
    await waitFor(() => expect(rect('b').left).not.toBe(moved.left));
    view.focus();
    await fireEvent.keyDown(view, { key: 'Escape' });
    await waitFor(() => expect(rect('b').left).toBe(moved.left));
    await fireEvent.pointerUp(view, at(to));
    await expect(rect('b').left).toBe(moved.left);
    await expect(selection()).toBe('b');

    // 3.
    await fireEvent.keyDown(view, { key: 'ArrowRight' });
    await waitFor(() => expect(rect('b').left).toBeGreaterThan(moved.left));
  },
};
