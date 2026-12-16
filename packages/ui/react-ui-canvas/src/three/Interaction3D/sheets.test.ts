//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene, applyIntent, closesShell } from '@dxos/scene';

import { sheetsGroup, sheetsUngroup } from './sheets.ts';

// An edge stored as the canvas draws one: about its middle.
const segment = (id: string, from: Scene.Vec3, to: Scene.Vec3): Scene.Element3D => {
  const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 };
  const about = (point: Scene.Vec3) => `${point.x - center.x},${point.y - center.y},${point.z - center.z}`;
  return { id, kind: 'edge', center, props: { along: `${about(from)} ${about(to)}` } };
};

// Four sheets from the corners of a square at height 2 up to an apex, beside a cube.
const corners = [
  { x: -1, y: 2, z: -1 },
  { x: 1, y: 2, z: -1 },
  { x: 1, y: 2, z: 1 },
  { x: -1, y: 2, z: 1 },
];
const apex = { x: 0, y: 3.5, z: 0 };
const sides = [0, 1, 2, 3];
const elements: Scene.Element3D[] = [
  { id: 'c', kind: 'cube', center: { x: 0, y: 1, z: 0 } },
  ...sides.map((index) => segment(`r${index}`, corners[index], corners[(index + 1) % 4])),
  ...sides.map((index) => segment(`s${index}`, corners[index], apex)),
  ...sides.map((index): Scene.Element3D => ({
    id: `f${index}`,
    kind: 'face',
    props: { edges: `r${index} s${(index + 1) % 4} s${index}` },
  })),
];
const layout: Scene.LayoutRecord3D = {
  id: 'l',
  dim: '3d',
  elements: Object.fromEntries(elements.map((element) => [element.id, element])),
};
const faces = sides.map((index) => `f${index}`);

describe('sheetsGroup', () => {
  test('sheets that close are made one solid, which is selected', () => {
    expect(sheetsGroup(layout, faces)).toEqual({
      intent: { kind: 'shell', id: 'shell-1', faces },
      select: ['shell-1'],
    });
  });

  test('the edges round the sheets may be selected with them, as select-all takes them', () => {
    const edges = sides.flatMap((index) => [`r${index}`, `s${index}`]);
    expect(sheetsGroup(layout, [...edges, ...faces])?.intent).toEqual({ kind: 'shell', id: 'shell-1', faces });
  });

  test('any other selection is left to Group', () => {
    expect(sheetsGroup(layout, faces.slice(0, 3))).toBeUndefined();
    expect(sheetsGroup(layout, [...faces, 'c'])).toBeUndefined();
    expect(sheetsGroup(layout, ['c'])).toBeUndefined();
    expect(sheetsGroup({ id: 'l', dim: '2d', elements: {} }, faces)).toBeUndefined();
  });
});

describe('sheetsUngroup', () => {
  const made = applyIntent(layout, { kind: 'shell', id: 'shell-1', faces });

  test('a shell goes and its sheets are drawn again and selected', () => {
    const edit = sheetsUngroup(made, 'shell-1');
    expect(edit?.select).toEqual(faces);
    const after = edit && applyIntent(made, edit.intent);
    expect(after?.elements['shell-1']).toBeUndefined();
    expect(Object.values(after?.elements ?? {}).filter((element) => element.hidden)).toEqual([]);
  });

  test('a moved shell leaves its sheets where it moved them', () => {
    const moved = applyIntent(made, { kind: 'move', ids: ['shell-1'], delta: { x: 3, y: 0, z: 0 } });
    const edit = sheetsUngroup(moved, 'shell-1');
    const after = edit && applyIntent(moved, edit.intent);
    expect(after?.elements.s0.center).toEqual({ x: 2.5, y: 2.75, z: -0.5 });
  });

  test('a moved shell leaves an edge a face outside it names where that face has it, and its sheets take a copy', () => {
    const ground: Scene.Element3D[] = [
      segment('g1', corners[0], { x: 0, y: 2, z: -3 }),
      segment('g2', { x: 0, y: 2, z: -3 }, corners[1]),
      { id: 'g', kind: 'face', props: { edges: 'r0 g2 g1' } },
    ];
    const beside = applyIntent(
      {
        ...layout,
        elements: { ...layout.elements, ...Object.fromEntries(ground.map((element) => [element.id, element])) },
      },
      { kind: 'shell', id: 'shell-1', faces },
    );
    const moved = applyIntent(beside, { kind: 'move', ids: ['shell-1'], delta: { x: 3, y: 0, z: 0 } });
    const edit = sheetsUngroup(moved, 'shell-1');
    const after = edit && applyIntent(moved, edit.intent);
    expect(['r0', 'g1', 'g2', 'g'].map((id) => after?.elements[id])).toEqual(
      ['r0', 'g1', 'g2', 'g'].map((id) => moved.elements[id]),
    );
    expect(after?.elements.f0?.props?.edges).toBe('edge-1 s1 s0');
    expect(after?.elements['edge-1']?.center).toEqual({ x: 3, y: 2, z: -1 });
    expect(after?.elements.s0.center).toEqual({ x: 2.5, y: 2.75, z: -0.5 });
    expect(after && closesShell(after.elements, faces)).toBe(true);

    // A shell standing at a fractional place moves the copy and the carried edges by one rounded step, so the
    // sheets still close.
    const shell = beside.elements['shell-1'];
    const nudged = {
      ...beside,
      elements: { ...beside.elements, 'shell-1': { ...shell, center: { x: 3.0004, y: 0, z: 0 } } },
    };
    const nudgedEdit = sheetsUngroup(nudged, 'shell-1');
    const apart = nudgedEdit && applyIntent(nudged, nudgedEdit.intent);
    expect(apart?.elements['edge-1']?.center).toEqual({ x: 3, y: 2, z: -1 });
    expect(apart && closesShell(apart.elements, faces)).toBe(true);
  });

  test('anything else, or a shell that was turned, is not ungrouped here', () => {
    expect(sheetsUngroup(made, 'c')).toBeUndefined();
    expect(sheetsUngroup(made, undefined)).toBeUndefined();
    const turned = applyIntent(made, { kind: 'rotate', ids: ['shell-1'], delta: { x: 0, y: 45, z: 0 } });
    expect(sheetsUngroup(turned, 'shell-1')).toBeUndefined();
  });
});
