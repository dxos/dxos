//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { DefaultStory, storyMeta } from './Interaction2DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/2d/Interaction2D',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * The board with only the tool bar: the pointer machine and keys `Editor2D` runs, with no editor round them.
 *
 * Test:
 * 1. Click selects a box, shift-click toggles, and a drag on empty canvas sweeps a marquee; Escape backs out.
 * 2. The Box tool draws a box where it is dragged out; the Link tool links two boxes.
 * 3. A drag pans with the Pan tool or with the command key held; the wheel zooms.
 */
export const Default: Story = {};
