//
// Copyright 2026 DXOS.org
//

import { EngineStore, LinesMesh, Matrix, StandardMaterial, Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { HAND_ICON, type PartSelection, SELECT_ICON } from '@dxos/react-ui-canvas';
import { AXIS_COLORS, type WorkPlane, meshParts } from '@dxos/react-ui-canvas/3d';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type LayoutIntent, type Scene, applyIntent, findLayout } from '@dxos/scene';

import { withoutRemoved } from '../../editor/index.ts';
import { Scene3DEditor } from './Scene3DEditor.tsx';
import { type Tool3D } from './tools.ts';

const EXEMPLARS_3D = ['cube', 'cluster', 'encapsulated', 'hierarchy', 'solid'] as const;

/** Two cubes that intersect and two whose tops are coplanar: where a selection's outline and box must stay clean. */
const OVERLAP: Scene.SceneDocument = {
  scenes: [
    {
      id: 'overlap',
      dim: '3d',
      layout: 'overlap',
      camera: {
        target: { x: 1, y: 0, z: 0 },
        yaw: 30,
        pitch: 30,
        distance: 9,
        fov: 0.8,
        projection: 'perspective',
      },
    },
  ],
  layouts: [
    {
      id: 'overlap',
      dim: '3d',
      elements: {
        a: { id: 'a', kind: 'cube', center: { x: -1, y: 0.5, z: 0 } },
        b: { id: 'b', kind: 'cube', center: { x: -0.5, y: 0.75, z: 0.5 } },
        c: { id: 'c', kind: 'cube', center: { x: 2, y: 0.5, z: 0 } },
        d: { id: 'd', kind: 'cube', center: { x: 3, y: 0.5, z: 0 } },
      },
    },
  ],
  models: [],
};

/** A box two units long, one high and one deep, as a mesh: proportions a locked drag must keep. */
const CRATE_MESH = {
  key: 'crate',
  positions: [
    -1, -0.5, -0.5, 1, -0.5, -0.5, 1, 0.5, -0.5, -1, 0.5, -0.5, -1, -0.5, 0.5, 1, -0.5, 0.5, 1, 0.5, 0.5, -1, 0.5, 0.5,
  ],
  indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5],
};

/** One cube to the side, and a model whose crate keeps its proportions when placed. */
const KIT: Scene.SceneDocument = {
  scenes: [{ ...OVERLAP.scenes[0], id: 'kit', layout: 'kit' }],
  layouts: [
    { id: 'kit', dim: '3d', model: 'kit', elements: { c: { id: 'c', kind: 'cube', center: { x: 3, y: 0.5, z: 0 } } } },
  ],
  models: [
    {
      id: 'kit',
      dim: '3d',
      objects: { crate: { id: 'crate', kind: 'mesh', lockAspect: true, props: { mesh: CRATE_MESH } } },
    },
  ],
};

/** A cube with one to its side and one above, each a little off the grid: what a move or a pull snaps flush against. */
const FLUSH: Scene.SceneDocument = {
  scenes: [{ ...OVERLAP.scenes[0], id: 'flush', layout: 'flush' }],
  layouts: [
    {
      id: 'flush',
      dim: '3d',
      elements: {
        p: { id: 'p', kind: 'cube', center: { x: 0, y: 0.5, z: 0 } },
        q: { id: 'q', kind: 'cube', center: { x: 2.6, y: 0.5, z: 0 } },
        r: { id: 'r', kind: 'cube', center: { x: 0, y: 2.6, z: 0 } },
      },
    },
  ],
  models: [],
};

/**
 * A cube with the corner of its top face pushed through it: the triangle a line between the middles of two adjacent
 * edges cuts off, as an extrusion's profile.
 */
const CHAMFER: Scene.SceneDocument = {
  scenes: [{ ...OVERLAP.scenes[0], id: 'chamfer', layout: 'chamfer' }],
  layouts: [
    {
      id: 'chamfer',
      dim: '3d',
      elements: {
        // Hidden, as the extrude intent leaves the element a solid is built from.
        c: { id: 'c', kind: 'cube', center: { x: 0, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 }, hidden: true },
        chamfer: {
          id: 'chamfer',
          kind: 'solid',
          props: { op: 'extrude', target: 'c', face: { x: 0, y: 1, z: 0 }, distance: -2, profile: '1,2,0 1,2,1 0,2,1' },
        },
      },
    },
  ],
  models: [],
};

/** One cube two units a side, standing on the ground: a block to draw lines across and cut. */
const BLOCK: Scene.SceneDocument = {
  scenes: [
    {
      id: 'block',
      dim: '3d',
      layout: 'block',
      camera: { target: { x: 0, y: 1, z: 0 }, yaw: 30, pitch: 30, distance: 8, fov: 0.8, projection: 'perspective' },
    },
  ],
  layouts: [
    {
      id: 'block',
      dim: '3d',
      elements: { c: { id: 'c', kind: 'cube', center: { x: 0, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 } } },
    },
  ],
  models: [],
};

/** Open ground to draw lines on, with a block standing clear of it, whose faces a line can still be scored across. */
const LINES: Scene.SceneDocument = {
  scenes: [
    {
      id: 'lines',
      dim: '3d',
      layout: 'lines',
      camera: { target: { x: 0, y: 0, z: 0 }, yaw: 30, pitch: 45, distance: 11, fov: 0.8, projection: 'perspective' },
    },
  ],
  layouts: [
    {
      id: 'lines',
      dim: '3d',
      elements: { c: { id: 'c', kind: 'cube', center: { x: -3, y: 1, z: 3 }, scale: { x: 2, y: 2, z: 2 } } },
    },
  ],
  models: [],
};

type StoryProps = {
  exemplar: (typeof EXEMPLARS_3D)[number] | 'overlap' | 'kit' | 'flush' | 'chamfer' | 'block' | 'lines';
  /** Milliseconds before an intent reaches the document, as a host that stores it (ECHO) takes. */
  commitDelay?: number;
  /** The tool picked when the story opens. */
  initialTool?: Tool3D;
  /** Draws the ground grid. */
  grid?: boolean;
  /** Gestures snap to the minor grid; holding Alt frees one. */
  snap?: boolean;
  /** The work plane, the ground when unset. */
  plane?: WorkPlane;
};

const TOOLS: { tool: Tool3D; icon: string; label: string }[] = [
  { tool: 'select', icon: SELECT_ICON, label: 'Select' },
  { tool: 'orbit', icon: HAND_ICON, label: 'Orbit' },
  { tool: 'move', icon: 'ph--arrows-out-cardinal--regular', label: 'Move' },
  { tool: 'rotate', icon: 'ph--arrow-clockwise--regular', label: 'Rotate' },
  { tool: 'scale', icon: 'ph--arrows-out--regular', label: 'Scale' },
  { tool: 'link', icon: 'ph--line-segment--regular', label: 'Link' },
  { tool: 'line', icon: 'ph--pencil-simple-line--regular', label: 'Line' },
  { tool: 'extrude', icon: 'ph--arrow-fat-line-up--regular', label: 'Extrude' },
  { tool: { create: 'cube' }, icon: 'ph--cube--regular', label: 'Cube' },
  { tool: { create: 'sphere' }, icon: 'ph--circle--regular', label: 'Sphere' },
  { tool: { place: 'crate' }, icon: 'ph--package--regular', label: 'Crate' },
];

/** Whether the document's model defines `object`, so a tool placing it has something to place. */
const defines = (document: Scene.SceneDocument, object: string) =>
  document.models.some((model) => model.objects[object] !== undefined);

/**
 * Arranging a 3D exemplar in memory.
 * 1. Click selects (shift toggles); Move, Rotate or Scale puts a gizmo on the one selected element.
 * 2. Cube or Sphere places one where the pointer meets the ground; Link binds the next two clicked elements.
 * 3. Double-click a composite (the encapsulated cluster's shell) to edit its parts; Escape goes back out. Double-click a
 *    plain element to open it with the face under the pointer selected, which Extrude then drags; Escape closes it.
 * 4. Escape clears the selection; Delete removes it; Orbit (or the middle button) orbits, shift or the right button pans, the wheel zooms.
 */
const DefaultStory = ({ exemplar, commitDelay, initialTool = 'select', grid, snap, plane }: StoryProps) => {
  const initial = useMemo(
    () =>
      exemplar === 'overlap'
        ? OVERLAP
        : exemplar === 'kit'
          ? KIT
          : exemplar === 'flush'
            ? FLUSH
            : exemplar === 'chamfer'
              ? CHAMFER
              : exemplar === 'block'
                ? BLOCK
                : exemplar === 'lines'
                  ? LINES
                  : DSL.readScenes(EXEMPLARS[exemplar]).document,
    [exemplar],
  );
  // The document with what undo and redo step back and forward to, as the full editor's history does.
  const [history, setHistory] = useState<{
    document: Scene.SceneDocument;
    past: Scene.SceneDocument[];
    future: Scene.SceneDocument[];
  }>({ document: initial, past: [], future: [] });
  const { document } = history;
  const undo = useCallback(
    () =>
      setHistory(({ document, past, future }) =>
        past.length === 0
          ? { document, past, future }
          : { document: past[past.length - 1], past: past.slice(0, -1), future: [document, ...future] },
      ),
    [],
  );
  const redo = useCallback(
    () =>
      setHistory(({ document, past, future }) =>
        future.length === 0
          ? { document, past, future }
          : { document: future[0], past: [...past, document], future: future.slice(1) },
      ),
    [],
  );
  const [selection, setSelection] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool3D>(initialTool);
  // The hidden geometry drawn: every triangle's edges, which shows what a face is read from.
  const [debug, setDebug] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [parts, setParts] = useState<PartSelection>();
  // As the full editor does: an element is open only while it is selected.
  const select = useCallback((ids: string[]) => {
    setSelection(ids);
    setParts((current) => (current && ids.includes(current.element) ? current : undefined));
  }, []);
  const scene = document.scenes[0];
  // As the full editor does: an element an undo takes away is no longer selected.
  const [drawn, setDrawn] = useState(document);
  if (drawn !== document) {
    setDrawn(document);
    const open = editing ?? scene?.layout;
    open !== undefined &&
      setSelection((selection) => [...withoutRemoved(selection, findLayout(drawn, open), findLayout(document, open))]);
  }
  const onIntent = useCallback(
    (layout: string, intent: LayoutIntent) => {
      const apply = () =>
        setHistory(({ document: current, past }) => ({
          document: {
            ...current,
            layouts: current.layouts.map((record) => (record.id === layout ? applyIntent(record, intent) : record)),
          },
          past: [...past, current],
          future: [],
        }));
      commitDelay === undefined ? apply() : setTimeout(apply, commitDelay);
    },
    [commitDelay],
  );
  if (!scene) {
    return null;
  }
  return (
    <div
      className='flex flex-col dx-fill'
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          event.shiftKey ? redo() : undo();
        }
      }}
    >
      <Toolbar.Root>
        {TOOLS.filter(
          ({ tool }) => typeof tool !== 'object' || !('place' in tool) || defines(document, tool.place),
        ).map((entry) => (
          <Button.Root
            key={entry.label}
            variant={JSON.stringify(entry.tool) === JSON.stringify(tool) ? 'primary' : 'ghost'}
            iconOnly
            icon={entry.icon}
            label={entry.label}
            data-testid={`tool-${entry.label.toLowerCase()}`}
            onClick={() => setTool(entry.tool)}
          />
        ))}
        <Button.Root
          variant='ghost'
          iconOnly
          icon='ph--arrow-counter-clockwise--regular'
          label='Undo'
          data-testid='action-undo'
          disabled={history.past.length === 0}
          onClick={undo}
        />
        <Button.Root
          variant='ghost'
          iconOnly
          icon='ph--arrow-clockwise--regular'
          label='Redo'
          data-testid='action-redo'
          disabled={history.future.length === 0}
          onClick={redo}
        />
        <Button.Root
          variant={debug ? 'primary' : 'ghost'}
          iconOnly
          icon='ph--bug--regular'
          label='Debug: show hidden geometry'
          data-testid='toggle-debug'
          onClick={() => setDebug((shown) => !shown)}
        />
      </Toolbar.Root>
      <Scene3DEditor
        classNames='grow'
        document={document}
        scene={scene.id}
        editing={editing}
        selection={selection}
        tool={tool}
        onSelect={select}
        onIntent={onIntent}
        onEdit={setEditing}
        parts={parts}
        onPartsChange={setParts}
        grid={grid}
        snap={snap}
        debug={debug}
        plane={plane}
      />
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-canvas-editor/components/Scene3DEditor',
  component: DefaultStory,
  render: (args) => <DefaultStory key={args.exemplar} {...args} />,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
  argTypes: { exemplar: { control: 'select', options: EXEMPLARS_3D } },
  args: { exemplar: 'encapsulated' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Overlapping: Story = { args: { exemplar: 'overlap' } };

/**
 * Chamfer: Line picked, over one block.
 *
 * Test:
 * 1. With Line, move over the block near an edge: a point on the edge is marked, held on a corner or the middle of the
 *    edge when the pointer is near one.
 * 2. Drag from the middle of one edge of the top to the middle of the next: a line follows the pointer, and the release
 *    leaves it scored across the top. (A click, then a second click, draws it the same.)
 * 3. With Extrude, hover the top: the corner triangle and the rest of the top are outlined apart, each a face.
 * 4. Drag the triangle down through the block: the corner is cut away down to the base.
 * 5. Hover the slanted face the cut left: it is outlined, and a drag pulls or pushes it along its own slant.
 * 6. Undo (⌘Z) steps back through the cut and the line.
 */
export const Chamfer: Story = { args: { exemplar: 'block', initialTool: 'line', grid: true, snap: true } };

/** A block already chamfered: the corner of its top pushed through it, which leaves a slanted face to extrude. */
export const Chamfered: Story = { args: { exemplar: 'chamfer', initialTool: 'extrude', grid: true, snap: true } };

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
 * Extrude: Extrude picked, over plain cubes.
 *
 * Test:
 * 1. Hover a cube: the face under the pointer is outlined and the cursor turns to the move arrows; off it, neither.
 * 2. Drag from a face: the solid grows out of that face as the pointer moves, and the release makes it, selected.
 * 3. Double-click a face: it is highlighted, and the cursor now changes only over that face; a drag anywhere extrudes it.
 * 4. Escape clears the selected face.
 * 5. The ground grid shows, and an extrusion grows in minor grid steps; holding Alt frees it.
 */
export const Extrude: Story = {
  // Plain cubes: no solid or rounded cube loads Manifold before the first extrusion.
  args: { exemplar: 'overlap', initialTool: 'extrude', grid: true, snap: true },
};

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
 * Move, driven: a drag on the move gizmo moves the selected cube.
 *
 * Test:
 * 1. With Move, a click on a cube selects it and puts the gizmo on it.
 * 2. A drag from one of the gizmo's arrows moves the cube, which stays selected, with its box round it on every frame.
 */
/**
 * Selects `select` (cube c, the first, carries the gizmo) with the Move tool and drags the gizmo by `steps` of `stride` px
 * each way, checking the drag lasts; `landed` checks each selected cube's bounds before and after it.
 */
const dragGizmo =
  ({
    steps,
    stride = 10,
    select = ['c'],
    landed,
  }: {
    steps: number;
    stride?: number;
    select?: string[];
    landed?: (before: Record<string, string>, after: Record<string, string>) => Promise<void>;
  }) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByTestId('scene.3d.editor');
    const view = editor.querySelector('canvas');
    if (!view) {
      throw new Error('The editor has no canvas.');
    }
    const engine = () =>
      EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1);
    const scene = () => engine()?.scenes[0];
    /** A drawn item's world bounds, rounded, as `minX,minY,minZ,maxX,maxY,maxZ`. */
    const bounds = (name: string) => {
      const box = scene()?.getMeshByName(name)?.getBoundingInfo().boundingBox;
      return (
        box && [...box.minimumWorld.asArray(), ...box.maximumWorld.asArray()].map((value) => value.toFixed(2)).join()
      );
    };
    /** The pixels, on an 8px lattice, that `hits` accepts. */
    const findAll = (hits: (x: number, y: number) => boolean) => {
      const { width, height } = view.getBoundingClientRect();
      const found: { x: number; y: number }[] = [];
      for (let y = 0; y < height; y += 8) {
        for (let x = 0; x < width; x += 8) {
          hits(x, y) && found.push({ x, y });
        }
      }
      return found;
    };
    const find = (hits: (x: number, y: number) => boolean) => findAll(hits)[0];
    await waitFor(() => expect(bounds('item-c')).toBeDefined(), { timeout: 10_000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = view.getBoundingClientRect();
    const at = ({ x, y }: { x: number; y: number }) => ({
      clientX: rect.left + x,
      clientY: rect.top + y,
      pointerId: 1,
      button: 0,
    });

    // 1.
    for (const [index, id] of select.entries()) {
      const cube = find((x, y) => scene()?.pick(x, y)?.pickedMesh?.name === `item-${id}`);
      if (!cube) {
        throw new Error(`No pixel shows cube ${id}.`);
      }
      const shiftKey = index > 0;
      await fireEvent.pointerDown(view, { ...at(cube), buttons: 1, shiftKey });
      await fireEvent.pointerUp(view, { ...at(cube), buttons: 0, shiftKey });
    }
    await waitFor(() => expect(editor.dataset.selection).toBe(select.join(' ')));
    const boundsOf = () => Object.fromEntries(select.map((id) => [id, bounds(`item-${id}`) ?? '']));
    // The gizmo draws in a utility layer, a scene of its own beside the one the items are in; each handle is a group.
    const handleAt = (x: number, y: number) =>
      engine()
        ?._virtualScenes.map((layer) => layer.pick(x, y)?.pickedMesh?.parent?.parent?.uniqueId)
        .find((id) => id !== undefined);
    await waitFor(() => expect(find((x, y) => handleAt(x, y) !== undefined)).toBeDefined());
    const handles = new Map<number, { x: number; y: number }[]>();
    for (const pixel of findAll((x, y) => handleAt(x, y) !== undefined)) {
      const id = handleAt(pixel.x, pixel.y) ?? -1;
      handles.set(id, [...(handles.get(id) ?? []), pixel]);
    }
    const before = boundsOf();
    // Every frame drawn from here on, each selected cube's box is on the cube.
    const apart: string[] = [];
    scene()?.onAfterRenderObservable.add(() => {
      for (const id of select) {
        const box = scene()?.getMeshByName(`box-${id}`);
        const item = scene()?.getMeshByName(`item-${id}`)?.getBoundingInfo().boundingBox;
        // Where the box is placed, as it may not have drawn yet: its own bounds are stale until its line shader compiles.
        const placed = box && [...box.position.asArray(), ...box.position.add(box.scaling).asArray()];
        const drawn = item && [...item.minimumWorld.asArray(), ...item.maximumWorld.asArray()];
        const on = placed && drawn && placed.every((value, index) => Math.abs(value - drawn[index]) < 0.005);
        !on &&
          apart.push(`${id}: ${placed?.map((value) => value.toFixed(2))} | ${drawn?.map((value) => value.toFixed(2))}`);
      }
    });

    // 2. Babylon focuses its canvas on the press, and a drag lasts only while the canvas keeps the focus.
    // A handle at right angles to the drag on screen moves nothing, so each is tried, from its middle, until one does.
    for (const pixels of handles.values()) {
      const from = at(pixels[Math.floor(pixels.length / 2)]);
      await fireEvent.pointerMove(view, { ...from, buttons: 0 });
      await fireEvent.pointerDown(view, { ...from, buttons: 1 });
      for (let step = 1; step <= steps; step++) {
        await fireEvent.pointerMove(view, {
          ...from,
          clientX: from.clientX + step * stride,
          clientY: from.clientY + step * stride,
          buttons: 1,
        });
      }
      // A frame drawn part way through shows the cube moved while the document is as it was.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const end = steps * stride;
      await fireEvent.pointerUp(view, {
        ...from,
        clientX: from.clientX + end,
        clientY: from.clientY + end,
        buttons: 0,
      });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (bounds('item-c') !== before.c) {
        break;
      }
    }
    await waitFor(() => expect(bounds('item-c')).not.toBe(before.c));
    await expect(editor.dataset.selection).toBe(select.join(' '));
    await expect(apart.join('; ')).toBe('');
    await landed?.(before, boundsOf());
  };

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

/** The editor, its canvas and Babylon scene, and probes on them, once the scene has drawn `ready`. */
const harness = async (canvasElement: HTMLElement, ready: string) => {
  const canvas = within(canvasElement);
  const editor = await canvas.findByTestId('scene.3d.editor');
  const view = editor.querySelector('canvas');
  if (!view) {
    throw new Error('The editor has no canvas.');
  }
  const engine = () =>
    EngineStore.Instances.filter((engine) => engine.getRenderingCanvas() === view && !engine.isDisposed).at(-1);
  const scene = () => engine()?.scenes[0];
  /** A drawn mesh's world bounds, rounded, as `[minX, minY, minZ, maxX, maxY, maxZ]`. */
  const bounds = (name: string) => {
    const box = scene()?.getMeshByName(name)?.getBoundingInfo().boundingBox;
    return (
      box && [...box.minimumWorld.asArray(), ...box.maximumWorld.asArray()].map((value) => Number(value.toFixed(2)))
    );
  };
  await waitFor(() => expect(bounds(ready)).toBeDefined(), { timeout: 10_000 });
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await frame();
  const rect = view.getBoundingClientRect();
  /** The first pixel, on a 4px lattice, that `hits` accepts. */
  const find = (hits: (x: number, y: number) => boolean) => {
    for (let y = 0; y < rect.height; y += 4) {
      for (let x = 0; x < rect.width; x += 4) {
        if (hits(x, y)) {
          return { x, y };
        }
      }
    }
    throw new Error('No pixel matches.');
  };
  /** The item a pixel shows, and the outward normal there. */
  const pickAt = (x: number, y: number) => {
    const hit = scene()?.pick(x, y);
    return { name: hit?.pickedMesh?.name, normal: hit?.getNormal(true), point: hit?.pickedPoint };
  };
  /** Whether a pixel is on a gizmo or the face arrow, which draw in utility layers: scenes of their own. */
  const onGizmo = (x: number, y: number) =>
    engine()?._virtualScenes.some((layer) => layer.pick(x, y)?.hit === true) === true;
  /** Where a world point shows, in CSS pixels from the canvas's top left. */
  const toScreen = (point: Vector3) => {
    const current = scene();
    const camera = current?.activeCamera;
    const babylon = engine();
    if (!current || !camera || !babylon) {
      throw new Error('The scene is not drawn.');
    }
    const viewport = camera.viewport.toGlobal(babylon.getRenderWidth(), babylon.getRenderHeight());
    const projected = Vector3.Project(point, Matrix.IdentityReadOnly, current.getTransformMatrix(), viewport);
    return { x: projected.x * babylon.getHardwareScalingLevel(), y: projected.y * babylon.getHardwareScalingLevel() };
  };
  const at = ({ x, y }: { x: number; y: number }) => ({
    clientX: rect.left + x,
    clientY: rect.top + y,
    pointerId: 1,
    button: 0,
  });
  /** Pointer coordinates `world` units on from a pixel showing `from`, as the screen draws that step. */
  const along = (pixel: { x: number; y: number }, from: Vector3, world: Vector3) => {
    const start = toScreen(from);
    const end = toScreen(from.add(world));
    return at({ x: pixel.x + end.x - start.x, y: pixel.y + end.y - start.y });
  };
  /** Drags the gizmo's up arrow, which stands at the world point `from`, `height` units up. */
  const raise = async (from: Vector3, height: number) => {
    const foot = toScreen(from);
    const tip = toScreen(from.add(new Vector3(0, 1, 0)));
    const length = Math.hypot(tip.x - foot.x, tip.y - foot.y);
    // The arrow runs up the screen from where the gizmo stands; clear of its middle, where the three arrows meet.
    const reach = [...Array(20).keys()].map((step) => 16 + step * 4);
    await waitFor(() =>
      expect(
        reach.some((pixels) =>
          onGizmo(foot.x + ((tip.x - foot.x) / length) * pixels, foot.y + ((tip.y - foot.y) / length) * pixels),
        ),
      ).toBe(true),
    );
    const pixels = reach.find((pixels) =>
      onGizmo(foot.x + ((tip.x - foot.x) / length) * pixels, foot.y + ((tip.y - foot.y) / length) * pixels),
    );
    const grab = {
      x: foot.x + ((tip.x - foot.x) / length) * (pixels ?? 0),
      y: foot.y + ((tip.y - foot.y) / length) * (pixels ?? 0),
    };
    const to = along(grab, from, new Vector3(0, height, 0));
    // Babylon focuses its canvas on the press, and takes only the first move of a synthetic drag.
    await fireEvent.pointerMove(view, { ...at(grab), buttons: 0 });
    await fireEvent.pointerDown(view, { ...at(grab), buttons: 1 });
    await fireEvent.pointerMove(view, { ...to, buttons: 1 });
    await frame();
    await fireEvent.pointerUp(view, { ...to, buttons: 0 });
  };
  return { canvas, editor, view, scene, bounds, frame, find, pickAt, onGizmo, toScreen, at, along, raise };
};

const onGrid = (value: number) => Math.abs(value * 4 - Math.round(value * 4)) < 0.02;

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

/**
 * A pyramid on a cube: a block, and the Line tool picked. Lines drawn from the block into space make surfaces.
 *
 * Test:
 * 1. Click the middle of the block's top: a line starts there, on the face.
 * 2. Move the pointer straight up: the line turns the y axis's green and holds to the vertical. Click a unit and a
 *    half up: an edge stands on the top, and its upper end is the apex.
 * 3. The line goes on from the apex: click a top corner of the block, then press Escape.
 * 4. Click the apex again, then the next top corner round: the line closes a triangle with the block's own top edge,
 *    and a surface fills it.
 * 5. Do the same to the third corner, and to the fourth, which closes two triangles at once: a pyramid of four flat
 *    sheets stands on the block.
 * 6. The block is as it was, and its top carries no surface of its own. With Select, a click on a sheet selects that
 *    sheet alone.
 * 7. Undo takes back the last line with the two surfaces it closed.
 */
export const Pyramid: Story = { args: { exemplar: 'block', initialTool: 'line', grid: true, snap: true } };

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
 */
export const PyramidTest: Story = {
  args: { exemplar: 'block', initialTool: 'line', grid: true, snap: true },
  play: async ({ canvasElement }) => {
    const { canvas, editor, view, scene, bounds, frame, toScreen, at } = await harness(canvasElement, 'item-c');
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
    const start = bounds('item-c');
    await expect(start).toEqual([-1, 0, -1, 1, 2, 1]);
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
  },
};

/**
 * Lines: open ground with the grid, and the Line tool picked. Drawn lines are SketchUp's: every segment is an edge of
 * its own, and a surface fills each loop the edges close.
 *
 * Test:
 * 1. Click four corners of a rectangle and the first again: four edges, and a surface fills the loop. It is a flat
 *    sheet with thin edges, not a slab, however far the view is zoomed.
 * 2. With Select, click one side and press Delete: the surface goes, and three edges stay. Undo brings both back.
 * 3. With Line, draw a line corner to corner across the rectangle: it becomes two triangular surfaces.
 * 4. Draw a second rectangle against one side of the first, starting and ending on that side's ends: two surfaces
 *    that share the edge between them.
 * 5. With Select, click an edge: that edge alone is selected. Click a surface: that surface alone.
 * 6. Delete a selected surface: it goes and its edges stay, and a line drawn elsewhere does not bring it back. Draw
 *    along one of its edges and it is a surface again.
 * 7. With Move, the gizmo on a selected surface lifts it and its edges; an edge that is not selected stays.
 * 8. With Line, press on the edge of the block's top and drag across it: the face is scored, as before.
 */
export const Lines: Story = { args: { exemplar: 'lines', initialTool: 'line', grid: true, snap: true } };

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
 * Hidden geometry: a block, with a debugging aid in the toolbar.
 *
 * Test:
 * 1. Click the bug in the toolbar: every edge of every triangle of the block is drawn over it, the far side's and the
 *    diagonal across each side included.
 * 2. Double-click the top and press Delete: the top is no longer drawn, and its triangles' edges still are.
 * 3. Click the bug again: the lines go.
 */
export const HiddenGeometry: Story = { args: { exemplar: 'block', grid: true, snap: true } };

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
    await waitFor(() => expect(scene()?.getMeshByName('item-erase-1')?.getTotalIndices()).toBe(30));
    await waitFor(() => expect(lines('erase-1')).toBe(18));
    await expect(lines('c')).toBeUndefined();

    // 3.
    await userEvent.click(canvas.getByTestId('toggle-debug'));
    await waitFor(() => expect(editor.dataset.debug).toBe(''));
    await waitFor(() => expect(lines('erase-1')).toBeUndefined());
  },
};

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
