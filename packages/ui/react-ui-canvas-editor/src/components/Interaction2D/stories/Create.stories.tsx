//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { MAJOR_GRID } from '@dxos/scene';

import { DefaultStory, harness, storyMeta } from './Interaction2DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D/Create',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Drawing a box with the Box tool, as 3D's `DragToSize`.
 *
 * Test:
 * 1. A drag on empty canvas below the board draws a box the size the pointer swept, to within a grid cell, and the
 *    new box is the selection.
 * 2. A press that never moves creates nothing.
 */
export const DragToSizeTest: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, rect, drag, click, selection, nodes, node } = await harness(canvasElement);
    const zoom = rect('a').width / 128;
    const cell = MAJOR_GRID * zoom;
    const note = rect('note');
    const from = { x: note.left, y: note.bottom + 2 * cell };
    const sweep = { width: 240, height: 160 };

    // 1.
    await userEvent.click(canvas.getByTestId('tool-box'));
    await drag(from, { x: from.x + sweep.width, y: from.y + sweep.height });
    await waitFor(() => expect(nodes()).toHaveLength(5));
    const drawn = nodes().find((id) => !['a', 'b', 'c', 'note'].includes(id ?? '')) ?? '';
    const box = node(drawn)?.getBoundingClientRect();
    await expect(Math.abs((box?.width ?? 0) - sweep.width)).toBeLessThan(cell);
    await expect(Math.abs((box?.height ?? 0) - sweep.height)).toBeLessThan(cell);
    await waitFor(() => expect(selection()).toBe(drawn));

    // 2.
    await userEvent.click(canvas.getByTestId('tool-box'));
    await click({ x: from.x + sweep.width + 2 * cell, y: from.y });
    await expect(nodes()).toHaveLength(5);
  },
};
