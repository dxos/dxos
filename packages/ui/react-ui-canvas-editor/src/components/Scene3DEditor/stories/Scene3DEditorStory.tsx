//
// Copyright 2026 DXOS.org
//

import { EngineStore, Matrix, Vector3, VertexBuffer } from '@babylonjs/core';
import { type Meta } from '@storybook/react-vite';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, fireEvent, waitFor, within } from 'storybook/test';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { HAND_ICON, type PartSelection, SELECT_ICON, keyAction } from '@dxos/react-ui-canvas';
import { type WorkPlane } from '@dxos/react-ui-canvas/3d';
import { meshObject, parseOBJ } from '@dxos/react-ui-canvas/io';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type LayoutIntent, type Scene, applyIntent, findLayout } from '@dxos/scene';

import { withoutRemoved } from '../../../editor/index.ts';
import { freeIds } from '../erase.ts';
import { Scene3DEditor } from '../Scene3DEditor.tsx';
import { sheetsGroup, sheetsUngroup } from '../sheets.ts';
import { type Tool3D } from '../tools.ts';
import bobObj from './ship-bob.obj?raw';
import challengerObj from './ship-challenger.obj?raw';
import dispatcherObj from './ship-dispatcher.obj?raw';
import omenObj from './ship-omen.obj?raw';
import spitfireObj from './ship-spitfire.obj?raw';
import zenithObj from './ship-zenith.obj?raw';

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

/** Six ships from Quaternius's Ultimate Spaceships pack (CC0), each read as a unit-sized `mesh` object. */
const SHIPS = Object.entries({
  bob: bobObj,
  challenger: challengerObj,
  dispatcher: dispatcherObj,
  omen: omenObj,
  spitfire: spitfireObj,
  zenith: zenithObj,
}).flatMap(([name, text]) => {
  const triangles = parseOBJ(text);
  return triangles ? [meshObject(name, triangles)] : [];
});

/** The six ships in two rows of three over the ground, each three units long: what the editor shows first. */
const SHIP: Scene.SceneDocument = {
  scenes: [
    {
      id: 'ship',
      dim: '3d',
      layout: 'ship',
      camera: { target: { x: 0, y: 0.5, z: 0 }, yaw: 35, pitch: 30, distance: 12, fov: 0.8, projection: 'perspective' },
    },
  ],
  layouts: [
    {
      id: 'ship',
      dim: '3d',
      model: 'ship',
      elements: Object.fromEntries(
        SHIPS.map(({ id }, index) => [
          id,
          {
            id,
            object: id,
            center: { x: (index % 3) * 4 - 4, y: 1, z: Math.floor(index / 3) * 4 - 2 },
            scale: { x: 3, y: 3, z: 3 },
          },
        ]),
      ),
    },
  ],
  models: [
    {
      id: 'ship',
      dim: '3d',
      // A ship stretched along one axis is no longer the ship, so it is only ever sized evenly.
      objects: Object.fromEntries(SHIPS.map((ship) => [ship.id, { ...ship, lockAspect: true }])),
    },
  ],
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

/** A unit cube on the ground between one three units tall and a pyramid four tall: corners a pull or a move can take its length from. */
const TOWER: Scene.SceneDocument = {
  scenes: [
    {
      id: 'tower',
      dim: '3d',
      layout: 'tower',
      camera: { target: { x: 1.5, y: 1, z: 0 }, yaw: 30, pitch: 25, distance: 10, fov: 0.8, projection: 'perspective' },
    },
  ],
  layouts: [
    {
      id: 'tower',
      dim: '3d',
      elements: {
        a: { id: 'a', kind: 'cube', center: { x: 0, y: 0.5, z: 0 } },
        t: { id: 't', kind: 'cube', center: { x: 3, y: 1.5, z: 0 }, scale: { x: 1, y: 3, z: 1 } },
        p: { id: 'p', kind: 'pyramid', center: { x: -2.5, y: 2, z: 0 }, scale: { x: 1, y: 4, z: 1 } },
      },
    },
  ],
  models: [],
};

type StoryProps = {
  exemplar:
    | (typeof EXEMPLARS_3D)[number]
    | 'ship'
    | 'overlap'
    | 'kit'
    | 'flush'
    | 'chamfer'
    | 'block'
    | 'lines'
    | 'tower';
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
export const DefaultStory = ({ exemplar, commitDelay, initialTool = 'select', grid, snap, plane }: StoryProps) => {
  const initial = useMemo(
    () =>
      exemplar === 'ship'
        ? SHIP
        : exemplar === 'overlap'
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
                    : exemplar === 'tower'
                      ? TOWER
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
  // Offered only where the reducer makes the union, which it refuses over sheets and edges.
  const join = useMemo(() => {
    const open = editing ?? scene?.layout;
    const record = open === undefined ? undefined : findLayout(document, open);
    const [id] = freeIds(record?.elements ?? {}, 'union', 1);
    if (open === undefined || !record || id === undefined || selection.length < 2) {
      return undefined;
    }
    const intent: Extract<LayoutIntent, { kind: 'join' }> = { kind: 'join', id, operands: selection };
    return applyIntent(record, intent) === record ? undefined : { layout: open, intent };
  }, [document, editing, scene?.layout, selection]);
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
  // What the document holds, apart from what the editor draws, so a test can wait for a write rather than a preview.
  const committed = findLayout(document, editing ?? scene.layout);
  return (
    <div
      data-elements={Object.keys(committed?.elements ?? {}).join(' ')}
      className='flex flex-col dx-fill'
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          event.shiftKey ? redo() : undo();
        }
        // As the full editor's Group and Ungroup do, where the selection is sheets that close or the solid they make.
        const action = keyAction(event);
        const open = editing ?? scene?.layout;
        const record = open === undefined ? undefined : findLayout(document, open);
        const edit =
          action === 'group'
            ? sheetsGroup(record, selection)
            : action === 'ungroup' && selection.length === 1
              ? sheetsUngroup(record, selection[0])
              : undefined;
        if (open !== undefined && edit) {
          event.preventDefault();
          onIntent(open, edit.intent);
          select([...edit.select]);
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
          variant='ghost'
          iconOnly
          icon='ph--unite--regular'
          label='Join'
          data-testid='action-join'
          disabled={!join}
          onClick={() => {
            // As the editor's Join command does: one union of the selection, selected once it is made.
            if (join) {
              onIntent(join.layout, join.intent);
              select([join.intent.id]);
            }
          }}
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
export const dragGizmo =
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

/** The editor, its canvas and Babylon scene, and probes on them, once the scene has drawn `ready`. */
export const harness = async (canvasElement: HTMLElement, ready: string) => {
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
    const mesh = scene()?.getMeshByName(name);
    // Computed now, since the world bounds otherwise wait for the next render to take a new scale or position.
    mesh?.computeWorldMatrix(true);
    const box = mesh?.getBoundingInfo().boundingBox;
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
  /** How many of a drawn mesh's triangles lie wholly on the world plane `y = height`. */
  const trianglesOn = (name: string, height: number) => {
    const mesh = scene()?.getMeshByName(name);
    mesh?.computeWorldMatrix(true);
    const positions = mesh?.getVerticesData(VertexBuffer.PositionKind);
    if (!mesh || !positions) {
      return 0;
    }
    const world = mesh.getWorldMatrix();
    const indices = mesh.getIndices() ?? [...Array(positions.length / 3).keys()];
    const onPlane = (index: number) =>
      Math.abs(Vector3.TransformCoordinates(Vector3.FromArray(positions, index * 3), world).y - height) < 1e-3;
    let count = 0;
    for (let corner = 0; corner + 2 < indices.length; corner += 3) {
      [0, 1, 2].every((offset) => onPlane(indices[corner + offset])) && count++;
    }
    return count;
  };
  return { canvas, editor, view, scene, bounds, frame, find, pickAt, onGizmo, toScreen, at, along, raise, trianglesOn };
};

export const onGrid = (value: number) => Math.abs(value * 4 - Math.round(value * 4)) < 0.02;

/** What every Scene3DEditor stories file shares: each adds the folder it is filed under as its title. */
export const storyMeta = {
  component: DefaultStory,
  render: (args) => <DefaultStory key={args.exemplar} {...args} />,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
  argTypes: { exemplar: { control: 'select', options: EXEMPLARS_3D } },
  args: { exemplar: 'encapsulated' },
} satisfies Omit<Meta<typeof DefaultStory>, 'title'>;
