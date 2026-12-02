//
// Copyright 2026 DXOS.org
//

import { EngineStore, Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { meshParts } from '@dxos/react-ui-canvas/3d';

import { DefaultStory, harness, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Scene3DEditor/Extrude',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Extrude, driven: a drag from a face of a cube extrudes it, drawn as the pointer moves, and the release makes the solid.
 *
 * Test:
 * 1. With Extrude, the face under the pointer is outlined and the cursor marks it; on open ground, neither.
 * 2. A double-click on the face selects it, highlighted; Escape clears it.
 * 3. A press on a cube and a move away from it draw the extruded solid, not yet in the document; a further move
 *    reshapes the mesh drawn rather than making another.
 * 4. The release makes the `extrude` element, selected.
 * 5. Undo (⌘Z) takes the extrusion away, no longer selected, and redo (⇧⌘Z) brings it back.
 */
export const ExtrudeTest: Story = {
  args: { exemplar: 'overlap', commitDelay: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByTestId('scene.3d.editor');
    await userEvent.click(canvas.getByTestId('tool-extrude'));
    const view = editor.querySelector('canvas');
    if (!view) {
      throw new Error('The editor has no canvas.');
    }
    const scene = () =>
      EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1)
        ?.scenes[0];
    /** A drawn item's world bounds, rounded, as `minX,minY,minZ,maxX,maxY,maxZ`. */
    const bounds = (name: string) => {
      const box = scene()?.getMeshByName(name)?.getBoundingInfo().boundingBox;
      return (
        box && [...box.minimumWorld.asArray(), ...box.maximumWorld.asArray()].map((value) => value.toFixed(2)).join()
      );
    };
    // Nothing under the pointer is picked until the renderer has drawn the cubes.
    await waitFor(() => expect(bounds('item-c')).toBeDefined(), { timeout: 10_000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { width, height } = view.getBoundingClientRect();
    const target = { x: 0, y: 0 };
    for (let y = 0; y < height && !target.x; y += 8) {
      for (let x = 0; x < width && !target.x; x += 8) {
        if (scene()?.pick(x, y)?.pickedMesh?.name === 'item-c') {
          Object.assign(target, { x, y });
        }
      }
    }
    const rect = view.getBoundingClientRect();
    const from = { clientX: rect.left + target.x, clientY: rect.top + target.y, button: 0, pointerId: 1 };
    const to = { ...from, clientX: from.clientX - 60, clientY: from.clientY - 60 };

    // 1.
    await fireEvent.pointerMove(view, { ...from, buttons: 0 });
    await waitFor(() => expect(editor).toHaveClass('cursor-move'));
    await waitFor(() => expect(scene()?.getMeshByName('face-hover-c')).toBeTruthy());
    await expect(scene()?.getMeshByName('face-hover-fill-c')).toBeTruthy();
    const ground = { ...from, clientX: rect.left + 2, clientY: rect.top + 2 };
    await fireEvent.pointerMove(view, { ...ground, buttons: 0 });
    await waitFor(() => expect(editor).not.toHaveClass('cursor-move'));
    await waitFor(() => expect(scene()?.getMeshByName('face-hover-c')).toBeFalsy());
    await expect(scene()?.getMeshByName('face-hover-fill-c')).toBeFalsy();

    // 2. Each press of the double-click starts a face drag, which captures the pointer, so the release and the
    // double-click land on the editor rather than the canvas.
    for (let click = 0; click < 2; click++) {
      await fireEvent.pointerDown(view, { ...from, buttons: 1 });
      await fireEvent.pointerUp(editor, { ...from, buttons: 0 });
    }
    await fireEvent.dblClick(editor, from);
    await waitFor(() => expect(scene()?.getMeshByName('face-c')).toBeTruthy());
    await expect(editor.dataset.selection).toBe('c');
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(scene()?.getMeshByName('face-c')).toBeFalsy());
    // A click on open ground clears the selection the double-click made.
    await fireEvent.pointerDown(view, { ...ground, buttons: 1 });
    await fireEvent.pointerUp(view, { ...ground, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));

    // Every frame the preview is drawn in, so a stand-in drawn before the solid is built shows.
    const frames: string[] = [];
    scene()?.onAfterRenderObservable.add(() => {
      const drawn = bounds('item-extrude-1');
      drawn && frames.push(drawn);
    });

    // 3. The press captures the pointer, so its moves and release target the editor rather than the canvas under it.
    await fireEvent.pointerDown(view, { ...from, buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeDefined());
    // Given time to build the solid, the preview is the solid the release makes, not a stand-in.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const preview = bounds('item-extrude-1');
    await expect(editor.dataset.selection).toBe('');
    await expect(new Set(frames)).toEqual(new Set([preview]));
    // A further move reshapes the mesh the preview has; one made anew on each move loses its outline for a frame.
    const drawn = scene()?.getMeshByName('item-extrude-1')?.uniqueId;
    const further = { ...to, clientX: to.clientX - 20, clientY: to.clientY - 20 };
    await fireEvent.pointerMove(editor, { ...further, buttons: 1 });
    await waitFor(() => expect(bounds('item-extrude-1')).not.toBe(preview));
    await expect(scene()?.getMeshByName('item-extrude-1')?.uniqueId).toBe(drawn);
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(bounds('item-extrude-1')).toBe(preview));

    // 4.
    // Every frame from the release on draws the solid as previewed, while the document takes the commit and after.
    const released: (string | undefined)[] = [];
    scene()?.onAfterRenderObservable.add(() => released.push(bounds('item-extrude-1')));
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await expect(new Set(released)).toEqual(new Set([preview]));

    // 5.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeUndefined());
    // The solid taken away is no longer selected, so the next one made with its id is not drawn selected.
    await waitFor(() => expect(editor.dataset.selection).toBe(''));
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true, shiftKey: true });
    await waitFor(() => expect(bounds('item-extrude-1')).toBe(preview));
    await expect(editor.dataset.selection).toBe('');
  },
};

/**
 * Extrude's arrow: a single-axis arrow stands on the face Extrude would pull, and pulling it extrudes that face.
 *
 * Test:
 * 1. With Extrude, hovering the top of a cube stands the arrow on the middle of that face.
 * 2. Moving the pointer onto the arrow keeps it there.
 * 3. A drag from the arrow pulls the face up, the arrow going with it, and the release makes the solid, selected.
 * 4. Another tool takes the arrow away.
 */
export const FaceArrowTest: Story = {
  args: { exemplar: 'flush', initialTool: 'extrude', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const probe = await harness(canvasElement, 'item-p');
    const { editor, view, scene, bounds, find, pickAt, onGizmo, at, along } = probe;
    const arrow = () => {
      const node = scene()?.getTransformNodeByName('face-arrow');
      return node ? node.position.asArray().map((value) => Number(value.toFixed(2))) : undefined;
    };
    const top = find((x, y) => {
      const { name, normal } = pickAt(x, y);
      return name === 'item-p' && (normal?.y ?? 0) > 0.9;
    });

    // 1.
    await fireEvent.pointerMove(view, { ...at(top), buttons: 0 });
    await waitFor(() => expect(arrow()).toEqual([0, 1, 0]));

    // 2.
    const handle = find(onGizmo);
    await fireEvent.pointerMove(view, { ...at(handle), buttons: 0 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(arrow()).toEqual([0, 1, 0]);

    // 3. The press captures the pointer, so its moves and release target the editor.
    const to = along(handle, new Vector3(0, 1, 0), new Vector3(0, 0.5, 0));
    await fireEvent.pointerDown(view, { ...at(handle), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(arrow()?.[1]).toBeGreaterThan(1.3));
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await expect(bounds('item-extrude-1')?.[4]).toBe(1.5);

    // 4.
    await userEvent.click(probe.canvas.getByTestId('tool-select'));
    await waitFor(() => expect(arrow()).toBeUndefined());
  },
};

/**
 * A tilted top extruded, driven: a cube with one top edge moved down and its top then extruded has eight faces, and
 * the two the extrusion added beside the tilted top can each be selected.
 *
 * Test:
 * 1. With the near top edge lowered half a unit and the top pulled out, the solid has eight faces. A double-click on
 *    the new face above the near side, which leans out over it, selects that face by its own outline, and a click on
 *    the side under it selects the side, a different face.
 * 2. Undone back to the cube and done again with the far top edge lowered, the solid has eight faces again, and the
 *    new face above the near side, which now leans in, is selected the same way.
 * 3. With everything selected (Cmd-A), Delete removes the solid and every step it was built from: nothing is drawn,
 *    where the cube with its edge lowered would be if only the extrusion went.
 */
export const TiltedExtrudeTest: Story = {
  args: { exemplar: 'block', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, toScreen, at, along, raise } = await harness(
      canvasElement,
      'item-c',
    );
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    // The side of the block in x that faces the camera.
    const sx =
      Vector3.Distance(camera, new Vector3(1, 2, 0)) < Vector3.Distance(camera, new Vector3(-1, 2, 0)) ? 1 : -1;
    const click = async (pixel: { x: number; y: number }) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    };
    /** The flat faces of a drawn item, read from its triangles as the editor reads them. */
    const faces = (name: string) => {
      const mesh = scene()?.getMeshByName(name);
      const positions = mesh?.getVerticesData('position');
      const indices = mesh?.getIndices();
      return positions && indices
        ? meshParts({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }).faces
        : [];
    };
    const start = bounds('item-c');
    const DROP = 0.5;
    const slant = Math.hypot(2, DROP);

    /** Lowers the top edge on the `side` of the block in x, pulls the tilted top out, and tries the new near face. */
    const tilted = async (side: number) => {
      const top = toScreen(new Vector3(0, 2, 0));
      await click(top);
      await fireEvent.dblClick(view, at(top));
      await waitFor(() => expect(editor.dataset.opened).toBe('c'));
      await click(toScreen(new Vector3(side, 2, 0)));
      await waitFor(() => expect(editor.dataset.parts).toMatch(/^edge:\S+$/));
      await userEvent.click(canvas.getByTestId('tool-move'));
      await waitFor(() => expect(editor.dataset.solids).toBe('ready'));
      await raise(new Vector3(side, 2, 0), -DROP);
      await waitFor(() => expect(editor.dataset.selection).toMatch(/^move-/));
      const moved = `item-${editor.dataset.selection}`;
      await waitFor(() => expect(faces(moved)).toHaveLength(6));

      // The top now leans towards the lowered edge; Extrude pulls it out along its own normal.
      const normal = new Vector3((side * DROP) / slant, 2 / slant, 0);
      const middle = new Vector3(0, 2 - DROP / 2, 0);
      await userEvent.click(canvas.getByTestId('tool-extrude'));
      const from = toScreen(middle);
      const to = along(from, middle, normal.scale(0.75));
      await fireEvent.pointerMove(view, { ...at(from), buttons: 0 });
      await fireEvent.pointerDown(view, { ...at(from), buttons: 1 });
      await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
      await frame();
      await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
      await waitFor(() => expect(editor.dataset.selection).toMatch(/^extrude-/));
      const solid = `item-${editor.dataset.selection}`;
      // The bottom, four sides and the top, and the two new faces beside the top; the prism's other two walls lie in
      // the sides the lowered edge ended on.
      await waitFor(() => expect(faces(solid)).toHaveLength(8));

      // The new face above the near side stands on that side's top edge and runs out along the top's normal.
      const height = side === sx ? 2 - DROP : 2;
      const wall = new Vector3(sx, height, 0).add(normal.scale(0.3));
      await userEvent.click(canvas.getByTestId('tool-select'));
      await fireEvent.dblClick(view, at(toScreen(wall)));
      await waitFor(() => expect(editor.dataset.opened).toBe(editor.dataset.selection));
      // Its own outline of four corners, not the whole side of the bounds.
      await waitFor(() => expect(editor.dataset.parts).toMatch(/^face:[^| ]+(\|[^| ]+){3}$/));
      const picked = editor.dataset.parts;
      await click(toScreen(new Vector3(sx, height / 2, 0)));
      await waitFor(() => expect(editor.dataset.parts).not.toBe(picked));
      await expect(editor.dataset.parts).toMatch(/^face:\S+$/);
    };

    // 1.
    await tilted(sx);

    // 2.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-c')).toEqual(start));
    await tilted(-sx);

    // 3.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await fireEvent.keyDown(editor, { key: 'a', metaKey: true });
    await waitFor(() => expect(editor.dataset.selection).toMatch(/^extrude-/));
    const drawn = () => (scene()?.meshes ?? []).filter((mesh) => mesh.name.startsWith('item-') && mesh.isEnabled());
    await expect(drawn()).toHaveLength(1);
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(drawn()).toHaveLength(0));
    await expect(editor.dataset.selection).toBe('');
  },
};

/**
 * Chamfer, driven: a line across the top of a block cuts off its corner, the corner is pushed through, and the slanted
 * face that leaves is pulled out.
 *
 * Test:
 * 1. With Line, a drag from the middle of one edge of the top to the middle of the next scores a line across it.
 * 2. With Extrude, the corner the line cut off is outlined as a triangle, and the rest of the top as a pentagon.
 * 3. A drag on the triangle down through the block makes a solid with that corner cut away, selected.
 * 4. The slanted face the cut left is outlined by its own four corners.
 * 5. A drag on it along its slant pulls it out, past the block's side.
 * 6. Undo, three times, takes the pull, the cut and the line away.
 */
export const ChamferTest: Story = {
  args: { exemplar: 'block', initialTool: 'line', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const probe = await harness(canvasElement, 'item-c');
    const { canvas, editor, view, scene, bounds, frame, toScreen, at, along } = probe;
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    // The corner of the top nearest the camera, whose two sides face it.
    const [sx, sz] = [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ].reduce((near, corner) =>
      Vector3.Distance(camera, new Vector3(corner[0], 2, corner[1])) <
      Vector3.Distance(camera, new Vector3(near[0], 2, near[1]))
        ? corner
        : near,
    );
    /** The points of a drawn line mesh, in the world, rounded. */
    const points = (name: string) => {
      const mesh = scene()?.getMeshByName(name);
      const positions = mesh?.getVerticesData('position');
      if (!mesh || !positions) {
        return undefined;
      }
      const world = mesh.computeWorldMatrix(true);
      const found: number[][] = [];
      for (let offset = 0; offset + 2 < positions.length; offset += 3) {
        const point = Vector3.TransformCoordinates(Vector3.FromArray(positions, offset), world);
        found.push(point.asArray().map((value) => Number(value.toFixed(2)) + 0));
      }
      return found;
    };

    // 1. Each end is pressed a little in from its edge, so the pointer is over the top and held on the edge's middle.
    const from = toScreen(new Vector3(sx * 0.95, 2, 0));
    const to = toScreen(new Vector3(0, 2, sz * 0.95));
    await fireEvent.pointerMove(view, { ...at(from), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(from), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...at(to), buttons: 1 });
    await waitFor(() =>
      expect(points('guide-line')).toEqual([
        [sx, 2, 0],
        [0, 2, sz],
      ]),
    );
    await fireEvent.pointerUp(editor, { ...at(to), buttons: 0 });
    await waitFor(() =>
      expect(points('score-score-1')).toEqual([
        [sx, 2, 0],
        [0, 2, sz],
      ]),
    );
    await expect(points('guide-line')).toBeUndefined();

    // 2.
    await userEvent.click(canvas.getByTestId('tool-extrude'));
    const corner = toScreen(new Vector3(sx * 0.7, 2, sz * 0.7));
    await fireEvent.pointerMove(view, { ...at(corner), buttons: 0 });
    await waitFor(() => expect(points('face-hover-c')).toHaveLength(4));
    await fireEvent.pointerMove(view, { ...at(toScreen(new Vector3(-sx * 0.5, 2, -sz * 0.5))), buttons: 0 });
    await waitFor(() => expect(points('face-hover-c')).toHaveLength(6));

    // 3. The press captures the pointer, so its moves and release target the editor.
    await fireEvent.pointerMove(view, { ...at(corner), buttons: 0 });
    await waitFor(() => expect(points('face-hover-c')).toHaveLength(4));
    const down = along(corner, new Vector3(sx * 0.7, 2, sz * 0.7), new Vector3(0, -2.5, 0));
    await fireEvent.pointerDown(view, { ...at(corner), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...down, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...down, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await waitFor(() => expect(bounds('item-extrude-1')).toEqual([-1, 0, -1, 1, 2, 1]));
    // No corner of the solid is left where the block's was, at any height.
    const solid = points('item-extrude-1') ?? [];
    await expect(solid.length).toBeGreaterThan(0);
    await expect(solid.filter(([x, , z]) => x === sx && z === sz)).toEqual([]);
    // The line went with the block it was scored across, which the solid now stands in for.
    await expect(points('score-score-1')).toBeUndefined();

    // 4. The middle of the slanted face, half way up the block.
    await frame();
    const slant = toScreen(new Vector3(sx * 0.5, 1, sz * 0.5));
    await fireEvent.pointerMove(view, { ...at(slant), buttons: 0 });
    await waitFor(() => expect(points('face-hover-extrude-1')).toHaveLength(5));

    // 5. Half a unit along the slant puts its far edges 0.35 past the block's two sides.
    const out = new Vector3(sx, 0, sz).normalize().scale(0.5);
    const pulled = along(slant, new Vector3(sx * 0.5, 1, sz * 0.5), out);
    await fireEvent.pointerDown(view, { ...at(slant), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...pulled, buttons: 1 });
    await fireEvent.pointerUp(editor, { ...pulled, buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-2'));
    const reach = (low: number, high: number) => {
      const box = bounds('item-extrude-2') ?? [];
      return Math.max(Math.abs(box[low]), Math.abs(box[high]));
    };
    await waitFor(() => expect([reach(0, 3), reach(2, 5)]).toEqual([1.35, 1.35]));

    // 6.
    const undo = canvas.getByTestId('action-undo');
    await userEvent.click(undo);
    await waitFor(() => expect(bounds('item-extrude-2')).toBeUndefined());
    await userEvent.click(undo);
    await waitFor(() =>
      expect(points('score-score-1')).toEqual([
        [sx, 2, 0],
        [0, 2, sz],
      ]),
    );
    await userEvent.click(undo);
    await waitFor(() => expect(points('score-score-1')).toBeUndefined());
    await expect(bounds('item-c')).toEqual([-1, 0, -1, 1, 2, 1]);
  },
};

/**
 * Point inference, driven: a pull or an arrow drag held to one direction takes its length from a corner the pointer is
 * near, only while it is near it.
 *
 * Test:
 * 1. Pulling the unit cube's top while the pointer rests on a top corner of the tall cube draws a dashed guide from that
 *    corner mid-drag, and the release lands the top level with it, at 3; the guide goes with the release.
 * 2. Undone and pulled to the corner again, a move off it takes the guide away, and the release follows the pointer.
 * 3. Pulled to the corner a third time, Escape takes the guide away and makes nothing.
 * 4. With Move, a drag on the gizmo's x arrow to the tall cube's far top corner lands the cube's middle, where the
 *    gizmo grabs it, at that corner's x; one ending a little off the corner lands where the pointer puts it.
 * 5. With Extrude again, a pull with the pointer on the middle of the tall cube's near upright edge, which is no corner,
 *    draws no guide; one on the pyramid's apex draws one and lands the top level with it, at 4.
 */
export const InferenceTest: Story = {
  args: { exemplar: 'tower', initialTool: 'extrude', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const probe = await harness(canvasElement, 'item-t');
    const { editor, view, scene, bounds, frame, pickAt, toScreen, at } = probe;
    const guide = () => scene()?.getMeshByName('inference-guide');
    const committed = () => editor.closest<HTMLElement>('[data-elements]')?.dataset.elements?.split(' ') ?? [];
    const corner = toScreen(new Vector3(2.5, 3, 0.5));
    const press = toScreen(new Vector3(-0.3, 1, 0.3));
    await expect(pickAt(press.x, press.y).name).toBe('item-a');
    const pullToCorner = async () => {
      await fireEvent.pointerMove(view, { ...at(press), buttons: 0 });
      await fireEvent.pointerDown(view, { ...at(press), buttons: 1 });
      await fireEvent.pointerMove(editor, { ...at(corner), buttons: 1 });
      await waitFor(() => expect(guide()).toBeTruthy());
    };

    // 1.
    await pullToCorner();
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBe(3), { timeout: 5_000 });
    await fireEvent.pointerUp(editor, { ...at(corner), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBe(3));
    await expect(guide()).toBeFalsy();

    // 2.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeUndefined());
    await pullToCorner();
    const off = { x: corner.x + 40, y: corner.y };
    await fireEvent.pointerMove(editor, { ...at(off), buttons: 1 });
    await waitFor(() => expect(guide()).toBeFalsy());
    // The preview follows the pointer, so the committed top is the height it shows here.
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBeGreaterThan(1), { timeout: 5_000 });
    const pulled = bounds('item-extrude-1')?.[4];
    await expect(pulled).not.toBe(3);
    await fireEvent.pointerUp(editor, { ...at(off), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));
    // The released preview is drawn until the write lands, so the height is read once the document holds the solid.
    await waitFor(() => expect(committed()).toContain('extrude-1'));
    await frame();
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBe(pulled), { timeout: 5_000 });

    // 3.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeUndefined());
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));
    await pullToCorner();
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(guide()).toBeFalsy());
    await fireEvent.pointerUp(editor, { ...at(corner), buttons: 0 });
    await frame();
    await expect(bounds('item-extrude-1')).toBeUndefined();

    // 4. Of the gizmo's handles, the x arrow is the one whose picked point lies furthest out along x.
    await userEvent.click(probe.canvas.getByTestId('tool-move'));
    const onA = toScreen(new Vector3(0, 0.5, 0.5));
    await fireEvent.pointerDown(view, { ...at(onA), buttons: 1 });
    await fireEvent.pointerUp(view, { ...at(onA), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('a'));
    await frame();
    const { width, height } = view.getBoundingClientRect();
    let arrow: { x: number; y: number; reach: number } | undefined;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const hit = scene()
          ?.getEngine()
          ._virtualScenes.map((layer) => layer.pick(x, y))
          .find((pick) => pick?.hit && pick.pickedMesh?.parent?.parent);
        const point = hit?.pickedPoint;
        const reach = point ? point.x - Math.abs(point.y - 0.5) - Math.abs(point.z) : -Infinity;
        if (point && reach > (arrow?.reach ?? 0.2)) {
          arrow = { x, y, reach };
        }
      }
    }
    if (!arrow) {
      throw new Error('The gizmo has no x arrow.');
    }
    // Babylon ends a synthetic gizmo drag on its first move, so only where it lands is seen: off the corner, where the
    // pointer puts it, and on the corner, at the corner's x.
    const far = toScreen(new Vector3(3.5, 3, -0.5));
    const drag = async (to: { x: number; y: number }) => {
      await fireEvent.pointerMove(view, { ...at(arrow), buttons: 0 });
      await fireEvent.pointerDown(view, { ...at(arrow), buttons: 1 });
      await fireEvent.pointerMove(view, { ...at(to), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(to), buttons: 0 });
      await frame();
    };
    const start = bounds('item-a');
    await drag({ x: far.x + 30, y: far.y });
    await waitFor(() => expect(bounds('item-a')).not.toEqual(start));
    await expect(bounds('item-a')).not.toEqual([3, 0, -0.5, 4, 1, 0.5]);
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-a')).toEqual(start));
    await drag(far);
    await waitFor(() => expect(bounds('item-a')).toEqual([3, 0, -0.5, 4, 1, 0.5]));
    await expect(guide()).toBeFalsy();

    // 5.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(bounds('item-a')).toEqual(start));
    await userEvent.click(probe.canvas.getByTestId('tool-extrude'));
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));
    const pullTo = async (to: { x: number; y: number }) => {
      await fireEvent.pointerMove(view, { ...at(press), buttons: 0 });
      await fireEvent.pointerDown(view, { ...at(press), buttons: 1 });
      await fireEvent.pointerMove(editor, { ...at(to), buttons: 1 });
      await frame();
    };
    await pullTo(toScreen(new Vector3(2.5, 1.5, 0.5)));
    await expect(guide()).toBeFalsy();
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await fireEvent.pointerUp(editor, { buttons: 0 });
    await frame();
    const apex = toScreen(new Vector3(-2.5, 4, 0));
    await pullTo(apex);
    await waitFor(() => expect(guide()).toBeTruthy());
    await fireEvent.pointerUp(editor, { ...at(apex), buttons: 0 });
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBe(4));
  },
};

/**
 * A built solid's move gizmo, driven: a solid's triangles are placed in the world and its mesh at the origin, so the
 * gizmo is put at the solid's middle.
 *
 * Test:
 * 1. Pulling the unit cube's top up to the tall cube's top corner makes a solid 3 high.
 * 2. With Move, the gizmo on that solid stands at its middle, half way up, not at the world's origin under it.
 */
export const SolidGizmoTest: Story = {
  args: { exemplar: 'tower', initialTool: 'extrude', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const probe = await harness(canvasElement, 'item-t');
    const { editor, view, scene, bounds, toScreen, at } = probe;
    const corner = toScreen(new Vector3(2.5, 3, 0.5));
    const press = toScreen(new Vector3(-0.3, 1, 0.3));

    // 1.
    await fireEvent.pointerMove(view, { ...at(press), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(press), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...at(corner), buttons: 1 });
    await waitFor(() => expect(bounds('item-extrude-1')?.[4]).toBe(3), { timeout: 5_000 });
    await fireEvent.pointerUp(editor, { ...at(corner), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('extrude-1'));

    // 2.
    await userEvent.click(probe.canvas.getByTestId('tool-move'));
    const gizmoAt = () => scene()?.getTransformNodeByName('gizmo-anchor')?.position;
    await waitFor(() => expect(gizmoAt()?.y).toBeCloseTo(1.5));
    await expect(gizmoAt()?.x).toBeCloseTo(0);
    await expect(gizmoAt()?.z).toBeCloseTo(0);
  },
};
