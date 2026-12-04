//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test, vi } from 'vitest';

import { type Resolved3D, type Scene, applyIntent, resolveLayout3D } from '@dxos/scene';

import { meshParts } from './parts.ts';
import { checkPierce } from './pierce.ts';
import { faceOutline, ringArea } from './regions.ts';
import { type Elements3D, evaluateSolid, fallbackMesh, solidKey, solidVolume } from './solid.ts';

vi.mock('./pierce.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./pierce.ts')>();
  return { ...actual, checkPierce: vi.fn(actual.checkPierce) };
});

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

  /** The box with the corners named moved by `by`, and what `then` builds over that. */
  const moved = (corners: string, by: Scene.Vec3, then: Resolved3D[] = []) =>
    scene([
      box,
      { id: 'm', kind: 'solid', hidden: then.length > 0, props: { op: 'move', target: 'box', vertices: corners, by } },
      ...then,
    ]);

  /** The flat faces, edges and points a built solid offers. */
  const shapeOf = (record: Elements3D, id: string) => {
    const result = evaluateSolid(record, id, wasm);
    expect(result).toHaveProperty('mesh');
    return 'mesh' in result ? meshParts(result.mesh) : { faces: [], edges: [], points: [] };
  };

  const counts = (record: Elements3D, id: string) => {
    const { faces, edges, points } = shapeOf(record, id);
    return { faces: faces.length, edges: edges.length, points: points.length };
  };

  // The box's edge where its top meets its +x side, which runs along z.
  const EDGE = '1,1,-1 1,1,1';

  test('an edge moved square to its length tilts the two faces on it, and every face stays flat', () => {
    const record = moved(EDGE, { x: 0, y: 1, z: 0 });
    // The section across the edge is the square with a triangle a unit tall on top.
    expect(solidVolume(record, 'm', wasm)).toBeCloseTo(10, 3);
    expect(counts(record, 'm')).toEqual({ faces: 6, edges: 12, points: 8 });
    const top = shapeOf(record, 'm').faces.find(({ normal }) => normal.y > 0.5);
    expect(top?.normal.x).toBeCloseTo(-1 / Math.sqrt(5), 4);
    expect(top?.ring).toHaveLength(4);
  });

  test('an edge moved along its length folds the face at each end of it in two', () => {
    const record = moved(EDGE, { x: 0, y: 1, z: 0.5 });
    expect(solidVolume(record, 'm', wasm)).toBeCloseTo(10, 3);
    // Each end face has one corner out of its plane, so it is two triangles and the fold between them an edge.
    expect(counts(record, 'm')).toEqual({ faces: 8, edges: 14, points: 8 });
    const ends = shapeOf(record, 'm').faces.filter(({ normal }) => Math.abs(normal.z) > 0.5);
    expect(ends.map(({ ring }) => ring.length)).toEqual([3, 3, 3, 3]);
  });

  test('a moved point folds the three faces at it, each along the diagonal its triangles already ran', () => {
    const record = moved('1,1,1', { x: -0.5, y: -0.5, z: -0.5 });
    expect(solidVolume(record, 'm', wasm)).toBeCloseTo(8 - 4 / 3, 3);
    expect(counts(record, 'm')).toEqual({ faces: 9, edges: 15, points: 8 });
    const { faces, points } = shapeOf(record, 'm');
    expect(points.some(({ at }) => Math.hypot(at.x - 0.5, at.y - 0.5, at.z - 0.5) < 1e-4)).toBe(true);
    // The fold is the solid's own triangulation, not a choice: the +x and +z sides keep a triangle in their plane
    // (the fold runs across the corner, a ridge for a corner pushed in), and the +y side keeps none (the fold runs
    // through the corner, a valley).
    const inPlane = (axis: 'x' | 'y' | 'z') => faces.filter(({ normal }) => normal[axis] > 1 - 1e-6).length;
    expect([inPlane('x'), inPlane('y'), inPlane('z')]).toEqual([1, 0, 1]);
  });

  test('a face moved along its normal carries its four corners, as its extrusion would', () => {
    const record = moved('1,1,-1 1,1,1 -1,1,1 -1,1,-1', { x: 0, y: 1, z: 0 });
    expect(solidVolume(record, 'm', wasm)).toBeCloseTo(12, 3);
    expect(counts(record, 'm')).toEqual({ faces: 6, edges: 12, points: 8 });
  });

  test('the corners of a face a cut left move as a box corner does', () => {
    // The corner the top's triangle is pushed through, then the chamfer it leaves moved out along its own normal.
    const record = scene([
      box,
      {
        id: 'cut',
        kind: 'solid',
        hidden: true,
        props: { op: 'extrude', target: 'box', face: { x: 0, y: 1, z: 0 }, distance: -2, profile: '1,1,0 1,1,1 0,1,1' },
      },
      {
        id: 'm',
        kind: 'solid',
        props: { op: 'move', target: 'cut', vertices: '1,1,0 0,1,1 0,-1,1 1,-1,0', by: { x: 0.25, y: 0, z: 0.25 } },
      },
    ]);
    expect(solidVolume(record, 'cut', wasm)).toBeCloseTo(7, 3);
    expect(solidVolume(record, 'm', wasm)).toBeCloseTo(8.5, 3);
    const { points } = shapeOf(record, 'm');
    expect(points.some(({ at }) => Math.hypot(at.x - 1.25, at.y - 1, at.z - 0.25) < 1e-4)).toBe(true);
  });

  test('a corner the target has no vertex at fails the build and names the corner', () => {
    // The corner an earlier step no longer leaves there: the move is not silently skipped.
    expect(evaluateSolid(moved('1,1,-1 1,1,0.9', { x: 0, y: 1, z: 0 }), 'm', wasm)).toMatchObject({
      error: expect.stringContaining('1,1,0.9'),
    });
    expect(evaluateSolid(moved('', { x: 0, y: 1, z: 0 }), 'm', wasm)).toHaveProperty('error');
  });

  test('corners closer together than the reach of a match are told apart', () => {
    // On a 100 long box the reach is 0.05, more than the 0.04 its short edge runs.
    const slab = { ...box, scale: { x: 100, y: 0.04, z: 1 } };
    const record = (corners: string) =>
      scene([
        slab,
        { id: 'm', kind: 'solid', props: { op: 'move', target: 'box', vertices: corners, by: { x: 0, y: 0, z: 0.5 } } },
      ]);
    // The short edge raised half a unit at one end adds a wedge of 100 × 0.5 / 2 × 0.04.
    expect(solidVolume(record('50,-0.02,0.5 50,0.02,0.5'), 'm', wasm)).toBeCloseTo(5, 3);
    // One end of it alone raised carries only that vertex, so less is added.
    const point = solidVolume(record('50,0.02,0.5'), 'm', wasm);
    expect(point).toBeGreaterThan(4);
    expect(point).toBeLessThan(4.9);
  });

  /** The box with its top erased, then whatever `then` builds over that. */
  const opened = (then: Resolved3D[] = [], placed: Partial<Resolved3D> = {}) =>
    scene([
      box,
      {
        id: 'o',
        kind: 'solid',
        hidden: then.length > 0,
        props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 } },
        ...placed,
      },
      ...then,
    ]);

  /**
   * The area of a built solid's surface that is not drawn, by the outward normal of the face it is missing from, each
   * to a thousandth; empty for a solid drawn whole.
   */
  const missing = (record: Elements3D, id: string): Record<string, number> => {
    const result = evaluateSolid(record, id, wasm);
    expect(result).toHaveProperty('mesh');
    if (!('mesh' in result)) {
      return {};
    }
    const areas = ({ positions, indices }: { positions: Float32Array; indices: Uint32Array }) => {
      const at = (vertex: number) => [0, 1, 2].map((axis) => positions[vertex * 3 + axis]);
      const byNormal = new Map<string, number>();
      for (let offset = 0; offset + 2 < indices.length; offset += 3) {
        const [first, second, third] = [0, 1, 2].map((step) => at(indices[offset + step]));
        const [one, two] = [second, third].map((point) => point.map((value, axis) => value - first[axis]));
        // Babylon's winding: the outward normal is the right-hand one reversed.
        const out = [
          two[1] * one[2] - two[2] * one[1],
          two[2] * one[0] - two[0] * one[2],
          two[0] * one[1] - two[1] * one[0],
        ];
        const size = Math.hypot(...out);
        if (size > 0) {
          const normal = out.map((value) => Math.round((value / size) * 1000) / 1000 + 0).join();
          byNormal.set(normal, (byNormal.get(normal) ?? 0) + size / 2);
        }
      }
      return byNormal;
    };
    const closed = areas(result.mesh);
    const drawn = areas(result.mesh.drawn ?? result.mesh);
    return Object.fromEntries(
      [...closed].flatMap(([normal, area]): [string, number][] => {
        const gone = Math.round((area - (drawn.get(normal) ?? 0)) * 1000) / 1000;
        return gone === 0 ? [] : [[normal, gone]];
      }),
    );
  };

  test('an erased whole side is still part of the solid, and is left out of what is drawn of it', () => {
    const record = opened();
    // The solid is closed: the box's volume, its twelve triangles, its six faces.
    expect(solidVolume(record, 'o', wasm)).toBeCloseTo(8, 3);
    const result = evaluateSolid(record, 'o', wasm);
    expect('mesh' in result && result.mesh.indices.length / 3).toBe(12);
    expect(counts(record, 'o')).toEqual({ faces: 6, edges: 12, points: 8 });
    // The top's two triangles are not drawn, and every vertex is still there, so the bounds drawn are the box's.
    expect('mesh' in result && (result.mesh.drawn?.indices.length ?? 0) / 3).toBe(10);
    expect('mesh' in result && result.mesh.drawn?.positions).toEqual('mesh' in result && result.mesh.positions);
    expect(missing(record, 'o')).toEqual({ '0,1,0': 4 });
    // A box nothing is erased from is drawn as it is built.
    const whole = evaluateSolid(
      scene([box, { id: 'u', kind: 'solid', props: { op: 'union', operands: 'box' } }]),
      'u',
      wasm,
    );
    expect('mesh' in whole && whole.mesh.drawn).toBeUndefined();
    expect(
      evaluateSolid(scene([box, { id: 'o', kind: 'solid', props: { op: 'erase', target: 'box' } }]), 'o', wasm),
    ).toHaveProperty('error');
  });

  test('an erased whole side narrower than the default weld keeps its corners, and is left out of what is drawn', () => {
    const sliver = { ...box, scale: { x: 0.00005, y: 2, z: 2 } };
    const record = scene([
      sliver,
      { id: 'o', kind: 'solid', props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 } } },
    ]);
    const result = evaluateSolid(record, 'o', wasm);
    expect('mesh' in result && result.mesh.indices.length / 3).toBe(12);
    expect('mesh' in result && (result.mesh.drawn?.indices.length ?? 0) / 3).toBe(10);
  });

  test('an erased region is cut out of the face along its ring, and the rest of the face is drawn', () => {
    // The top's corner triangle, as a line scored across the top cuts it off: the box's top is two triangles, neither
    // of which is the corner, so the top is drawn as new triangles round the opening.
    const record = scene([
      box,
      {
        id: 'o',
        kind: 'solid',
        props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 }, profile: '1,1,0 1,1,1 0,1,1' },
      },
    ]);
    expect(missing(record, 'o')).toEqual({ '0,1,0': 0.5 });
    expect(solidVolume(record, 'o', wasm)).toBeCloseTo(8, 3);
    expect(counts(record, 'o')).toEqual({ faces: 6, edges: 12, points: 8 });
    // A ring on another plane, or clear of the face, names nothing: the solid is drawn whole.
    const off = (profile: string) =>
      evaluateSolid(
        scene([
          box,
          { id: 'o', kind: 'solid', props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 }, profile } },
        ]),
        'o',
        wasm,
      );
    const [below, beside] = [off('1,0.5,0 1,0.5,1 0,0.5,1'), off('3,1,0 3,1,1 2,1,1')];
    expect('mesh' in below && below.mesh.drawn).toBeUndefined();
    expect('mesh' in beside && beside.mesh.drawn).toBeUndefined();
  });

  test('a face erased under an extrusion or a move of other parts is still erased', () => {
    const side = {
      id: 'e',
      kind: 'solid',
      props: { op: 'extrude', target: 'o', face: { x: 1, y: 0, z: 0 }, distance: 1 },
    };
    // The top is a unit longer, and all of it is open.
    expect(missing(opened([side]), 'e')).toEqual({ '0,1,0': 6 });
    expect(solidVolume(opened([side]), 'e', wasm)).toBeCloseTo(12, 3);
    // A second face erased over the first: both are.
    const more = { id: 'p', kind: 'solid', props: { op: 'erase', target: 'o', face: { x: 1, y: 0, z: 0 } } };
    expect(missing(opened([more]), 'p')).toEqual({ '0,1,0': 4, '1,0,0': 4 });
    // The erased top itself extruded is the top still, further up.
    const up = {
      id: 'e',
      kind: 'solid',
      props: { op: 'extrude', target: 'o', face: { x: 0, y: 1, z: 0 }, distance: 1 },
    };
    expect(missing(opened([up]), 'e')).toEqual({ '0,1,0': 4 });
  });

  test('an erased face stands where its solid does when another solid builds from it', () => {
    const back = {
      id: 'e',
      kind: 'solid',
      props: { op: 'extrude', target: 'o', face: { x: 0, y: 0, z: -1 }, distance: 1 },
    };
    const record = (placed: Partial<Resolved3D>) => opened([back], placed);
    // Moved: the top is the top still, a unit longer for the extrusion.
    expect(missing(record({ center: { x: 5, y: 0, z: 0 } }), 'e')).toEqual({ '0,1,0': 6 });
    // Turned a quarter about z, the top faces -x.
    expect(missing(record({ rotation: { x: 0, y: 0, z: 90 } }), 'e')).toEqual({ '-1,0,0': 6 });
    // Turned about x and then y, as the solid is built: the top faces +z, then +x.
    expect(missing(record({ rotation: { x: 90, y: 90, z: 0 } }), 'e')).toEqual({ '1,0,0': 6 });
    // Stretched along y, the top is the top still.
    expect(missing(record({ scale: { x: 1, y: 3, z: 1 } }), 'e')).toEqual({ '0,1,0': 6 });
    // An erased region is carried the same way: the corner of the top, with the solid moved and turned.
    const corner = scene([
      box,
      {
        id: 'o',
        kind: 'solid',
        hidden: true,
        props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 }, profile: '1,1,0 1,1,1 0,1,1' },
        center: { x: 5, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 90 },
      },
      back,
    ]);
    expect(missing(corner, 'e')).toEqual({ '-1,0,0': 0.5 });
  });

  test('an erased face a later move took out of its plane is drawn again, with no error', () => {
    const tilt = {
      id: 'm',
      kind: 'solid',
      props: { op: 'move', target: 'o', vertices: EDGE, by: { x: 0, y: 1, z: 0 } },
    };
    const result = evaluateSolid(opened([tilt]), 'm', wasm);
    expect('mesh' in result && result.mesh.indices.length / 3).toBe(12);
    expect('mesh' in result && result.mesh.drawn).toBeUndefined();
  });

  test("an erased side a later move takes below another body's is not handed on to that body", () => {
    // Two blocks side by side, the right one's top higher; the top erased is the right one's.
    const high = { id: 'high', kind: 'cube', center: { x: 5, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 }, hidden: true };
    const record = scene([
      box,
      high,
      { id: 'u', kind: 'solid', hidden: true, props: { op: 'union', operands: 'box high' } },
      { id: 'o', kind: 'solid', hidden: true, props: { op: 'erase', target: 'u', face: { x: 0, y: 1, z: 0 } } },
      {
        id: 'm',
        kind: 'solid',
        props: { op: 'move', target: 'o', vertices: '4,2,-1 6,2,-1 6,2,1 4,2,1', by: { x: 0, y: -1.5, z: 0 } },
      },
    ]);
    expect(missing(record, 'o')).toEqual({ '0,1,0': 4 });
    // Lowered below the left block's top, it is drawn again, and the left block's top was never erased.
    expect(missing(record, 'm')).toEqual({});
  });

  test("an erased side is the face it was, not another body's face a later move raises to its plane", () => {
    // The right block's top erased at y=2, then the left block's top raised from y=1 to y=2.
    const high = { id: 'high', kind: 'cube', center: { x: 5, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 }, hidden: true };
    const record = scene([
      box,
      high,
      { id: 'u', kind: 'solid', hidden: true, props: { op: 'union', operands: 'box high' } },
      { id: 'o', kind: 'solid', hidden: true, props: { op: 'erase', target: 'u', face: { x: 0, y: 1, z: 0 } } },
      {
        id: 'm',
        kind: 'solid',
        props: { op: 'move', target: 'o', vertices: '-1,1,-1 1,1,-1 1,1,1 -1,1,1', by: { x: 0, y: 1, z: 0 } },
      },
    ]);
    expect(missing(record, 'm')).toEqual({ '0,1,0': 4 });
  });

  test('regions erased one after another from one face are all cut out of it', () => {
    const strip = (from: number, to: number) => `${from},1,-1 ${to},1,-1 ${to},1,1 ${from},1,1`;
    const erase = (id: string, target: string, profile?: string) => ({
      id,
      kind: 'solid',
      hidden: true,
      props: { op: 'erase', target, face: { x: 0, y: 1, z: 0 }, ...(profile ? { profile } : {}) },
    });
    // Two strips of three scored across the top, each 1 square.
    const strips = scene([box, erase('first', 'box', strip(-1, -0.5)), erase('second', 'first', strip(-0.5, 0))]);
    expect(missing(strips, 'second')).toEqual({ '0,1,0': 2 });
    // A region, then the whole side it was cut from: none of the side is drawn.
    const whole = scene([box, erase('first', 'box', strip(-1, -0.5)), erase('second', 'first')]);
    expect(missing(whole, 'second')).toEqual({ '0,1,0': 4 });
  });

  test('a union or a difference of an erased solid is closed', () => {
    const joined = { id: 'u', kind: 'solid', props: { op: 'union', operands: 'o' } };
    expect(missing(opened([joined]), 'u')).toEqual({});
    const less = { id: 'd', kind: 'solid', props: { op: 'difference', operands: 'o hole' } };
    expect(missing(scene([...Object.values(opened([less])), hole]), 'd')).toEqual({});
  });

  test('a move that turns the solid inside out is refused', () => {
    expect(evaluateSolid(moved(EDGE, { x: -3, y: -3, z: 0 }), 'm', wasm)).toMatchObject({
      error: expect.stringContaining('through'),
    });
  });

  test('a move that pushes a part of the solid through another is refused, though its volume stays positive', () => {
    // The top edge lowered past the bottom: the top crosses the bottom, and the section is a bow tie of area 1.
    expect(evaluateSolid(moved(EDGE, { x: 0, y: -3, z: 0 }), 'm', wasm)).toMatchObject({
      error: expect.stringContaining('through'),
    });
    // Lowered to just above the bottom it is a thin wedge, which is sound.
    expect(solidVolume(moved(EDGE, { x: 0, y: -1.9, z: 0 }), 'm', wasm)).toBeCloseTo(4.2, 3);
    // A corner pushed out through the far side of the box.
    expect(evaluateSolid(moved('1,1,1', { x: -2.5, y: 0, z: 0 }), 'm', wasm)).toMatchObject({
      error: expect.stringContaining('through'),
    });
  });

  test('a move whose check for crossings gives up is refused as unchecked, not as a crossing', () => {
    vi.mocked(checkPierce).mockReturnValueOnce('unchecked');
    const result = evaluateSolid(moved('1,1,-1 1,1,1 -1,1,1 -1,1,-1', { x: 0, y: 1, z: 0 }), 'm', wasm);
    expect(result).toMatchObject({ error: expect.stringContaining('too many faces to check') });
    expect(result).not.toMatchObject({ error: expect.stringContaining('through') });
  });

  test('extruding the face a moved edge tilted adds a prism, so the solid has more points than before', () => {
    const tilted = moved(EDGE, { x: 0, y: 1, z: 0 });
    const top = shapeOf(tilted, 'm').faces.find(({ normal }) => normal.y > 0.5);
    expect(top).toBeDefined();
    const profile = (top?.ring ?? []).map(({ x, y, z }) => `${x},${y},${z}`).join(' ');
    const record = moved(EDGE, { x: 0, y: 1, z: 0 }, [
      {
        id: 'pulled',
        kind: 'solid',
        props: { op: 'extrude', target: 'm', face: top?.normal ?? { x: 0, y: 1, z: 0 }, distance: 0.5, profile },
      },
    ]);
    // The prism over the tilted face: its four far corners are new, and its walls at the two ends lie in the end faces.
    expect(solidVolume(record, 'pulled', wasm)).toBeCloseTo(10 + 2 * Math.sqrt(5) * 0.5, 2);
    expect(counts(tilted, 'm').points).toBe(8);
    const pulled = shapeOf(record, 'pulled');
    // The box's eight corners and the prism's four, with no corner of the lip the join leaves counted among them.
    expect(pulled.points).toHaveLength(12);
    // The far end of the prism, half a unit out along the tilted face's normal from each of its corners.
    for (const corner of top?.ring ?? []) {
      const far = { x: corner.x - 0.5 / Math.sqrt(5), y: corner.y + 1 / Math.sqrt(5), z: corner.z };
      expect(pulled.points.some(({ at }) => Math.hypot(at.x - far.x, at.y - far.y, at.z - far.z) < 1e-3)).toBe(true);
    }
  });

  test('a solid moved and then extruded offers every face, the walls the prism stands beside included', () => {
    // An edge lowered, then the tilted top pulled out: the prism's wall on the far side leans out of line with the
    // side under it, and the join leaves a lip there as thin as the prism reaches into the solid.
    for (const drop of [-0.5, -1]) {
      const length = Math.hypot(1, drop / 2);
      const record = moved(EDGE, { x: 0, y: drop, z: 0 }, [
        {
          id: 'pulled',
          kind: 'solid',
          props: {
            op: 'extrude',
            target: 'm',
            face: { x: -drop / 2 / length, y: 1 / length, z: 0 },
            distance: 1,
            profile: `1,${1 + drop},-1 1,${1 + drop},1 -1,1,1 -1,1,-1`,
          },
        },
      ]);
      // The bottom, the two sides the edge ran between and the two it ended on, the top, and the prism's two walls
      // that lean; its other two lie in the sides the edge ended on.
      expect(counts(record, 'pulled')).toEqual({ faces: 8, edges: 18, points: 12 });
      const result = evaluateSolid(record, 'pulled', wasm);
      const mesh = 'mesh' in result ? result.mesh : undefined;
      expect(mesh).toBeDefined();
      // The side under the far wall, and that wall, are each found from a point on them.
      const side = mesh && faceOutline(mesh, { x: -1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 });
      expect(side).toHaveLength(4);
      const lean = { x: -1 / length, y: -drop / 2 / length, z: 0 };
      const wall = mesh && faceOutline(mesh, lean, { x: -1 + lean.y * 0.5, y: 1 - lean.x * 0.5, z: 0 });
      expect(wall).toHaveLength(4);
    }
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

describe('shell', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  // An edge stored as the canvas draws one: about its middle.
  const segment = (id: string, from: Scene.Vec3, to: Scene.Vec3): Resolved3D => {
    const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 };
    const about = (point: Scene.Vec3) => `${point.x - center.x},${point.y - center.y},${point.z - center.z}`;
    return { id, kind: 'edge', center, props: { along: `${about(from)} ${about(to)}` }, hidden: true };
  };
  // Four sheets from the corners of a square at height 2 up to an apex, leaving the square open.
  const corners = [
    { x: -1, y: 2, z: -1 },
    { x: 1, y: 2, z: -1 },
    { x: 1, y: 2, z: 1 },
    { x: -1, y: 2, z: 1 },
  ];
  const apex = { x: 0, y: 3.5, z: 0 };
  const sheets = [0, 1, 2, 3];
  const pyramid = (faces: readonly number[]): Elements3D =>
    scene([
      ...sheets.map((index) => segment(`r${index}`, corners[index], corners[(index + 1) % 4])),
      ...sheets.map((index) => segment(`s${index}`, corners[index], apex)),
      ...sheets.map((index): Resolved3D => ({
        id: `f${index}`,
        kind: 'face',
        props: { edges: `r${index} s${(index + 1) % 4} s${index}` },
        hidden: true,
      })),
      { id: 'p', kind: 'solid', props: { op: 'shell', operands: faces.map((index) => `f${index}`).join(' ') } },
    ]);

  test('four sheets over a square rim are a closed pyramid, capped flat across the rim', () => {
    const record = pyramid(sheets);
    expect(solidVolume(record, 'p', wasm)).toBeCloseTo((4 * 1.5) / 3, 6);
    const result = evaluateSolid(record, 'p', wasm);
    if (!('mesh' in result)) {
      throw new Error(result.error);
    }
    const { positions } = result.mesh;
    const axis = (offset: number) => positions.filter((_, index) => index % 3 === offset);
    expect([Math.min(...axis(0)), Math.min(...axis(1)), Math.max(...axis(1)), Math.max(...axis(2))]).toEqual([
      -1, 2, 3.5, 1,
    ]);
  });

  test('a shell joins a cube it stands on as any solid does', () => {
    const record: Elements3D = {
      ...pyramid(sheets),
      c: { id: 'c', kind: 'cube', center: { x: 0, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 }, hidden: true },
      u: { id: 'u', kind: 'solid', props: { op: 'union', operands: 'c p' } },
    };
    expect(solidVolume(record, 'u', wasm)).toBeCloseTo(8 + 2, 6);
  });

  test('sheets that do not close are an error, and draw as the sheets they are', () => {
    // Three sheets leave a rim that climbs to the apex, which no flat cap closes.
    expect(evaluateSolid(pyramid([0, 1, 2]), 'p', wasm)).toMatchObject({
      error: expect.stringContaining('not flat'),
    });
    // Two sheets apart leave two rims.
    expect(evaluateSolid(pyramid([0, 2]), 'p', wasm)).toMatchObject({
      error: expect.stringContaining('more than one rim'),
    });
    expect(fallbackMesh(pyramid([0, 2]), 'p', wasm)?.positions.length).toBe(2 * 6 * 3);
  });

  /** A tetrahedron's six edges and four faces, each face's edges named in the order its corners run. */
  const tetrahedron = (prefix: string, points: readonly Scene.Vec3[]): Resolved3D[] => {
    const sides = [
      [0, 1],
      [1, 2],
      [2, 0],
      [0, 3],
      [1, 3],
      [2, 3],
    ];
    const faces = [
      [0, 1, 2],
      [0, 4, 3],
      [1, 5, 4],
      [2, 3, 5],
    ];
    return [
      ...sides.map(([from, to], index) => segment(`${prefix}e${index}`, points[from], points[to])),
      ...faces.map((edges, index): Resolved3D => ({
        id: `${prefix}f${index}`,
        kind: 'face',
        props: { edges: edges.map((edge) => `${prefix}e${edge}`).join(' ') },
        hidden: true,
      })),
    ];
  };
  const SMALL = [
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 0, y: 0, z: 2 },
    { x: 0.5, y: 1, z: 0.5 },
  ];
  const shellOf = (...parts: Resolved3D[][]): Elements3D =>
    scene([
      ...parts.flat(),
      {
        id: 'p',
        kind: 'solid',
        props: {
          op: 'shell',
          operands: parts
            .flat()
            .filter(({ kind }) => kind === 'face')
            .map(({ id }) => id)
            .join(' '),
        },
      },
    ]);

  test('a shell of a tetrahedron and its mirror image apart bounds both, though their faces run opposite ways', () => {
    const mirrored = SMALL.map(({ x, y, z }) => ({ x: -x - 5, y, z }));
    expect(solidVolume(shellOf(tetrahedron('a', SMALL), tetrahedron('b', mirrored)), 'p', wasm)).toBeCloseTo(4 / 3, 6);
  });

  test('a shell of a tetrahedron inside a larger one is the larger one less the smaller, a cavity', () => {
    const middle = { x: 0.625, y: 0.25, z: 0.625 };
    const large = SMALL.map(({ x, y, z }) => ({
      x: middle.x + 4 * (x - middle.x),
      y: middle.y + 4 * (y - middle.y),
      z: middle.z + 4 * (z - middle.z),
    }));
    expect(solidVolume(shellOf(tetrahedron('a', large), tetrahedron('b', SMALL)), 'p', wasm)).toBeCloseTo(
      (64 - 1) * (2 / 3),
      6,
    );
  });

  test("a shell's key follows its faces' edges, so moving one rebuilds it", () => {
    const record = pyramid(sheets);
    const moved = { ...record, s0: { ...record.s0, center: { x: 0, y: 9, z: 0 } } };
    expect(solidKey(moved, 'p')).not.toBe(solidKey(record, 'p'));
  });
});
