//
// Copyright 2026 DXOS.org
//

import { Vector3 } from '@babylonjs/core';
import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useState } from 'react';
import { expect, fireEvent, waitFor } from 'storybook/test';

import { HAND_ICON, SELECT_ICON } from '@dxos/react-ui-canvas';
import * as Button from '@dxos/react-ui/Button';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type LayoutIntent, type Scene, applyIntent } from '@dxos/scene';

import { Scene3DEditor } from '../Scene3DEditor.tsx';
import { type Tool3D } from '../tools.ts';
import { type CityBlock, COVENT_GARDEN } from './covent-garden.ts';
import { harness } from './Scene3DEditorStory.tsx';

/** Metres in one unit of the editor's grid. */
const METRES = 10;

/** How deep, in units, the slab under a footprint reaches below the ground: past the sliver an extrusion adds there. */
const SLAB = 0.1;

/** A building's footprint in the layout's coordinates: east is +x and north +z, so north is up seen from above. */
const ringOf = (footprint: readonly number[]): Scene.Vec3[] =>
  Array.from({ length: footprint.length / 2 }, (_, index) => ({
    x: footprint[index * 2] / METRES,
    y: 0,
    z: footprint[index * 2 + 1] / METRES,
  }));

/**
 * Each building as the solids the model builds a footprint into: a slab under the ground (hidden), its top face pulled
 * up over the footprint's ring by the building's height (hidden), and that less the slab, which leaves the building.
 */
const cityElements = ({ buildings }: CityBlock): Record<string, Scene.Element3D> =>
  Object.fromEntries(
    buildings.flatMap(({ id, footprint, height }) => {
      const ring = ringOf(footprint);
      const xs = ring.map(({ x }) => x);
      const zs = ring.map(({ z }) => z);
      const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const slab: Scene.Element3D = {
        id: `${id}_slab`,
        kind: 'cube',
        center: { x: (minX + maxX) / 2, y: -SLAB / 2, z: (minZ + maxZ) / 2 },
        scale: { x: maxX - minX + SLAB, y: SLAB, z: maxZ - minZ + SLAB },
        hidden: true,
      };
      const raised: Scene.Element3D = {
        id: `${id}_raised`,
        kind: 'solid',
        hidden: true,
        props: {
          op: 'extrude',
          target: slab.id,
          face: { x: 0, y: 1, z: 0 },
          distance: height / METRES,
          profile: ring.map(({ x, y, z }) => `${x},${y},${z}`).join(' '),
        },
      };
      const building: Scene.Element3D = {
        id,
        kind: 'solid',
        props: { op: 'difference', operands: `${raised.id} ${slab.id}` },
      };
      return [slab, raised, building].map((element) => [element.id, element]);
    }),
  );

const CITY: Scene.SceneDocument = {
  scenes: [
    {
      id: 'city',
      dim: '3d',
      layout: 'city',
      camera: { target: { x: 0, y: 0, z: 0 }, yaw: 20, pitch: 50, distance: 30, fov: 0.8, projection: 'perspective' },
    },
  ],
  layouts: [{ id: 'city', dim: '3d', elements: cityElements(COVENT_GARDEN) }],
  models: [],
};

const TOOLS: { tool: Tool3D; icon: string; label: string }[] = [
  { tool: 'select', icon: SELECT_ICON, label: 'Select' },
  { tool: 'orbit', icon: HAND_ICON, label: 'Orbit' },
  { tool: 'extrude', icon: 'ph--arrow-fat-line-up--regular', label: 'Extrude' },
];

/** The block in the editor, with the tools a look round it takes. */
const CityStory = () => {
  const [document, setDocument] = useState(CITY);
  const [selection, setSelection] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool3D>('orbit');
  const [editing, setEditing] = useState<string>();
  const onIntent = useCallback(
    (layout: string, intent: LayoutIntent) =>
      setDocument((current) => ({
        ...current,
        layouts: current.layouts.map((record) => (record.id === layout ? applyIntent(record, intent) : record)),
      })),
    [],
  );
  return (
    <div className='flex flex-col dx-fill'>
      <Toolbar.Root>
        {TOOLS.map((entry) => (
          <Button.Root
            key={entry.label}
            variant={entry.tool === tool ? 'primary' : 'ghost'}
            iconOnly
            icon={entry.icon}
            label={entry.label}
            data-testid={`tool-${entry.label.toLowerCase()}`}
            onClick={() => setTool(entry.tool)}
          />
        ))}
      </Toolbar.Root>
      <Scene3DEditor
        classNames='grow'
        document={document}
        scene='city'
        editing={editing}
        selection={selection}
        tool={tool}
        onSelect={setSelection}
        onIntent={onIntent}
        onEdit={setEditing}
        grid
      />
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-canvas-editor/components/3d/Scene3DEditor/City',
  component: CityStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof CityStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * About 220 m a side of Covent Garden, London, from St Paul's Church to the Royal Opera House, drawn from OpenStreetMap: each building's
 * footprint pulled up to its mapped height, or its storeys at 3.2 m, or 12 m. One unit of the grid is 10 m.
 * Data © OpenStreetMap contributors, ODbL.
 *
 * Test:
 * 1. Every building of the fixture is drawn, and nothing it is built from.
 * 2. The tallest building stands on the ground and reaches its height in units.
 * 3. With Select, a click on the tallest building selects it.
 */
export const CityTest: Story = {
  play: async ({ canvasElement }) => {
    const tallest = COVENT_GARDEN.buildings.reduce((top, building) => (building.height > top.height ? building : top));
    const { canvas, editor, view, scene, bounds, find, pickAt, toScreen, at } = await harness(
      canvasElement,
      `item-${tallest.id}`,
    );

    // 1.
    const ids = new Set(COVENT_GARDEN.buildings.map(({ id }) => `item-${id}`));
    await waitFor(() =>
      expect(scene()?.meshes.filter((mesh) => ids.has(mesh.name) && mesh.isEnabled()).length).toBe(ids.size),
    );
    await expect(scene()?.meshes.filter((mesh) => /^item-.*_(slab|raised)$/.test(mesh.name)).length).toBe(0);

    // 2. A building is drawn as a unit stand-in until Manifold has built its solid.
    await waitFor(() => expect(bounds(`item-${tallest.id}`)?.[1]).toBeCloseTo(0, 2), { timeout: 5_000 });
    await waitFor(() => expect(bounds(`item-${tallest.id}`)?.[4]).toBeCloseTo(tallest.height / METRES, 2), {
      timeout: 5_000,
    });

    // 3. The roof's middle, where the tallest building cannot be hidden behind another; any pixel of it otherwise.
    await fireEvent.click(await canvas.findByTestId('tool-select'));
    const ring = ringOf(tallest.footprint);
    const roof = toScreen(
      new Vector3(
        ring.reduce((sum, { x }) => sum + x, 0) / ring.length,
        tallest.height / METRES,
        ring.reduce((sum, { z }) => sum + z, 0) / ring.length,
      ),
    );
    const pixel =
      pickAt(roof.x, roof.y).name === `item-${tallest.id}`
        ? roof
        : find((x, y) => pickAt(x, y).name === `item-${tallest.id}`);
    await fireEvent.pointerDown(view, { ...at(pixel), buttons: 1 });
    await fireEvent.pointerUp(view, { ...at(pixel), buttons: 0 });
    await waitFor(() => expect(editor.dataset.selection).toBe(tallest.id));
  },
};
