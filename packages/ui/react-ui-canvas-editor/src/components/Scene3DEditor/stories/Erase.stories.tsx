//
// Copyright 2026 DXOS.org
//

import { Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/Scene3DEditor/Erase',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Erasing a face: a block, to open and take faces off.
 *
 * Test:
 * 1. Double-click the block's top: the block opens with the top selected.
 * 2. Press Delete: the top is no longer drawn. The block is open there, with no thickness to its walls, its inside is
 *    lit, and the pointer over the opening finds what is behind it. The block is still selected and open.
 * 3. Click a side and press Delete: that face goes too. Shift-click two faces and press Delete: both go in one undo.
 * 4. Select only an edge and press Delete: the two faces it lies between go. A point takes the three faces round it.
 *    With the block open and nothing selected, Delete does nothing.
 * 5. Undo brings a face back. Escape closes the block; Delete then removes the block itself.
 * 6. With Extrude, pull a side of the open block: it grows, and the opening stays open.
 */
export const EraseFace: Story = { args: { exemplar: 'block', grid: true } };

/**
 * Erasing a face, driven: Delete erases the selected face of an opened block and leaves the block.
 *
 * Test:
 * 1. A double-click on the block's top opens it with the top selected; Delete erases the top as a new solid, which is
 *    selected and open with nothing selected of it. Fewer triangles are drawn than the block has, both sides of
 *    those that are, and its bounds are the block's. The pointer over the opening finds the inside of the bottom.
 * 2. Undo brings the block back whole.
 * 3. With only an edge selected of the opened block, Delete erases the two faces the edge lies between, as one edit;
 *    a second Delete, with nothing selected of the open solid, changes nothing.
 * 4. With the solid closed, Delete removes it, and nothing it was built from is drawn in its place.
 */
export const EraseFaceTest: Story = {
  args: { exemplar: 'block' },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, bounds, frame, pickAt, toScreen, at } = await harness(canvasElement, 'item-c');
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    // The side of the block in x that faces the camera, whose top edge runs along z.
    const sx =
      Vector3.Distance(camera, new Vector3(1, 2, 0)) < Vector3.Distance(camera, new Vector3(-1, 2, 0)) ? 1 : -1;
    const click = async (pixel: { x: number; y: number }) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    };
    const top = toScreen(new Vector3(0, 2, 0));
    const open = async () => {
      await click(top);
      await click(top);
      await fireEvent.dblClick(view, at(top));
      await waitFor(() => expect(editor.dataset.opened).toBe('c'));
    };
    const start = bounds('item-c');
    await expect(start).toEqual([-1, 0, -1, 1, 2, 1]);
    const closed = scene()?.getMeshByName('item-c')?.getTotalIndices() ?? 0;
    await expect(pickAt(top.x, top.y).normal?.y).toBeCloseTo(1);

    // 1.
    await open();
    await expect(editor.dataset.parts).toMatch(/^face:\S+$/);
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(editor.dataset.selection).toBe('erase-1'));
    await waitFor(() => expect(bounds('item-erase-1')).toEqual(start));
    await expect(bounds('item-c')).toBeUndefined();
    await expect(editor.dataset.opened).toBe('erase-1');
    await expect(editor.dataset.parts).toBe('');
    const erased = scene()?.getMeshByName('item-erase-1');
    // The block is twelve triangles, and its top is two of them.
    await waitFor(() => expect(erased?.getTotalIndices()).toBe(30));
    await expect(closed).toBeGreaterThan(30);
    await expect(erased?.material?.backFaceCulling).toBe(false);
    await frame();
    const through = pickAt(top.x, top.y);
    await expect(through.name).toBe('item-erase-1');
    await expect(through.point?.y ?? 2).toBeLessThan(1.5);

    // 2.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-c')).toEqual(start));
    await expect(bounds('item-erase-1')).toBeUndefined();
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await frame();
    await expect(pickAt(top.x, top.y).normal?.y).toBeCloseTo(1);

    // 3.
    await open();
    await click(toScreen(new Vector3(sx, 2, 0)));
    await waitFor(() => expect(editor.dataset.parts).toMatch(/^edge:\S+$/));
    await fireEvent.keyDown(editor, { key: 'Delete' });
    // The top and the side the edge lies between: one solid a face, the second drawn.
    await waitFor(() => expect(editor.dataset.selection).toBe('erase-2'));
    await expect(editor.dataset.opened).toBe('erase-2');
    await expect(editor.dataset.parts).toBe('');
    await waitFor(() => expect(scene()?.getMeshByName('item-erase-2')?.getTotalIndices()).toBe(24));
    await expect(bounds('item-erase-2')).toEqual(start);
    await expect(bounds('item-c')).toBeUndefined();
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await frame();
    await expect(bounds('item-erase-2')).toEqual(start);
    await expect(editor.dataset.selection).toBe('erase-2');

    // 4.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await expect(editor.dataset.selection).toBe('erase-2');
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(bounds('item-erase-2')).toBeUndefined());
    await expect(editor.dataset.selection).toBe('');
    // The whole body goes, not its last step alone: neither the solid before it nor the block is drawn in its place.
    await frame();
    await expect(bounds('item-erase-1')).toBeUndefined();
    await expect(bounds('item-c')).toBeUndefined();
  },
};
