//
// Copyright 2026 DXOS.org
//

import { Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';

import { DefaultStory, harness, storyMeta } from './Scene3DEditorStory.tsx';

const meta = {
  ...storyMeta,
  title: 'ui/react-ui-canvas-editor/components/Scene3DEditor/Select',
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Marquee: Select picked, over two pairs of cubes.
 *
 * Test:
 * 1. Drag from empty space across the left pair: a box follows the pointer, and the release selects both cubes.
 * 2. Hold Shift and drag across the right pair: they join the selection. Do it again: they leave it.
 * 3. Hold Alt and drag across the left pair: they leave it.
 * 4. Press Escape part way through a drag: the box goes and the selection is as it was.
 * 5. Click empty space: the selection clears. A drag that starts on a cube sweeps nothing.
 * 6. With any other tool, a drag over empty space sweeps nothing (Orbit turns the view).
 */
export const Marquee: Story = { args: { exemplar: 'overlap', grid: true } };

/**
 * Marquee, driven: a drag over empty space with Select sweeps a box that selects the bodies under it.
 *
 * Test:
 * 1. A drag from empty space over the left pair of cubes draws the box, and its release selects that pair alone.
 * 2. With Shift held, a drag over the right pair adds it to the selection; the same drag again takes it out, and a
 *    third puts it back.
 * 3. With Alt held, a drag over the left pair takes it out of the selection.
 * 4. Escape part way through a drag takes the box away and leaves the selection; the release then changes nothing.
 * 5. A click on empty space clears the selection.
 * 6. With Move picked, a drag over empty space sweeps no box and selects nothing.
 */
export const MarqueeTest: Story = {
  args: { exemplar: 'overlap' },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, bounds, frame, pickAt, toScreen, at } = await harness(canvasElement, 'item-d');
    /** The rectangle on screen that holds the cubes named. */
    const screenRect = (...ids: string[]) => {
      const corners = ids.flatMap((id) => {
        const [minX, minY, minZ, maxX, maxY, maxZ] = bounds(`item-${id}`) ?? [];
        return [minX, maxX].flatMap((x) =>
          [minY, maxY].flatMap((y) => [minZ, maxZ].map((z) => toScreen(new Vector3(x, y, z)))),
        );
      });
      const xs = corners.map(({ x }) => x);
      const ys = corners.map(({ y }) => y);
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    };
    const left = screenRect('a', 'b');
    const right = screenRect('c', 'd');
    // Each sweep starts on empty space outside its pair, away from the other, and ends in the pair's middle.
    const sweeps = {
      left: {
        from: { x: left.left - 24, y: left.top - 24 },
        to: { x: (left.left + left.right) / 2, y: (left.top + left.bottom) / 2 },
      },
      right: {
        from: { x: right.right + 24, y: right.top - 24 },
        to: { x: (right.left + right.right) / 2, y: (right.top + right.bottom) / 2 },
      },
    };
    for (const { from } of Object.values(sweeps)) {
      await expect(pickAt(from.x, from.y).name?.startsWith('item-') ?? false).toBe(false);
    }
    await expect(left.right).toBeLessThan(right.left);
    const marquee = () => canvas.queryByTestId('scene.marquee');
    /** Presses at `from` and drags to `to`, with the keys given held. */
    const drag = async (
      { from, to }: { from: { x: number; y: number }; to: { x: number; y: number } },
      keys: { shiftKey?: boolean; altKey?: boolean } = {},
    ) => {
      await fireEvent.pointerDown(view, { ...at(from), buttons: 1, ...keys });
      await fireEvent.pointerMove(editor, { ...at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }), buttons: 1 });
      await fireEvent.pointerMove(editor, { ...at(to), buttons: 1, ...keys });
    };
    const release = (to: { x: number; y: number }) => fireEvent.pointerUp(editor, { ...at(to), buttons: 0 });

    // 1.
    await drag(sweeps.left);
    await waitFor(() => expect(marquee()).not.toBeNull());
    const box = marquee()?.getBoundingClientRect();
    const frameRect = view.getBoundingClientRect();
    await expect(Math.round((box?.left ?? 0) - frameRect.left)).toBe(Math.round(sweeps.left.from.x));
    await expect(Math.round((box?.right ?? 0) - frameRect.left)).toBe(Math.round(sweeps.left.to.x));
    // Nothing is selected until the release.
    await expect(editor.dataset.selection).toBe('');
    await release(sweeps.left.to);
    await waitFor(() => expect(editor.dataset.selection).toBe('a b'));
    await waitFor(() => expect(marquee()).toBeNull());

    // 2.
    await drag(sweeps.right, { shiftKey: true });
    await release(sweeps.right.to);
    await waitFor(() => expect(editor.dataset.selection).toBe('a b c d'));
    await drag(sweeps.right, { shiftKey: true });
    await release(sweeps.right.to);
    await waitFor(() => expect(editor.dataset.selection).toBe('a b'));
    await drag(sweeps.right, { shiftKey: true });
    await release(sweeps.right.to);
    await waitFor(() => expect(editor.dataset.selection).toBe('a b c d'));

    // 3.
    await drag(sweeps.left, { altKey: true });
    await release(sweeps.left.to);
    await waitFor(() => expect(editor.dataset.selection).toBe('c d'));

    // 4.
    await drag(sweeps.left);
    await waitFor(() => expect(marquee()).not.toBeNull());
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(marquee()).toBeNull());
    await expect(editor.dataset.selection).toBe('c d');
    await release(sweeps.left.to);
    await frame();
    await expect(editor.dataset.selection).toBe('c d');

    // 5.
    await fireEvent.pointerDown(view, { ...at(sweeps.left.from), buttons: 1 });
    await fireEvent.pointerUp(view, { ...at(sweeps.left.from), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));

    // 6.
    await userEvent.click(canvas.getByTestId('tool-move'));
    await drag(sweeps.left);
    await frame();
    await expect(marquee()).toBeNull();
    await release(sweeps.left.to);
    await frame();
    await expect(editor.dataset.selection).toBe('');
  },
};

/**
 * Select all, as in 2D.
 *
 * Test:
 * 1. With the scene focused, the select-all chord selects every element of the layout.
 * 2. The editor takes the chord, so the browser does not select the page's text.
 */
export const SelectAllTest: Story = {
  args: { exemplar: 'overlap' },
  play: async ({ canvasElement }) => {
    const { editor } = await harness(canvasElement, 'item-c');
    const chord = new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true });

    // 1.
    editor.focus();
    editor.dispatchEvent(chord);
    await waitFor(() => expect(editor.dataset.selection).toBe('a b c d'));

    // 2.
    await expect(chord.defaultPrevented).toBe(true);
  },
};

/**
 * Escape backs out of whatever is innermost, as in 2D: a drag, then the selection.
 *
 * Test:
 * 1. A click on a cube selects it; Escape clears the selection and takes its gizmo off the screen.
 * 2. Escape part way through a body drag puts the cube back and keeps it selected; the release then moves nothing.
 * 3. Escape again clears the selection.
 * 4. Escape part way through an extrusion drops it; the release then makes nothing.
 */
export const EscapeTest: Story = {
  args: { exemplar: 'flush', initialTool: 'move', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, find, pickAt, onGizmo, at, along } = await harness(
      canvasElement,
      'item-p',
    );
    const start = bounds('item-p');
    // Whether the last frame drawn showed a gizmo: a still view keeps that frame on screen until it draws again.
    let drewGizmo = false;
    scene()?.onAfterRenderObservable.add(() => {
      drewGizmo =
        scene()
          ?.getEngine()
          ._virtualScenes.some((layer) =>
            layer.meshes.some(
              (mesh) =>
                mesh.name !== 'pointerDragPlane' && mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0,
            ),
          ) === true;
    });

    // 1.
    const onQ = find((x, y) => pickAt(x, y).name === 'item-q');
    await fireEvent.pointerDown(view, { ...at(onQ), buttons: 1 });
    await fireEvent.pointerUp(editor, { ...at(onQ), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe('q'));
    await waitFor(() => expect(drewGizmo).toBe(true));
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));
    await frame();
    await expect(drewGizmo).toBe(false);

    // 2.
    const grab = find((x, y) => pickAt(x, y).name === 'item-p' && !onGizmo(x, y));
    const point = pickAt(grab.x, grab.y).point;
    if (!point) {
      throw new Error('No point under the grab.');
    }
    const to = along(grab, point, new Vector3(0.9, 0, 0.3));
    await fireEvent.pointerDown(view, { ...at(grab), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...to, buttons: 1 });
    await waitFor(() => expect(bounds('item-p')?.[0]).toBeGreaterThan(0.2));
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(bounds('item-p')).toEqual(start));
    await expect(editor.dataset.selection).toBe('p');
    await fireEvent.pointerUp(editor, { ...to, buttons: 0 });
    await frame();
    await expect(bounds('item-p')).toEqual(start);
    await expect(editor.dataset.selection).toBe('p');

    // 3.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.selection).toBe(''));

    // 4.
    await userEvent.click(canvas.getByTestId('tool-extrude'));
    const top = find((x, y) => {
      const { name, normal } = pickAt(x, y);
      return name === 'item-p' && (normal?.y ?? 0) > 0.9 && !onGizmo(x, y);
    });
    const pull = along(top, new Vector3(0, 1, 0), new Vector3(0, 0.5, 0));
    await fireEvent.pointerMove(view, { ...at(top), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(top), buttons: 1 });
    await fireEvent.pointerMove(editor, { ...pull, buttons: 1 });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeDefined());
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(bounds('item-extrude-1')).toBeUndefined());
    await fireEvent.pointerUp(editor, { ...pull, buttons: 0 });
    await frame();
    await expect(bounds('item-extrude-1')).toBeUndefined();
    await expect(editor.dataset.selection).toBe('');
  },
};

/**
 * Parts: Select picked, over one block.
 *
 * Test:
 * 1. Drag from empty space across the block: the block is selected, as a body is anywhere else.
 * 2. Double-click the block: it opens with the face under the pointer tinted, and nothing else of it marked. Move the
 *    pointer over it: a small dot shows on the corner it is near, a thin bar on the edge, an outline round the face.
 * 3. Drag a small box round one corner (the drag may start on the block): that point alone is selected, a larger dot.
 * 4. Drag a box round a whole edge: the edge is drawn thick, and its two ends are selected with it. A box that covers
 *    only part of an edge or a face leaves it out.
 * 5. Hold Shift and drag over a selected part: it leaves the selection, and the next such drag puts it back. Hold Alt
 *    and drag: what the box holds leaves it.
 * 6. Click a corner, an edge or a face: that part alone is selected; Shift click toggles it.
 * 7. Drag a box that holds nothing: the selection empties, and the block stays open.
 * 8. Press Escape, or click empty space: the block closes.
 */
export const Parts: Story = { args: { exemplar: 'block', grid: true } };

/**
 * Parts, driven: a block opened by a double-click gives its faces, edges and points to a click and to a marquee.
 *
 * Test:
 * 1. A drag over the block from empty space selects the block; nothing is opened.
 * 2. A double-click on its top opens it with that face selected.
 * 3. A box round the corner nearest the camera selects that point alone.
 * 4. A box round the upright edge under that corner selects the edge and its two ends.
 * 5. With Shift held, a box round the corner takes the point out, and again puts it back; with Alt, a box round the edge
 *    takes all three out, and the block stays open.
 * 6. A box round the whole block selects every part that faces the camera: 3 faces, 9 edges and 7 points.
 * 7. The pointer over the corner, the edge and the top shows the part a click would pick, and selects nothing; a
 *    click on the top selects that face alone; one on the corner, the point; a Shift click on the edge adds it.
 * 8. Escape closes the block and leaves it selected; a double-click opens it again, and a click on empty space closes
 *    it and clears the selection.
 */
export const PartsTest: Story = {
  args: { exemplar: 'block' },
  play: async ({ canvasElement }) => {
    const { editor, view, scene, frame, pickAt, toScreen, at } = await harness(canvasElement, 'item-c');
    const camera = scene()?.activeCamera?.position ?? Vector3.Zero();
    // The corner of the top nearest the camera: the three faces that meet there face it.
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
    const corner = toScreen(new Vector3(sx, 2, sz));
    const foot = toScreen(new Vector3(sx, 0, sz));
    const top = toScreen(new Vector3(0, 2, 0));
    const edge = { x: (corner.x + foot.x) / 2, y: (corner.y + foot.y) / 2 };
    /** A box on screen round the pixels given, `pad` pixels clear of them. */
    const round = (pad: number, ...pixels: { x: number; y: number }[]) => ({
      from: { x: Math.min(...pixels.map(({ x }) => x)) - pad, y: Math.min(...pixels.map(({ y }) => y)) - pad },
      to: { x: Math.max(...pixels.map(({ x }) => x)) + pad, y: Math.max(...pixels.map(({ y }) => y)) + pad },
    });
    const all = round(
      24,
      ...[-1, 1].flatMap((x) => [0, 2].flatMap((y) => [-1, 1].map((z) => toScreen(new Vector3(x, y, z))))),
    );
    await expect(pickAt(all.from.x, all.from.y).name?.startsWith('item-') ?? false).toBe(false);
    await expect(pickAt(top.x, top.y).name).toBe('item-c');
    /** Presses at `from`, drags to `to` and lets go, with the keys given held. */
    const sweep = async (
      { from, to }: { from: { x: number; y: number }; to: { x: number; y: number } },
      keys: { shiftKey?: boolean; altKey?: boolean } = {},
    ) => {
      await fireEvent.pointerDown(view, { ...at(from), buttons: 1, ...keys });
      await fireEvent.pointerMove(editor, { ...at({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }), buttons: 1 });
      await fireEvent.pointerMove(editor, { ...at(to), buttons: 1, ...keys });
      await fireEvent.pointerUp(editor, { ...at(to), buttons: 0 });
    };
    const click = async (pixel: { x: number; y: number }, keys: { shiftKey?: boolean } = {}) => {
      await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1, ...keys });
      await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0, ...keys });
    };
    const doubleClick = async (pixel: { x: number; y: number }) => {
      await click(pixel);
      await click(pixel);
      await fireEvent.dblClick(view, at(pixel));
    };
    /** The kinds of the selected parts, in order. */
    const kinds = () => (editor.dataset.parts ?? '').split(' ').flatMap((name) => name.split(':')[0] || []);
    const count = (kind: string) => kinds().filter((name) => name === kind).length;

    // 1.
    await sweep(all);
    await waitFor(() => expect(editor.dataset.selection).toBe('c'));
    await expect(editor.dataset.opened).toBe('');

    // 2.
    await doubleClick(top);
    await waitFor(() => expect(editor.dataset.opened).toBe('c'));
    await expect(kinds()).toEqual(['face']);
    await expect(editor.dataset.selection).toBe('c');
    await waitFor(() => expect(scene()?.getMeshByName('face-c')).toBeTruthy());
    // Only the face is marked: no corner carries a dot.
    await expect(scene()?.getMeshByName('part-corner-0')).toBeFalsy();

    // 3.
    await sweep(round(12, corner));
    await waitFor(() => expect(kinds()).toEqual(['point']));
    const point = editor.dataset.parts;
    await waitFor(() => expect(scene()?.getMeshByName('part-point-0')).toBeTruthy());
    await expect(scene()?.getMeshByName('face-c')).toBeFalsy();

    // 4.
    await sweep(round(12, corner, foot));
    await waitFor(() => expect(kinds()).toEqual(['edge', 'point', 'point']));
    await waitFor(() => expect(scene()?.getMeshByName('part-edge-0')).toBeTruthy());
    await expect(editor.dataset.parts?.split(' ')).toContain(point);

    // 5.
    await sweep(round(12, corner), { shiftKey: true });
    await waitFor(() => expect(kinds()).toEqual(['edge', 'point']));
    await expect(editor.dataset.parts?.split(' ')).not.toContain(point);
    await sweep(round(12, corner), { shiftKey: true });
    await waitFor(() => expect(kinds()).toEqual(['edge', 'point', 'point']));
    await sweep(round(12, corner, foot), { altKey: true });
    await waitFor(() => expect(editor.dataset.parts).toBe(''));
    await expect(editor.dataset.opened).toBe('c');
    await waitFor(() => expect(scene()?.getMeshByName('part-edge-0')).toBeFalsy());

    // 6.
    await sweep(all);
    await waitFor(() => expect(count('face')).toBe(3));
    await expect(count('edge')).toBe(9);
    await expect(count('point')).toBe(7);

    // 7.
    // What a click would pick shows first: a dot on the corner, a bar on the edge, an outline round the face.
    await fireEvent.pointerMove(view, { ...at(corner), buttons: 0 });
    await waitFor(() => expect(editor.dataset.hover).toBe(point));
    await waitFor(() => expect(scene()?.getMeshByName('part-hover-point')).toBeTruthy());
    await fireEvent.pointerMove(view, { ...at(edge), buttons: 0 });
    await waitFor(() => expect(editor.dataset.hover).toMatch(/^edge:/));
    await waitFor(() => expect(scene()?.getMeshByName('part-hover-edge')).toBeTruthy());
    await expect(scene()?.getMeshByName('part-hover-point')).toBeFalsy();
    await fireEvent.pointerMove(view, { ...at(top), buttons: 0 });
    await waitFor(() => expect(editor.dataset.hover).toMatch(/^face:/));
    await waitFor(() => expect(scene()?.getMeshByName('part-hover-edge')).toBeFalsy());
    // Hovering selects nothing, and a held button shows nothing.
    await expect(editor.dataset.parts).not.toMatch(/^face:\S+$/);
    await fireEvent.pointerMove(view, { ...at(corner), buttons: 1 });
    await waitFor(() => expect(editor.dataset.hover).toBe(''));
    await click(top);
    await waitFor(() => expect(kinds()).toEqual(['face']));
    await click(corner);
    await waitFor(() => expect(editor.dataset.parts).toBe(point));
    await click(edge, { shiftKey: true });
    await waitFor(() => expect(kinds()).toEqual(['point', 'edge']));
    await click(edge, { shiftKey: true });
    await waitFor(() => expect(kinds()).toEqual(['point']));

    // 8.
    await fireEvent.keyDown(editor, { key: 'Escape' });
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await expect(editor.dataset.selection).toBe('c');
    await waitFor(() => expect(scene()?.getMeshByName('part-corner-0')).toBeFalsy());
    await doubleClick(top);
    await waitFor(() => expect(editor.dataset.opened).toBe('c'));
    await click(all.from);
    await waitFor(() => expect(editor.dataset.opened).toBe(''));
    await expect(editor.dataset.selection).toBe('');
    await frame();
  },
};
