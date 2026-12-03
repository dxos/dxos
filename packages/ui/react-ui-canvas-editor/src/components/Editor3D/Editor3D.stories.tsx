//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { type StoryArgs, storyMeta } from './Editor3DStory.tsx';

/**
 * Test:
 * 1. Drag orbits the camera, a right or middle drag pans and the wheel zooms; the camera bar fits and resets the view.
 * 2. Click selects a solid, shift-click toggles; the docked inspector shows the selection's properties.
 * 3. The tool rail picks a tool: a box or a cylinder drawn on the ground, a push/pull on a face, a move with the gizmo.
 * 4. Undo is the host's, and this story gives none, so the actions bar's undo stays off.
 */
const meta: Meta<StoryArgs> = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Editor3D',
  argTypes: {
    readonly: { control: 'boolean', description: 'The scene locked, so only select and orbit work' },
    docked: { control: 'boolean', description: 'The inspector docked beside the viewport, or floating over it' },
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** A cluster of solids under the CAD theme, with every part of the 3D editor around it. */
export const Default: Story = {};

/** The same scene to look at: select and orbit, but no tool or key changes it. */
export const Readonly: Story = {
  args: { readonly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 1. Read-only, the palette's lock is pressed and the bottom bar has no actions.
    const toggle = await canvas.findByTestId('palette-readonly');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.queryByTestId('scene-action-undo')).toBeNull();

    // 2. The toggle turns editing on: the actions appear.
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(await canvas.findByTestId('scene-action-undo')).toBeVisible();

    // 3. And back to read-only.
    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.queryByTestId('scene-action-undo')).toBeNull());
  },
};

/** Docked inspectors: the sections beside the viewport, split below the properties; the dock's close button floats them. */
export const Docked: Story = {
  args: { docked: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 1. Docked, the panel splits: the properties above the seam, saying nothing is selected, the other sections below.
    const dock = await canvas.findByTestId('scene-view-dock');
    await expect(dock).not.toHaveAttribute('data-floating');
    await expect(await within(dock).findByTestId('properties-empty')).toBeVisible();
    await expect(within(dock).getByTestId('dock-splitter')).toBeInTheDocument();
    await expect(within(dock).getByTestId('dock-section-layers')).toBeInTheDocument();

    // 2. Closing the dock floats the inspectors over the viewport, in one list with no seam.
    await userEvent.click(within(dock).getByTestId('dock-close'));
    await waitFor(() => expect(canvas.getByTestId('scene-view-dock')).toHaveAttribute('data-floating'));
    await expect(canvas.queryByTestId('dock-splitter')).toBeNull();
  },
};

/** Floating inspectors: the panel over the viewport, with the same sections as docked; its toolbar docks them. */
export const Floating: Story = {
  args: { docked: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 1. Floating, the panel holds the sections in one scrolling list.
    const dock = await canvas.findByTestId('scene-view-dock');
    await expect(dock).toHaveAttribute('data-floating');
    await expect(await canvas.findByTestId('dock-section-layers')).toBeInTheDocument();
    await expect(canvas.queryByTestId('dock-splitter')).toBeNull();

    // 2. The panel's own toolbar docks the inspectors beside the viewport.
    await userEvent.click(canvas.getByTestId('dock-open'));
    await waitFor(() => expect(canvas.getByTestId('scene-view-dock')).not.toHaveAttribute('data-floating'));
    await expect(await canvas.findByTestId('dock-splitter')).toBeInTheDocument();
  },
};
