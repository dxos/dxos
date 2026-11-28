//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test } from 'vitest';

import { type Resolved3D, type Scene, applyIntent, resolveLayout3D } from '@dxos/scene';

import { faceOutline, ringArea } from './regions.ts';
import { type Elements3D, evaluateSolid, solidKey, solidVolume } from './solid.ts';

const scene = (elements: Resolved3D[]): Elements3D =>
  Object.fromEntries(elements.map((element) => [element.id, element]));

const box: Resolved3D = {
  id: 'box',
  kind: 'cube',
  center: { x: 0, y: 0, z: 0 },
  scale: { x: 2, y: 2, z: 2 },
  hidden: true,
};
const hole: Resolved3D = {
  id: 'hole',
  kind: 'cylinder',
  center: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 3, z: 1 },
  hidden: true,
};

describe('evaluateSolid', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  test('difference has less volume than its first operand', () => {
    const record = scene([box, hole, { id: 'diff', kind: 'solid', props: { op: 'difference', operands: 'box hole' } }]);
    const volume = solidVolume(record, 'diff', wasm);
    expect(volume).toBeGreaterThan(0);
    expect(volume).toBeLessThan(8);
    expect(volume).toBeCloseTo(8 - Math.PI * 0.25 * 2, 1);
  });

  test('a difference of several tools is the first operand less each of them', () => {
    // A unit cube on the box's corner, clear of the hole: an eighth of it is inside the box.
    const chip: Resolved3D = { id: 'chip', kind: 'cube', center: { x: 1, y: 1, z: 1 }, hidden: true };
    const record = scene([
      box,
      hole,
      chip,
      { id: 'diff', kind: 'solid', props: { op: 'difference', operands: 'box hole chip' } },
    ]);
    expect(solidVolume(record, 'diff', wasm)).toBeCloseTo(8 - Math.PI * 0.25 * 2 - 0.125, 1);
  });

  test('extruding +y by 0.5 adds width × depth × 0.5 of volume', () => {
    const record = scene([
      box,
      { id: 'top', kind: 'solid', props: { op: 'extrude', target: 'box', face: { x: 0, y: 1, z: 0 }, distance: 0.5 } },
    ]);
    expect(solidVolume(record, 'top', wasm)).toBeCloseTo(8 + 2 * 2 * 0.5, 3);
  });

  const UP = { x: 0, y: 1, z: 0 };

  /** The box with a region of its top face, bounded by `profile`, pushed or pulled by `distance`. */
  const region = (profile: string, distance: number) =>
    scene([box, { id: 'cut', kind: 'solid', props: { op: 'extrude', target: 'box', face: UP, distance, profile } }]);

  test('a region of a face pushed in is cut from the solid, and pulled out is added to it', () => {
    // The corner triangle between the middles of two adjacent edges of the top face: half a unit square.
    const corner = '1,1,0 1,1,1 0,1,1';
    expect(solidVolume(region(corner, -2), 'cut', wasm)).toBeCloseTo(8 - 0.5 * 2, 3);
    expect(solidVolume(region(corner, -0.5), 'cut', wasm)).toBeCloseTo(8 - 0.5 * 0.5, 3);
    expect(solidVolume(region(corner, 1), 'cut', wasm)).toBeCloseTo(8 + 0.5 * 1, 3);
    expect(solidVolume(region(corner, 0), 'cut', wasm)).toBeCloseTo(8, 3);
  });

  test('a profile given clockwise builds the same solid', () => {
    const corner = '0,1,1 1,1,1 1,1,0';
    expect(solidVolume(region(corner, -2), 'cut', wasm)).toBeCloseTo(7, 3);
    expect(solidVolume(region(corner, -0.5), 'cut', wasm)).toBeCloseTo(7.75, 3);
    expect(solidVolume(region(corner, 1), 'cut', wasm)).toBeCloseTo(8.5, 3);
  });

  test('a region on a face that no world axis is normal to is cut along that face', () => {
    // The box turned 45° about z: its +x face now faces along (1,1,0), and the profile is that face's corner triangle.
    const turned: Resolved3D = { ...box, rotation: { x: 0, y: 0, z: 45 } };
    const side = Math.SQRT1_2;
    const record = (distance: number) =>
      scene([
        turned,
        {
          id: 'cut',
          kind: 'solid',
          props: {
            op: 'extrude',
            target: 'box',
            face: { x: 1, y: 1, z: 0 },
            distance,
            profile: `${side},${side},1 0,${2 * side},1 0,${2 * side},0`,
          },
        },
      ]);
    expect(solidVolume(record(-2), 'cut', wasm)).toBeCloseTo(7, 3);
    expect(solidVolume(record(1), 'cut', wasm)).toBeCloseTo(8.5, 3);
  });

  test('a profile of fewer than three points, or one that is not all points, extrudes the whole face', () => {
    expect(solidVolume(region('1,1,0 1,1,1', 0.5), 'cut', wasm)).toBeCloseTo(8 + 2 * 2 * 0.5, 3);
    expect(solidVolume(region('1,1,0 1,1,1 0,1', 0.5), 'cut', wasm)).toBeCloseTo(8 + 2 * 2 * 0.5, 3);
    expect(solidVolume(region('1,1,0 1,1,1 0,,1', 0.5), 'cut', wasm)).toBeCloseTo(8 + 2 * 2 * 0.5, 3);
  });

  test("a solid's key follows its profile, so a reshaped region is rebuilt", () => {
    expect(solidKey(region('1,1,0 1,1,1 0,1,1', -2), 'cut')).not.toBe(
      solidKey(region('1,1,0 1,1,1 0.5,1,1', -2), 'cut'),
    );
  });

  test("a built solid's face has an outline, which a pushed region is cut out of", () => {
    const whole = evaluateSolid(
      scene([box, { id: 'cut', kind: 'solid', props: { op: 'union', operands: 'box' } }]),
      'cut',
      wasm,
    );
    const outline = 'mesh' in whole ? faceOutline(whole.mesh, UP, UP) : undefined;
    expect(outline).toHaveLength(4);
    expect(ringArea(outline ?? [], UP)).toBeCloseTo(4, 3);

    const cut = evaluateSolid(region('1,1,0 1,1,1 0,1,1', -0.5), 'cut', wasm);
    const rest = 'mesh' in cut ? faceOutline(cut.mesh, UP, UP) : undefined;
    expect(rest).toHaveLength(5);
    expect(ringArea(rest ?? [], UP)).toBeCloseTo(3.5, 3);
    // The floor of the cut is the triangle, half a unit down.
    const floor = 'mesh' in cut ? faceOutline(cut.mesh, UP, { x: 0.8, y: 0.5, z: 0.8 }) : undefined;
    expect(floor).toHaveLength(3);
    expect(ringArea(floor ?? [], UP)).toBeCloseTo(0.5, 3);
  });

  test('a solid that was moved, turned or resized is built as it stands when another solid builds from it', () => {
    const top = { op: 'extrude', target: 'box', face: UP, distance: 0.5 };
    const record = (placed: Partial<Resolved3D>) =>
      scene([
        box,
        { id: 'top', kind: 'solid', hidden: true, props: top, ...placed },
        {
          id: 'again',
          kind: 'solid',
          props: { op: 'extrude', target: 'top', face: { x: 1, y: 0, z: 0 }, distance: 1 },
        },
      ]);
    const extent = (placed: Partial<Resolved3D>) => {
      const built = evaluateSolid(record(placed), 'again', wasm);
      const xs = 'mesh' in built ? [...built.mesh.positions].filter((_, index) => index % 3 === 0) : [];
      const ys = 'mesh' in built ? [...built.mesh.positions].filter((_, index) => index % 3 === 1) : [];
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    };
    expect(extent({})).toEqual([-1, 2, -1, 1.5]);
    expect(extent({ center: { x: 5, y: 0, z: 0 } })).toEqual([4, 7, -1, 1.5]);
    expect(extent({ scale: { x: 1, y: 2, z: 1 } })).toEqual([-1, 2, -2, 3]);
    // Turned a quarter about z, its top faces -x and its +x side is what was its bottom.
    const turned = extent({ rotation: { x: 0, y: 0, z: 90 } }).map((value) => Math.round(value * 1000) / 1000 + 0);
    expect(turned).toEqual([-1.5, 2, -1, 1]);
    // The solid drawn is placed by its own item, so its own place is not built into it.
    const moved = evaluateSolid(record({ center: { x: 5, y: 0, z: 0 } }), 'top', wasm);
    expect('mesh' in moved && Math.max(...moved.mesh.positions)).toBe(1.5);
  });

  test('a region pushed as deep as the solid goes cuts through it, leaving no skin on the far side', () => {
    const cut = evaluateSolid(region('1,1,0 1,1,1 0,1,1', -2), 'cut', wasm);
    // The bottom face has lost the corner too: a pentagon, as the top is.
    const bottom = 'mesh' in cut ? faceOutline(cut.mesh, { x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }) : undefined;
    expect(bottom).toHaveLength(5);
    expect(ringArea(bottom ?? [], { x: 0, y: -1, z: 0 })).toBeCloseTo(3.5, 3);
    // The cut left a flat face of its own, facing along the diagonal: the chamfer, 2 tall and √2 wide.
    const diagonal = { x: 1, y: 0, z: 1 };
    const chamfer = 'mesh' in cut ? faceOutline(cut.mesh, diagonal, { x: 0.5, y: 0, z: 0.5 }) : undefined;
    expect(chamfer).toHaveLength(4);
    expect(ringArea(chamfer ?? [], diagonal)).toBeCloseTo(2 * Math.SQRT2, 3);
  });

  test('a missing operand returns an error', () => {
    const record = scene([box, { id: 'diff', kind: 'solid', props: { op: 'difference', operands: 'box missing' } }]);
    expect(evaluateSolid(record, 'diff', wasm)).toMatchObject({ error: expect.stringContaining('missing') });
  });

  test('a solid returns triangles', () => {
    const record = scene([box, hole, { id: 'diff', kind: 'solid', props: { op: 'difference', operands: 'box hole' } }]);
    const result = evaluateSolid(record, 'diff', wasm);
    expect('mesh' in result && result.mesh.indices.length % 3).toBe(0);
    expect('mesh' in result && result.mesh.positions.length).toBeGreaterThan(0);
  });
});

describe('evaluateSolid failures', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  test('a difference that removes everything is an error, not an empty mesh', () => {
    const record = scene([
      box,
      { ...box, id: 'big', scale: { x: 4, y: 4, z: 4 } },
      { id: 'diff', kind: 'solid', props: { op: 'difference', operands: 'box big' } },
    ]);
    expect(evaluateSolid(record, 'diff', wasm)).toMatchObject({ error: expect.stringContaining('empty') });
  });

  test('an operand of scale 0 is an error', () => {
    const record = scene([
      { ...box, scale: { x: 0, y: 0, z: 0 } },
      { id: 'u', kind: 'solid', props: { op: 'union', operands: 'box' } },
    ]);
    expect('error' in evaluateSolid(record, 'u', wasm)).toBe(true);
  });

  test('a solid over an element that places a library object evaluates that object, and follows edits to it', () => {
    const document = (scale: number): Scene.SceneDocument => {
      const layout: Scene.LayoutRecord3D = {
        id: 'l',
        dim: '3d',
        model: 'm',
        elements: {
          p: { id: 'p', object: 'part', center: { x: 0, y: 0, z: 0 } },
          q: { id: 'q', kind: 'cube', center: { x: 5, y: 0, z: 0 } },
        },
      };
      return {
        scenes: [],
        models: [
          {
            id: 'm',
            dim: '3d',
            objects: { part: { id: 'part', kind: 'cube', scale: { x: scale, y: scale, z: scale } } },
          },
        ],
        layouts: [applyIntent(layout, { kind: 'join', id: 'u', operands: ['p', 'q'] })],
      };
    };
    const volume = (doc: Scene.SceneDocument) => {
      const [layout] = doc.layouts;
      return layout.dim === '3d' ? solidVolume(resolveLayout3D(doc, layout), 'u', wasm) : Number.NaN;
    };
    expect(volume(document(2))).toBeCloseTo(8 + 1, 3);
    expect(volume(document(3))).toBeCloseTo(27 + 1, 3);
  });
});
