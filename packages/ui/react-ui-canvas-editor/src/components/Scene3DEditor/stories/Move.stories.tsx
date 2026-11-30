//
// Copyright 2026 DXOS.org
//

import { Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

import { DefaultStory, dragGizmo, harness, onGrid, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/Scene3DEditor/Move',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MoveTest: Story = {
  args: { exemplar: 'overlap', initialTool: 'move' },
  play: dragGizmo({ steps: 6 }),
};

/**
 * With snapping on, a gizmo drag follows the pointer, held near a minor grid line, and lands the cube's low corner on the
 * minor grid along the axes it moved.
 */
export const MoveSnapTest: Story = {
  args: { exemplar: 'overlap', initialTool: 'move', grid: true, snap: true },
  // One long move: Babylon takes only the first move of a synthetic drag, which must carry the cube past several lines.
  play: dragGizmo({
    steps: 1,
    stride: 150,
    landed: async (before, after) => {
      const [from, to] = [before.c, after.c].map((value) => value.split(',').slice(0, 3).map(Number));
      const moved = to.filter((value, axis) => Math.abs(value - from[axis]) > 0.005);
      await expect(moved.length).toBeGreaterThan(0);
      for (const value of moved) {
        await expect(Math.abs(value * 4 - Math.round(value * 4))).toBeLessThan(0.04);
      }
    },
  }),
};

/** With two cubes selected the gizmo sits on the first, and a drag moves both by the same offset, both staying selected. */
export const MoveGroupTest: Story = {
  args: { exemplar: 'overlap', initialTool: 'move' },
  play: dragGizmo({
    steps: 6,
    select: ['c', 'd'],
    landed: async (before, after) => {
      const offset = (id: string) =>
        after[id].split(',').map((value, index) => (Number(value) - Number(before[id].split(',')[index])).toFixed(2));
      await expect(offset('d')).toEqual(offset('c'));
    },
  }),
};

/**
 * Move by dragging a body: with Move, a drag on a cube (not on the gizmo) slides it on the ground's plane through where it
 * was grabbed, selecting it, and lands it on the minor grid as one undo step.
 *
 * Test:
 * 1. A click on a cube selects it and moves nothing.
 * 2. A drag on another cube selects that one as it goes and slides it across the ground, never up or down.
 * 3. The release lands its low corner on the minor grid.
 * 4. One undo puts it back.
 */
export const MoveBodyTest: Story = {
  args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { editor, view, bounds, frame, find, pickAt, onGizmo, at, along } = await harness(canvasElement, 'item-p');
    const start = { p: bounds('item-p'), q: bounds('item-q') };

    // 1.
    const onQ = find((x, y) => pickAt(x, y).name === 'item-q');
    await fireEvent.pointerDown(view, { ...at(onQ), buttons: 1 });
    await fireEvent.pointerUp(editor, { ...at(onQ), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('q'));
    await frame();
    await expect(bounds('item-q')).toEqual(start.q);

    // 2.
    const grab = find((x, y) => pickAt(x, y).name === 'item-p' && !onGizmo(x, y));
    const point = pickAt(grab.x, grab.y).point;
    if (!point) {
      throw new Error('No point under the grab.');
    }
    const to = along(grab, point, new Vector3(0.9, 0, 0.3));
    await fireEvent.pointerDown(view, { ...at(grab), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(editor.dataset.selection).toBe('p'));
    await waitFor(() => expect(bounds('item-p')?.[0]).toBeGreaterThan(0.2));
    await expect(bounds('item-p')?.[1]).toBe(0);

    // 3.
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await frame();
    const [minX = 0, minY, minZ = 0] = bounds('item-p') ?? [];
    await expect([onGrid(minX), minY, onGrid(minZ)]).toEqual([true, 0, true]);
    await expect(minX).toBeCloseTo(0.5, 1);
    await expect(editor.dataset.selection).toBe('p');

    // 4.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-p')).toEqual(start.p));
  },
};

/**
 * Snapping against other bodies: Move picked, over a cube with one to its side and one above, each a little off the grid.
 *
 * Test:
 * 1. Drag cube p by its body: nothing lights up until the pointer is over another body; then that face is amber, and
 *    near one of its corners, edge middles or centre that point is marked and p's grab point is held on it.
 * 2. While dragging, hold X, Y or Z: p moves along that axis alone, drawn in its colour; let go to slide on the plane again.
 * 3. Drag p's gizmo x arrow towards q: it is held against q, q's side amber.
 * 4. With Extrude, an arrow stands on the face under the pointer; pull p's top up towards r: held against r's underside.
 * 5. Holding Alt frees each gesture from the grid and other bodies.
 */
export const Flush: Story = { args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true } };

/**
 * Flush snapping on a pull: a face pulled near a side of another body is held flush on it, ahead of the grid, and that
 * side is drawn in the snap colour while it holds.
 *
 * Test:
 * 1. Pulling p's top face up towards cube r above holds it against r's underside, shown; the release makes it so.
 */
export const FlushTest: Story = {
  args: { exemplar: 'flush', initialTool: 'extrude', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, bounds, find, pickAt, at, along } = await harness(canvasElement, 'item-q');
    const shown = (name: string) => scene()?.getMeshByName(name) !== null;

    // 1.
    const top = find((x, y) => {
      const { name, normal } = pickAt(x, y);
      return name === 'item-p' && (normal?.y ?? 0) > 0.9;
    });
    const face = pickAt(top.x, top.y).point;
    if (!face) {
      throw new Error('No point on the top face.');
    }
    const up = along(top, face, new Vector3(0, 1.07, 0));
    await fireEvent.pointerDown(view, { ...at(top), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...up, buttons: 1 });
    await waitFor(() => expect(shown('snap-r')).toBe(true));
    await fireEvent.pointerUp(editor, { ...up, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await expect(bounds('item-extrude-1')?.[4]).toBe(2.1);
    await expect(shown('snap-r')).toBe(false);
  },
};

/**
 * Hover snapping on a body drag: only what the pointer is over magnetises, and is drawn in the snap colour; a body that
 * merely lines up with the dragged one is not.
 *
 * Test:
 * 1. Dragging p by the middle of its top over open ground shows nothing, though p lines up with q and r.
 * 2. With the pointer near a corner of q's top, q's top and that corner are shown, and p's grab point is held on it.
 * 3. The release leaves p there and clears what was shown.
 */
export const HoverSnapTest: Story = {
  args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, bounds, frame, pickAt, toScreen, at, along } = await harness(canvasElement, 'item-q');
    const shown = (name: string) => scene()?.getMeshByName(name) !== null;
    // p is grabbed by the middle of its top.
    const middle = new Vector3(0, 1, 0);
    const { x, y } = toScreen(middle);
    const pixel = { x: Math.round(x), y: Math.round(y) };
    await expect(pickAt(pixel.x, pixel.y).name).toBe('item-p');

    // 1.
    const aside = along(pixel, middle, new Vector3(-0.6, 0, 0.9));
    await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...aside, buttons: 1 });
    await waitFor(() => expect(bounds('item-p')?.[0]).toBeLessThan(-0.8));
    await frame();
    await expect([shown('snap-q'), shown('snap-r'), shown('snap-point')]).toEqual([false, false, false]);

    // 2. A little inside the corner, so the pick lands on q's top.
    const corner = along(pixel, middle, new Vector3(2.15, 0, 0.45));
    await fireEvent.pointerMove(editor, { ...corner, buttons: 1 });
    await waitFor(() => expect(shown('snap-point')).toBe(true));
    await expect(shown('snap-q')).toBe(true);
    // The grab is a pixel's width from the middle, so p sits that far from corner to middle: off the grid all the same.
    const onCorner = () => {
      const [minX = 0, minY, minZ = 0] = bounds('item-p') ?? [];
      return [Math.abs(minX - 1.6) < 0.03, minY, Math.abs(minZ) < 0.03];
    };
    await expect(onCorner()).toEqual([true, 0, true]);

    // 3.
    await fireEvent.pointerUp(editor, { ...corner, buttons: 0 });
    await frame();
    await expect(onCorner()).toEqual([true, 0, true]);
    await expect([shown('snap-q'), shown('snap-point')]).toEqual([false, false]);
  },
};

/**
 * Holding an axis key on a body drag: X, Y or Z holds the body to that world axis through where it was grabbed, drawn
 * in the axis's colour.
 *
 * Test:
 * 1. With Y held, a drag up and across raises p straight up, the y axis drawn through the grab.
 * 2. The release lands its bottom on the minor grid, x and z unchanged, and the axis goes.
 * 3. With X held, a drag across and back moves p along x alone.
 */
export const AxisHoldTest: Story = {
  args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, bounds, frame, find, pickAt, onGizmo, at, along } = await harness(
      canvasElement,
      'item-q',
    );
    const shown = (name: string) => scene()?.getMeshByName(name) !== null;
    const press = find((x, y) => pickAt(x, y).name === 'item-p' && !onGizmo(x, y));
    const grab = pickAt(press.x, press.y).point;
    if (!grab) {
      throw new Error('No point under the grab.');
    }

    // 1.
    await fireEvent.pointerDown(view, { ...at(press), buttons: 1 });
    await fireEvent.keyDown(window, { key: 'y' });
    const raised = along(press, grab, new Vector3(0.5, 0.8, 0));
    await fireEvent.pointerMove(editor, { ...raised, buttons: 1 });
    await waitFor(() => expect(bounds('item-p')?.[1]).toBeGreaterThan(0.4));
    await expect(shown('axis-guide')).toBe(true);
    await expect([bounds('item-p')?.[0], bounds('item-p')?.[2]]).toEqual([-0.5, -0.5]);

    // 2.
    await fireEvent.pointerUp(editor, { ...raised, buttons: 0 });
    await fireEvent.keyUp(window, { key: 'y' });
    await frame();
    const [minX, minY = 0, minZ] = bounds('item-p') ?? [];
    await expect([minX, onGrid(minY), minY > 0.4, minZ]).toEqual([-0.5, true, true, -0.5]);
    await expect(shown('axis-guide')).toBe(false);

    // 3.
    const again = find((x, y) => pickAt(x, y).name === 'item-p' && !onGizmo(x, y));
    const point = pickAt(again.x, again.y).point;
    if (!point) {
      throw new Error('No point under the grab.');
    }
    const before = bounds('item-p') ?? [];
    await fireEvent.pointerDown(view, { ...at(again), buttons: 1 });
    await fireEvent.keyDown(window, { key: 'x' });
    const across = along(again, point, new Vector3(-1, 0.6, 0.7));
    await fireEvent.pointerMove(editor, { ...across, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...across, buttons: 0 });
    await fireEvent.keyUp(window, { key: 'x' });
    await frame();
    const after = bounds('item-p') ?? [];
    // A pointer off the x axis moves p to the nearest point of the axis to it, short of its whole offset.
    await expect(after[0]).toBeLessThan((before[0] ?? 0) - 0.2);
    await expect([after[1], after[2]]).toEqual([before[1], before[2]]);
  },
};

/**
 * Flush snapping on a gizmo: a drag on the move gizmo's x arrow holds the cube against a side of another body it passes
 * near, ahead of the grid, and lands it there.
 *
 * Test:
 * 1. With Move, a click on cube p selects it and puts the gizmo on it.
 * 2. Dragging the gizmo's x arrow towards cube q lands p against q.
 */
export const GizmoFlushTest: Story = {
  args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, bounds, frame, find, pickAt, at, along } = await harness(canvasElement, 'item-q');
    const engine = () => scene()?.getEngine();

    // 1.
    const onP = find((x, y) => pickAt(x, y).name === 'item-p');
    await fireEvent.pointerDown(view, { ...at(onP), buttons: 1 });
    await fireEvent.pointerUp(view, { ...at(onP), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('p'));
    await frame();

    // 2. Each handle is tried, from where it is pressed, until the one along x carries p.
    const handleAt = (x: number, y: number) =>
      engine()
        ?._virtualScenes.map((layer) => layer.pick(x, y))
        .find((hit) => hit?.hit && hit.pickedMesh?.parent?.parent);
    const handles = new Map<number, { x: number; y: number; point: Vector3 }>();
    const { width, height } = view.getBoundingClientRect();
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const hit = handleAt(x, y);
        const id = hit?.pickedMesh?.parent?.parent?.uniqueId;
        id !== undefined && hit?.pickedPoint && !handles.has(id) && handles.set(id, { x, y, point: hit.pickedPoint });
      }
    }
    await expect(handles.size).toBeGreaterThan(0);
    const start = bounds('item-p');
    for (const { x, y, point } of handles.values()) {
      const to = along({ x, y }, point, new Vector3(1.57, 0, 0));
      await fireEvent.pointerMove(view, { ...at({ x, y }), buttons: 0 });
      await fireEvent.pointerDown(view, { ...at({ x, y }), buttons: 1 });
      await fireEvent.pointerMove(view, { ...to, buttons: 1 });
      await fireEvent.pointerUp(view, { ...to, buttons: 0 });
      await frame();
      const moved = bounds('item-p');
      if (moved?.[3] === 2.1 && moved[1] === start?.[1] && moved[2] === start?.[2]) {
        break;
      }
      if (JSON.stringify(moved) !== JSON.stringify(start)) {
        await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
        await waitFor(() => expect(bounds('item-p')).toEqual(start));
      }
    }
    await expect(bounds('item-p')?.[3]).toBe(2.1);
  },
};

/**
 * Moving parts: a block, to open and reshape by its points, edges and faces.
 *
 * Test:
 * 1. Double-click the block, then with Select click a corner, an edge or a face (Shift adds more).
 * 2. Pick Move: the gizmo stands on the middle of what is selected. Drag an arrow: those corners move, and the faces
 *    round them follow.
 * 3. Drag again: the same parts are still selected where they now are, and the block is still one solid.
 * 4. An edge moved across its length tilts the two faces on it. Moved along its length, or a single point moved, it
 *    folds the faces at it in two.
 * 5. Undo puts the corners back, and what was selected of the moved shape is no longer selected.
 * 6. With Extrude, pull a tilted face: it goes out along its own slant.
 * 7. Drag an edge down through the block's bottom: the shape stops at the last one that can be built, and the gizmo
 *    comes back to the edge on release.
 */
export const MoveParts: Story = { args: { exemplar: 'block', grid: true, snap: true } };

/**
 * Moving parts, driven: Move stands its gizmo on an opened block's selected edge and moves the edge's two corners.
 *
 * Test:
 * 1. A double-click opens the block, and a click on the top edge along z selects that edge.
 * 2. With Move, the gizmo stands on the edge's middle. Dragging its up arrow down past the block's bottom, which would
 *    push the top through it, writes nothing; dragging it up raises the edge's two corners on to the grid as a new
 *    solid, which is selected and open with the edge still selected where it now is.
 * 3. A second drag raises the same edge further, and the solid is still the one solid.
 * 4. Undo lowers the edge to where the first drag left it, and the edge, which is no longer where it was selected,
 *    leaves the selection; the solid stays open.
 * 5. A second undo takes the solid away: the block is back, and nothing is selected or open.
 * 6. Redone twice, the solid's top is the face the edge tilted; with Extrude, pulling it adds a prism, so the solid
 *    has more corners than the eight it had.
 */
export const MovePartsTest: Story = {
  args: { exemplar: 'block', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, pickAt, toScreen, at, along, raise } = await harness(
      canvasElement,
      'item-c',
    );
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    // The side of the block in x that faces the camera, whose top edge runs along z.
    const sx =
      Vector3.Distance(camera, new Vector3(1, 2, 0)) < Vector3.Distance(camera, new Vector3(-1, 2, 0)) ? 1 : -1;
    const click = async (pixel: { x: number; y: number }) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    };
    /** A drawn item's corners in the world, each once, to a hundredth. */
    const corners = (name: string) => {
      const mesh = scene()?.getMeshByName(name);
      const positions = mesh?.getVerticesData('position');
      if (!mesh || !positions) {
        return undefined;
      }
      const world = mesh.computeWorldMatrix(true);
      const found = new Set<string>();
      for (let offset = 0; offset + 2 < positions.length; offset += 3) {
        const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, offset), world);
        found.add(
          point
            .asArray()
            .map((value) => Number(value.toFixed(2)) + 0)
            .join(),
        );
      }
      return [...found].map((corner) => corner.split(',').map(Number));
    };
    const start = bounds('item-c');
    await expect(start).toEqual([-1, 0, -1, 1, 2, 1]);

    // 1.
    const top = toScreen(new Vector3(0, 2, 0));
    await click(top);
    await click(top);
    await fireEvent.dblClick(view, at(top));
    await waitFor(() => expect(editor.dataset.opened).toBe('c'));
    await click(toScreen(new Vector3(sx, 2, 0)));
    await waitFor(() => expect(editor.dataset.parts).toMatch(/^edge:\S+$/));
    const edge = editor.dataset.parts;

    // 2.
    await userEvent.click(canvas.getByTestId('tool-move'));
    // A move is written only once the solids can be built, which says whether it is sound.
    await waitFor(() => expect(editor.dataset.solids).toBe('ready'));
    await raise(new Vector3(sx, 2, 0), -3);
    await frame();
    await expect(bounds('item-c')).toEqual(start);
    await expect(bounds('item-move-1')).toBeUndefined();
    await expect(editor.dataset.selection).toBe('c');
    await expect(editor.dataset.parts).toBe(edge);
    await raise(new Vector3(sx, 2, 0), 0.8);
    await waitFor(() => expect(editor.dataset.selection).toBe('move-1'));
    await waitFor(() => expect(bounds('item-move-1')?.[4]).toBeGreaterThan(2.2));
    const once = bounds('item-move-1') ?? [];
    await expect(onGrid(once[4])).toBe(true);
    await expect([once[0], once[1], once[2], once[3], once[5]]).toEqual([-1, 0, -1, 1, 1]);
    // The block's eight corners, with the two of the edge raised and no other moved.
    const raised = corners('item-move-1') ?? [];
    await expect(raised).toHaveLength(8);
    await expect(raised.filter(([, y]) => y > 2).map(([x, y]) => [x, y])).toEqual([
      [sx, once[4]],
      [sx, once[4]],
    ]);
    await expect(bounds('item-c')).toBeUndefined();
    await expect(editor.dataset.opened).toBe('move-1');
    await waitFor(() => expect(editor.dataset.parts).toMatch(/^edge:\S+$/));
    await expect(editor.dataset.parts).not.toBe(edge);

    // 3.
    await frame();
    await raise(new Vector3(sx, once[4], 0), 0.5);
    await waitFor(() => expect(bounds('item-move-1')?.[4]).toBeGreaterThan(once[4] + 0.2));
    const twice = bounds('item-move-1') ?? [];
    await expect(onGrid(twice[4])).toBe(true);
    await expect(editor.dataset.selection).toBe('move-1');
    await expect(bounds('item-move-2')).toBeUndefined();
    await waitFor(() => expect(editor.dataset.parts).toMatch(/^edge:\S+$/));
    await expect(corners('item-move-1')).toHaveLength(8);

    // 4.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-move-1')).toEqual(once));
    await waitFor(() => expect(editor.dataset.parts).toBe(''));
    await expect(editor.dataset.opened).toBe('move-1');

    // 5.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-c')).toEqual(start));
    await expect(bounds('item-move-1')).toBeUndefined();
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await expect(editor.dataset.selection).toBe('');

    // 6.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true, shiftKey: true });
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true, shiftKey: true });
    await waitFor(() => expect(bounds('item-move-1')).toEqual(twice));
    await userEvent.click(canvas.getByTestId('tool-extrude'));
    const height = twice[4] - 2;
    const middle = new Vector3(0, 2 + height / 2, 0);
    const slant = toScreen(middle);
    await expect(pickAt(slant.x, slant.y).name).toBe('item-move-1');
    const out = new Vector3(-sx * height, 2, 0).normalize().scale(0.5);
    const pulled = along(slant, middle, out);
    await fireEvent.pointerMove(view, { ...at(slant), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(slant), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...pulled, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...pulled, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await waitFor(() => expect(corners('item-extrude-1')?.length ?? 0).toBeGreaterThan(8));
  },
};
