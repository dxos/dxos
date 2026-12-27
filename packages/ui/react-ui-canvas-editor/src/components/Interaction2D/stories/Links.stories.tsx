//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Interaction2DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D/Links',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Linking with the Link tool, the 2D counterpart of 3D's `Lines`.
 *
 * Test:
 * 1. A drag from A's body to C's body links them: one link more, no node more, and the new link is the selection.
 * 2. A press on a box that never moves draws nothing.
 */
export const LinkTest: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, centre, drag, click, selection, nodes, links } = await harness(canvasElement);

    // 1.
    await userEvent.click(canvas.getByTestId('tool-link'));
    await drag(centre('a'), centre('c'));
    await waitFor(() => expect(links()).toHaveLength(3));
    await expect(nodes()).toHaveLength(4);
    const drawn = links().find((id) => !['ab', 'bc'].includes(id ?? '')) ?? '';
    await waitFor(() => expect(selection()).toBe(drawn));

    // 2.
    await userEvent.click(canvas.getByTestId('tool-link'));
    await click(centre('b'));
    await expect(links()).toHaveLength(3);
    await expect(nodes()).toHaveLength(4);
  },
};
