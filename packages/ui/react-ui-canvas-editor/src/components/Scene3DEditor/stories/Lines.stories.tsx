//
// Copyright 2026 DXOS.org
//

import { LinesMesh, StandardMaterial, Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

import { AXIS_COLORS } from '@dxos/react-ui-canvas/3d';

import { DefaultStory, harness, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/3d/Scene3DEditor/Lines',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Lines, driven: the Line tool draws edges click by click on the ground, and a surface fills each loop they close.
 *
 * Test:
 * 1. The pointer over the ground is marked where a click would put a point. Each click after the first draws an
 *    edge, with the segment a click would add following the pointer; undo takes the last edge back and the next click
 *    draws it again. A click on the first point closes the rectangle: four edges, and one surface, which is flat,
 *    unlit and thin-edged, and which ends the line.
 * 2. A line corner to corner makes two triangles of it.
 * 3. A second rectangle drawn against a side adds three edges and one surface, which shares that side.
 * 4. With Select, a click a few pixels beside an edge selects that edge alone, and a click on a surface that surface.
 * 5. Delete removes the selected surface and leaves its edges; a line drawn elsewhere does not bring it back.
 * 6. Delete on a selected side removes it and the surface it bounded, and leaves the other edges; undo brings both
 *    back.
 * 7. With Move, the gizmo lifts a selected surface and its edges with it; an edge of another surface stays, and that
 *    surface, its loop now open, is not drawn.
 * 8. With Line, a press on an edge of the block's top dragged to another scores the face, as it did.
 */
export const LinesTest: Story = {
  args: { exemplar: 'lines', initialTool: 'line', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, toScreen, at, raise } = await harness(canvasElement, 'item-c');
    const ground = (x: number, z: number) => toScreen(new Vector3(x, 0, z));
    const click = async (pixel: { x: number; y: number }) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    };
    const hover = (pixel: { x: number; y: number }) => fireEvent.pointerMove(view, { ...at(pixel), buttons: 0 });
    /** A few pixels beside a point on screen: where no surface's edge is under the pointer, and one is near it. */
    const beside = ({ x, y }: { x: number; y: number }) => ({ x, y: y + 4 });
    /** How many edges and surfaces the layout holds. */
    const counts = () => [Number(editor.dataset.edges), Number(editor.dataset.faces)];
    const triangles = (name: string) => {
      const mesh = scene()?.getMeshByName(name);
      return mesh ? mesh.getTotalIndices() / 3 : undefined;
    };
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

    // 1. A rectangle on the ground, each corner clicked a little off the grid, which the click lands on.
    const corners = [ground(0.04, -0.03), ground(3.03, 0.04), ground(2.97, -2.03), ground(-0.04, -1.97)];
    await hover(corners[0]);
    await waitFor(() => expect(scene()?.getMeshByName('snap-point')).toBeTruthy());
    await expect(points('guide-line')).toBeUndefined();
    await click(corners[0]);
    await expect(counts()).toEqual([0, 0]);
    await hover(corners[1]);
    await waitFor(() =>
      expect(points('guide-line')).toEqual([
        [0, 0, 0],
        [3, 0, 0],
      ]),
    );
    await click(corners[1]);
    await waitFor(() => expect(counts()).toEqual([1, 0]));
    // Nothing is selected while a line is drawn.
    await expect(editor.dataset.selection).toBe('');
    await click(corners[2]);
    await waitFor(() => expect(counts()).toEqual([2, 0]));
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(counts()).toEqual([1, 0]));
    // The line goes on from where the undo left it.
    await hover(corners[2]);
    await waitFor(() =>
      expect(points('guide-line')).toEqual([
        [3, 0, 0],
        [3, 0, -2],
      ]),
    );
    await click(corners[2]);
    await click(corners[3]);
    await waitFor(() => expect(counts()).toEqual([3, 0]));
    await click(corners[0]);
    await waitFor(() => expect(counts()).toEqual([4, 1]));
    // The surface is a sheet: two triangles with no height, unlit, its back a mesh of its own.
    await waitFor(() => expect(triangles('item-face-1')).toBe(2));
    const sheet = bounds('item-face-1') ?? [];
    await expect(sheet).toEqual([0, 0, -2, 3, 0, 0]);
    const fill = scene()?.getMeshByName('item-face-1')?.material;
    await expect(fill instanceof StandardMaterial && fill.disableLighting).toBe(true);
    await expect(triangles('back-face-1')).toBe(2);
    // An edge is a line of one width on screen, not a rod: its own triangles are its two ends alone.
    await expect(scene()?.getMeshByName('edge-edge-1')?.getClassName()).toBe('GreasedLineMesh');
    await expect(triangles('item-edge-1')).toBe(1);
    await expect(bounds('item-edge-1')).toEqual([0, 0, 0, 3, 0, 0]);
    // The surface ended the line.
    await hover(ground(4, 2));
    await frame();
    await expect(points('guide-line')).toBeUndefined();

    // 2.
    await click(corners[0]);
    await click(corners[2]);
    await waitFor(() => expect(counts()).toEqual([5, 2]));
    await waitFor(() => expect(triangles('item-face-1')).toBeUndefined());
    await waitFor(() => expect([triangles('item-face-2'), triangles('item-face-3')]).toEqual([1, 1]));

    // 3. Against the side from (3,0) to (3,-2): three more edges, and a surface that takes that side for its fourth.
    for (const corner of [ground(3, 0), ground(5, 0), ground(5, -2), ground(3, -2)]) {
      await click(corner);
    }
    await waitFor(() => expect(counts()).toEqual([8, 3]));
    await waitFor(() => expect(bounds('item-face-1')).toEqual([3, 0, -2, 5, 0, 0]));

    // 4.
    await userEvent.click(canvas.getByTestId('tool-select'));
    await click(beside(ground(4, 0)));
    await waitFor(() => expect(editor.dataset.selection).toBe('edge-6'));
    await click(ground(4.2, -1.2));
    await waitFor(() => expect(editor.dataset.selection).toBe('face-1'));
    // A double-click on a surface opens nothing: it has no parts.
    await fireEvent.dblClick(view, at(ground(4.2, -1.2)));
    await frame();
    await expect(editor.dataset.opened).toBe('');
    await expect(editor.dataset.selection).toBe('face-1');

    // 5.
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(counts()).toEqual([8, 2]));
    await expect(editor.dataset.selection).toBe('');
    await userEvent.click(canvas.getByTestId('tool-line'));
    await click(ground(6, 2));
    await click(ground(7, 2));
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(counts()).toEqual([9, 2]));
    await expect(triangles('item-face-1')).toBeUndefined();

    // 6. The bottom side of the first rectangle, which one of its two triangles stands on.
    await userEvent.click(canvas.getByTestId('tool-select'));
    await click(beside(ground(1.5, 0)));
    await waitFor(() => expect(editor.dataset.selection).toBe('edge-1'));
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(counts()).toEqual([8, 1]));
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(counts()).toEqual([9, 2]));

    // 7. The triangle with its corners at (0,0), (3,-2) and (0,-2): the gizmo stands at its middle.
    await click(ground(0.8, -1.5));
    await waitFor(() => expect(editor.dataset.selection).toMatch(/^face-[23]$/));
    const lifted = `item-${editor.dataset.selection}`;
    const other = lifted === 'item-face-2' ? 'item-face-3' : 'item-face-2';
    await userEvent.click(canvas.getByTestId('tool-move'));
    await raise(new Vector3(1, 0, -4 / 3), 1);
    await waitFor(() => expect(bounds(lifted)?.[1]).toBeGreaterThan(0.9));
    // Its three edges went with it: the far side, the left side and the diagonal.
    await waitFor(() => expect(bounds('item-edge-3')?.[1]).toBeGreaterThan(0.9));
    await expect(bounds('item-edge-4')?.[1]).toBeGreaterThan(0.9);
    await expect(bounds('item-edge-5')?.[1]).toBeGreaterThan(0.9);
    // The bottom side was not selected, so it stays, and the triangle it bounded has lost the diagonal.
    await expect(bounds('item-edge-1')).toEqual([0, 0, 0, 3, 0, 0]);
    await waitFor(() => expect(triangles(other)).toBeUndefined());
    await expect(counts()).toEqual([9, 2]);

    // 8. The block's top, from the middle of its edge nearest the camera in x to the middle of the one nearest in z.
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    const nearer = (one: Vector3, other: Vector3) =>
      Vector3.Distance(camera, one) < Vector3.Distance(camera, other) ? one : other;
    const across = nearer(new Vector3(-2, 2, 3), new Vector3(-4, 2, 3));
    const along = nearer(new Vector3(-3, 2, 2), new Vector3(-3, 2, 4));
    const inward = (edge: Vector3) => toScreen(new Vector3(-3 + (edge.x + 3) * 0.95, 2, 3 + (edge.z - 3) * 0.95));
    await userEvent.click(canvas.getByTestId('tool-line'));
    await fireEvent.pointerMove(view, { ...at(inward(across)), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(inward(across)), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...at(inward(along)), buttons: 1 });
    await fireEvent.pointerUp(editor, { ...at(inward(along)), buttons: 0 });
    await waitFor(() =>
      expect(points('score-score-1')).toEqual([across.asArray().map((value) => value + 0), along.asArray()]),
    );
    await expect(counts()).toEqual([9, 2]);
  },
};

/**
 * A pyramid on a cube, driven: with the Line tool alone, a post is drawn up from the middle of a block's top and a line
 * from its end to each of the top's corners, and every triangle those lines close with an edge of the block is a
 * surface.
 *
 * Test:
 * 1. A click on the middle of the block's top starts a line there, on the face.
 * 2. With the pointer a little off the vertical through that point, the line is held to the vertical and drawn in the
 *    y axis's colour; a click a unit and a half up makes an edge to the apex.
 * 3. The line goes on from the apex: a click on a top corner of the block makes an edge to it, and Escape ends the line.
 * 4. A line from the apex to the next corner round closes a triangle whose third side is the block's top edge between
 *    the two corners: a surface fills it, and the block's edge is written as an edge.
 * 5. A line to the third corner makes a second surface, and one to the fourth closes two triangles: four surfaces.
 * 6. There are four surfaces, each a triangle up to the apex, and nine edges: the post, four slanted, and the four
 *    along the block's top. The block is as it was, and its top carries no surface. With Select, a click on each of
 *    the two sheets that face the camera selects that sheet alone.
 * 7. Undo takes back the last line with its two surfaces and the two edges of the block it wrote.
 * 8. Redo puts them back, and the post is deleted, as it is in SketchUp once the apex stands: it bounds no surface, so
 *    the four sheets stay.
 * 9. Select-all, less the block, takes the four sheets and their edges; ⌘G (Group) makes them one solid, as SketchUp's
 *    group of faces that close is a solid: it is selected, and no sheet or edge is drawn apart from it. Its open rim
 *    over the block's top is capped.
 * 10. ⇧⌘G (Ungroup) puts the sheets back, selected, and ⌘G makes the solid again.
 * 11. The block and the solid, joined, are one solid from the floor to the apex, and the test ends with nothing
 *     selected.
 */
export const PyramidTest: Story = {
  args: { exemplar: 'block', initialTool: 'line', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, toScreen, at, trianglesOn } = await harness(
      canvasElement,
      'item-c',
    );
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    const nearer = (first: Vector3, second: Vector3) =>
      Vector3.Distance(camera, first) < Vector3.Distance(camera, second) ? 1 : -1;
    // The sides of the block in x and in z that face the camera: the corner between them is the nearest.
    const sx = nearer(new Vector3(1, 2, 0), new Vector3(-1, 2, 0));
    const sz = nearer(new Vector3(0, 2, 1), new Vector3(0, 2, -1));
    const click = async (pixel: { x: number; y: number }) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    };
    const hover = (pixel: { x: number; y: number }) => fireEvent.pointerMove(view, { ...at(pixel), buttons: 0 });
    /** How many edges and surfaces the layout holds. */
    const counts = () => [Number(editor.dataset.edges), Number(editor.dataset.faces)];
    /** The line being drawn: its two ends in the world, rounded, and its colour. */
    const guide = () => {
      const mesh = scene()?.getMeshByName('guide-line');
      const positions = mesh?.getVerticesData('position');
      if (!(mesh instanceof LinesMesh) || !positions) {
        return undefined;
      }
      const ends = [0, 3].map((offset) =>
        Vector3.FromArray(positions, offset)
          .asArray()
          .map((value) => Number(value.toFixed(2)) + 0),
      );
      return { ends, color: mesh.color.toHexString().toLowerCase() };
    };
    // The block's mesh can be read before it is first placed, at a unit's size about the origin.
    await waitFor(() => expect(bounds('item-c')).toEqual([-1, 0, -1, 1, 2, 1]), { timeout: 5_000 });
    const start = bounds('item-c');
    const foot = new Vector3(0, 2, 0);
    const apex = new Vector3(0, 3.5, 0);
    // The top's corners in order round it, the nearest second, so the first two surfaces face the camera.
    const corners = [
      new Vector3(-sx, 2, sz),
      new Vector3(sx, 2, sz),
      new Vector3(sx, 2, -sz),
      new Vector3(-sx, 2, -sz),
    ];

    // 1.
    await click(toScreen(foot));
    await expect(counts()).toEqual([0, 0]);

    // 2. Three pixels off the vertical on screen: near enough to be held to it.
    const above = toScreen(apex);
    await hover({ x: above.x + 3, y: above.y });
    await waitFor(() =>
      expect(guide()).toEqual({
        ends: [
          [0, 2, 0],
          [0, 3.5, 0],
        ],
        color: AXIS_COLORS.y,
      }),
    );
    await click({ x: above.x + 3, y: above.y });
    await waitFor(() => expect(counts()).toEqual([1, 0]));

    // 3.
    await click(toScreen(corners[0]));
    await waitFor(() => expect(counts()).toEqual([2, 0]));
    await fireEvent.keyDown(editor, { key: 'Escape' });

    // 4. The slanted line and the block's edge under the triangle are both written, and the loop is a surface.
    await click(toScreen(apex));
    await click(toScreen(corners[1]));
    await waitFor(() => expect(counts()).toEqual([4, 1]));

    // 5.
    await click(toScreen(apex));
    await click(toScreen(corners[2]));
    await waitFor(() => expect(counts()).toEqual([6, 2]));
    await click(toScreen(apex));
    await click(toScreen(corners[3]));
    await waitFor(() => expect(counts()).toEqual([9, 4]));

    // 6.
    const sheets = [1, 2, 3, 4].map((index) => `item-face-${index}`);
    for (const sheet of sheets) {
      await waitFor(() => expect(scene()?.getMeshByName(sheet)?.getTotalIndices()).toBe(3));
      // Each runs from the block's top up to the apex.
      await expect([bounds(sheet)?.[1], bounds(sheet)?.[4]]).toEqual([2, 3.5]);
    }
    await expect(scene()?.getMeshByName('item-face-5')).toBeFalsy();
    await expect(bounds('item-c')).toEqual(start);
    await userEvent.click(canvas.getByTestId('tool-select'));
    const middle = (...points: Vector3[]) =>
      points.reduce((sum, point) => sum.add(point), Vector3.Zero()).scale(1 / points.length);
    await click(toScreen(middle(apex, corners[0], corners[1])));
    await waitFor(() => expect(editor.dataset.selection).toBe('face-1'));
    await click(toScreen(middle(apex, corners[1], corners[2])));
    await waitFor(() => expect(editor.dataset.selection).toBe('face-2'));

    // 7.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true });
    await waitFor(() => expect(counts()).toEqual([6, 2]));
    await frame();
    await expect(scene()?.getMeshByName('item-face-3')).toBeFalsy();
    await expect(bounds('item-c')).toEqual(start);

    // 8. The post is picked half way up, where no slanted edge is near it on screen.
    await fireEvent.keyDown(editor, { key: 'z', metaKey: true, shiftKey: true });
    await waitFor(() => expect(counts()).toEqual([9, 4]));
    await frame();
    await click(toScreen(middle(foot, apex)));
    await waitFor(() => expect(editor.dataset.selection).toBe('edge-1'));
    await fireEvent.keyDown(editor, { key: 'Delete' });
    await waitFor(() => expect(counts()).toEqual([8, 4]));
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));

    // 9. The block's side that faces the camera, half way up.
    const side = toScreen(new Vector3(sx, 1, 0));
    const faces = 'face-1 face-2 face-3 face-4';
    await fireEvent.keyDown(editor, { key: 'a', metaKey: true });
    await waitFor(() => expect(editor.dataset.selection?.split(' ')).toContain('c'));
    await fireEvent.pointerDown(view, { ...at(side), buttons: 1, shiftKey: true });
    await fireEvent.pointerUp(view, { ...at(side), buttons: 0, shiftKey: true });
    await waitFor(() => expect(editor.dataset.selection?.split(' ')).not.toContain('c'));
    await expect(canvas.getByTestId('action-join')).toBeDisabled();
    await fireEvent.keyDown(editor, { key: 'g', metaKey: true });
    await waitFor(() => expect(editor.dataset.selection).toBe('shell-1'));
    await waitFor(() => expect(bounds('item-shell-1')).toEqual([-1, 2, -1, 1, 3.5, 1]));
    // The sheets drawn as they were would have the same bounds; only the solid is capped.
    await waitFor(() => expect(trianglesOn('item-shell-1', 2)).toBeGreaterThan(0));
    await expect(counts()).toEqual([0, 0]);
    await expect(sheets.filter((sheet) => scene()?.getMeshByName(sheet)?.isEnabled())).toEqual([]);

    // 10.
    await fireEvent.keyDown(editor, { key: 'g', metaKey: true, shiftKey: true });
    await waitFor(() => expect(editor.dataset.selection).toBe(faces));
    await waitFor(() => expect(counts()).toEqual([8, 4]));
    await fireEvent.keyDown(editor, { key: 'g', metaKey: true });
    await waitFor(() => expect(editor.dataset.selection).toBe('shell-1'));
    await waitFor(() => expect(bounds('item-shell-1')).toEqual([-1, 2, -1, 1, 3.5, 1]));

    // 11.
    await click(side);
    await waitFor(() => expect(editor.dataset.selection).toBe('c'));
    const slope = toScreen(middle(apex, corners[0], corners[1]));
    await fireEvent.pointerDown(view, { ...at(slope), buttons: 1, shiftKey: true });
    await fireEvent.pointerUp(view, { ...at(slope), buttons: 0, shiftKey: true });
    await waitFor(() => expect(editor.dataset.selection).toBe('c shell-1'));
    await userEvent.click(canvas.getByTestId('action-join'));
    await waitFor(() => expect(editor.dataset.selection).toBe('union-1'));
    await waitFor(() => expect(bounds('item-union-1')).toEqual([-1, 0, -1, 1, 3.5, 1]));
    // The two meshes drawn together would have the same bounds; the union has no side where they meet.
    await expect(trianglesOn('item-union-1', 2)).toBe(0);
    await expect(trianglesOn('item-union-1', 0)).toBeGreaterThan(0);
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));
  },
};
