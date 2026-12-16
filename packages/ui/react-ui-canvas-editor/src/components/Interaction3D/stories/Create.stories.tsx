//
// Copyright 2026 DXOS.org
//

import { EngineStore } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Interaction3DStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Interaction3D/Create',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Drag to size: a create tool and a library object show the selection's box round the shape while it is dragged out,
 * and an object whose aspect is locked keeps its proportions.
 *
 * Test:
 * 1. With Cube, a drag on open ground draws the cube with its box before anything is in the document.
 * 2. With Crate, a drag draws the crate boxed, two long by one high and one deep however the drag runs.
 * 3. The release places the crate scaled evenly, and selects it.
 */
export const DragToSize: Story = {
  args: { exemplar: 'kit' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByTestId('scene.3d.editor');
    const view = editor.querySelector('canvas');
    if (!view) {
      throw new Error('The editor has no canvas.');
    }
    const scene = () =>
      EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1)
        ?.scenes[0];
    /** A drawn mesh's world extents along x, y and z, rounded. */
    const extents = (name: string) => {
      const box = scene()?.getMeshByName(name)?.getBoundingInfo().boundingBox;
      return (
        box &&
        box.maximumWorld
          .subtract(box.minimumWorld)
          .asArray()
          .map((value) => Number(value.toFixed(2)))
      );
    };
    await waitFor(() => expect(extents('item-c')).toBeDefined(), { timeout: 10_000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    // Open ground: left of the cube and nearer the camera, where nothing is under the pointer.
    const rect = view.getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: rect.left + x, clientY: rect.top + y, pointerId: 1, button: 0 });
    const from = at(rect.width * 0.25, rect.height * 0.6);
    // Down the screen as well as across, since the ground recedes: a shallow drag sweeps almost no depth.
    const to = { ...from, clientX: from.clientX + 120, clientY: from.clientY + 90 };
    await expect(scene()?.pick(from.clientX - rect.left, from.clientY - rect.top)?.pickedMesh?.name ?? '').not.toMatch(
      /^item-/,
    );

    // 1.
    await userEvent.click(canvas.getByTestId('tool-cube'));
    await fireEvent.pointerDown(view, { ...from, buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(extents('item-cube-1')).toBeDefined());
    await waitFor(() => expect(scene()?.getMeshByName('box-cube-1')).toBeTruthy());
    await expect(editor.dataset.selection).toBe('');
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(extents('item-cube-1')).toBeUndefined());

    // 2.
    await userEvent.click(canvas.getByTestId('tool-crate'));
    await fireEvent.pointerDown(view, { ...from, buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(extents('item-crate-1')).toBeDefined());
    await waitFor(() => expect(scene()?.getMeshByName('box-crate-1')).toBeTruthy());
    const [width = 0, height = 0, depth = 0] = extents('item-crate-1') ?? [];
    await expect(width / height).toBeCloseTo(2, 1);
    await expect(depth / height).toBeCloseTo(1, 1);

    // 3.
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('crate-1'));
    const [x = 0, y = 0, z = 0] = extents('item-crate-1') ?? [];
    await expect([x / y, z / y].map((ratio) => Number(ratio.toFixed(1)))).toEqual([2, 1]);
  },
};

/**
 * With snapping on, a swept base and a dragged height follow the pointer between minor grid lines, held only near one,
 * and the shape lands on the minor grid when the release fixes the base and the click fixes the height.
 */
export const DragToSizeSnapTest: Story = {
  args: { exemplar: 'kit', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByTestId('scene.3d.editor');
    const view = editor.querySelector('canvas');
    if (!view) {
      throw new Error('The editor has no canvas.');
    }
    const scene = () =>
      EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1)
        ?.scenes[0];
    /** The cube's world extents along x, y and z. */
    const extents = () => {
      const box = scene()?.getMeshByName('item-cube-1')?.getBoundingInfo().boundingBox;
      return box?.maximumWorld.subtract(box.minimumWorld).asArray();
    };
    const onGrid = (value: number) => Math.abs(value * 4 - Math.round(value * 4)) < 0.04;
    await waitFor(() => expect(scene()?.getMeshByName('item-c')).toBeTruthy(), { timeout: 10_000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = view.getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: rect.left + x, clientY: rect.top + y, pointerId: 1, button: 0 });
    const from = at(rect.width * 0.25, rect.height * 0.6);
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // 1. The base follows the pointer: some step of the sweep is between lines.
    await userEvent.click(canvas.getByTestId('tool-cube'));
    await fireEvent.pointerDown(view, { ...from, buttons: 1 });
    const widths: number[] = [];
    for (let step = 1; step <= 12; step++) {
      await fireEvent.pointerMove(editor, {
        ...from,
        clientX: from.clientX + 60 + step * 7,
        clientY: from.clientY + 50,
        buttons: 1,
      });
      await frame();
      const [width] = extents() ?? [];
      width !== undefined && widths.push(width);
    }
    await expect(widths.some((width) => !onGrid(width))).toBe(true);

    // 2. The release lands the base on the minor grid.
    const release = { ...from, clientX: from.clientX + 60 + 12 * 7, clientY: from.clientY + 50 };
    await fireEvent.pointerUp(editor, { ...release, buttons: 0 });
    await frame();
    const [width = 0, , depth = 0] = extents() ?? [];
    await expect([onGrid(width), onGrid(depth)]).toEqual([true, true]);

    // 3. The height follows the pointer, and the click that fixes it lands it on the minor grid.
    const heights: number[] = [];
    for (let step = 1; step <= 12; step++) {
      await fireEvent.pointerMove(editor, { ...release, clientY: release.clientY - step * 20, buttons: 0 });
      await frame();
      const [, height] = extents() ?? [];
      height !== undefined && heights.push(height);
    }
    await expect(heights.some((height) => !onGrid(height))).toBe(true);
    const top = { ...release, clientY: release.clientY - 12 * 20 };
    await fireEvent.pointerDown(view, { ...top, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...top, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('cube-1'));
    await waitFor(() => expect((extents() ?? []).every(onGrid)).toBe(true));
  },
};

/**
 * Click to create: with a create tool, a click on open ground (a little jitter included) makes the whole shape at its
 * default size, one major grid unit, resting on the ground and selected; only a drag sizes it.
 *
 * Test:
 * 1. With Cube, a press and a release 2px away create a one-unit cube on the ground, selected.
 * 2. Moving the pointer afterwards sizes nothing: the click left no height to set.
 * 3. With Sphere, a click creates a one-unit sphere.
 */
export const ClickCreateTest: Story = {
  args: { exemplar: 'kit', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByTestId('scene.3d.editor');
    const view = editor.querySelector('canvas');
    if (!view) {
      throw new Error('The editor has no canvas.');
    }
    const scene = () =>
      EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1)
        ?.scenes[0];
    /** A drawn mesh's world extents along x, y and z, and its lowest y, rounded. */
    const measure = (name: string) => {
      const box = scene()?.getMeshByName(name)?.getBoundingInfo().boundingBox;
      return (
        box && [
          ...box.maximumWorld
            .subtract(box.minimumWorld)
            .asArray()
            .map((value) => Number(value.toFixed(2))),
          Number(box.minimumWorld.y.toFixed(2)),
        ]
      );
    };
    await waitFor(() => expect(measure('item-c')).toBeDefined(), { timeout: 10_000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = view.getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: rect.left + x, clientY: rect.top + y, pointerId: 1, button: 0 });
    const click = async (point: ReturnType<typeof at>) => {
      const jitter = { ...point, clientX: point.clientX + 2, clientY: point.clientY + 1 };
      await fireEvent.pointerDown(view, { ...point, buttons: 1 });
      await fireEvent.pointerMove(editor, { ...jitter, buttons: 1 });
      await fireEvent.pointerUp(editor, { ...jitter, buttons: 0 });
    };
    const from = at(rect.width * 0.25, rect.height * 0.6);

    // 1.
    await userEvent.click(canvas.getByTestId('tool-cube'));
    await click(from);
    await waitFor(() => expect(editor.dataset.selection).toBe('cube-1'));
    await waitFor(() => expect(measure('item-cube-1')).toEqual([1, 1, 1, 0]));

    // 2.
    await fireEvent.pointerMove(editor, { ...from, clientY: from.clientY - 120, buttons: 0 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(measure('item-cube-1')).toEqual([1, 1, 1, 0]);

    // 3.
    await userEvent.click(canvas.getByTestId('tool-sphere'));
    await click(at(rect.width * 0.25, rect.height * 0.8));
    await waitFor(() => expect(editor.dataset.selection).toBe('sphere-1'));
    await waitFor(() => expect(measure('item-sphere-1')).toEqual([1, 1, 1, 0]));
  },
};

/**
 * A raised work plane: the grid is drawn a unit up, and what a click or a drag makes stands on it.
 *
 * Test:
 * 1. The grid lies one unit above the ground.
 * 2. With Cube, a click on open space makes a one-unit cube standing on the raised plane.
 * 3. A drag sweeps a base on the raised plane, and the shape made over it stands on it.
 */
export const WorkPlaneTest: Story = {
  args: {
    exemplar: 'kit',
    grid: true,
    snap: true,
    plane: { origin: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 1, z: 0 } },
  },
  play: async ({ canvasElement }) => {
    const probe = await harness(canvasElement, 'item-c');
    const { editor, view, scene, bounds, frame, at } = probe;
    const rect = view.getBoundingClientRect();

    // 1.
    await waitFor(() => expect(scene()?.getMeshByName('grid')?.position.y).toBe(1));

    // 2.
    await userEvent.click(probe.canvas.getByTestId('tool-cube'));
    const open = at({ x: rect.width * 0.25, y: rect.height * 0.6 });
    await fireEvent.pointerDown(view, { ...open, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...open, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('cube-1'));
    await waitFor(() => expect(bounds('item-cube-1')?.[1]).toBe(1));

    // 3. A sphere sizes from its base alone, so one drag makes it.
    await userEvent.click(probe.canvas.getByTestId('tool-sphere'));
    const from = at({ x: rect.width * 0.2, y: rect.height * 0.85 });
    const to = { ...from, clientX: from.clientX + 60, clientY: from.clientY + 30 };
    await fireEvent.pointerDown(view, { ...from, buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await frame();
    await waitFor(() => expect(editor.dataset.selection).toBe('sphere-1'));
    await expect(bounds('item-sphere-1')?.[1]).toBe(1);
  },
};
