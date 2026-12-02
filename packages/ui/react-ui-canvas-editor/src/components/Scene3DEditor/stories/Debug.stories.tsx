//
// Copyright 2026 DXOS.org
//

import { Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Scene3DEditor/Debug',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Hidden geometry, driven: the toolbar's debugging aid draws each item's triangle edges.
 *
 * Test:
 * 1. With the aid on, the block carries a line for each of its twelve edges and six diagonals.
 * 2. With its top erased, the solid drawn in its place carries those of the whole solid, the erased top's among them.
 * 3. With the aid off, no lines are drawn.
 */
export const HiddenGeometryTest: Story = {
  args: { exemplar: 'block', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, toScreen, at } = await harness(canvasElement, 'item-c');
    /** How many line segments are drawn as an item's hidden geometry. */
    const lines = (key: string) => {
      const mesh = scene()?.getMeshByName(`wire-${key}`);
      return mesh ? mesh.getTotalVertices() / 2 : undefined;
    };

    // 1.
    await expect(lines('c')).toBeUndefined();
    await userEvent.click(canvas.getByTestId('toggle-debug'));
    await waitFor(() => expect(editor.dataset.debug).toBe('on'));
    await waitFor(() => expect(lines('c')).toBe(18));

    // 2.
    const top = toScreen(new Vector3(0, 2, 0));
    await fireEvent.pointerDown(view, { ...at(top), buttons: 1 });
    await fireEvent.pointerUp(view, { ...at(top), buttons: 0 });
    await fireEvent.dblClick(view, at(top));
    await waitFor(() => expect(editor.dataset.opened).toBe('c'));
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(editor.dataset.selection).toBe('erase-1'));
    // The unit-box stand-in is drawn until Manifold has built the erased solid, which takes longer under load.
    await waitFor(() => expect(scene()?.getMeshByName('item-erase-1')?.getTotalIndices()).toBe(30), { timeout: 5_000 });
    await waitFor(() => expect(lines('erase-1')).toBe(18));
    await expect(lines('c')).toBeUndefined();

    // 3.
    await userEvent.click(canvas.getByTestId('toggle-debug'));
    await waitFor(() => expect(editor.dataset.debug).toBe(''));
    await waitFor(() => expect(lines('erase-1')).toBeUndefined());
  },
};
