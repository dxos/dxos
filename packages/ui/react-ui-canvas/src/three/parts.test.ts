//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Scene } from '@dxos/scene';

import { meshParts } from './parts.ts';
import { type MeshData } from './renderer.ts';

const AXES = ['x', 'y', 'z'] as const;

/**
 * A box between `min` and `max`, in Babylon's winding (clockwise seen from outside), each side with corners of its own
 * and cut into `divisions` strips, so its edges carry vertices on a straight run.
 */
const boxMesh = (min: Scene.Vec3, max: Scene.Vec3, divisions = 1): MeshData => {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [out, across, up] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ]) {
    for (const sign of [-1, 1]) {
      for (let strip = 0; strip < divisions; strip++) {
        const [low, high] = [strip / divisions, (strip + 1) / divisions];
        // Counter-clockwise seen from outside, so the triangles below run clockwise.
        const quad =
          sign > 0
            ? [
                [low, 0],
                [high, 0],
                [high, 1],
                [low, 1],
              ]
            : [
                [low, 0],
                [low, 1],
                [high, 1],
                [high, 0],
              ];
        const base = positions.length / 3;
        for (const [first, second] of quad) {
          const point = { x: 0, y: 0, z: 0 };
          point[AXES[out]] = sign > 0 ? max[AXES[out]] : min[AXES[out]];
          point[AXES[across]] = min[AXES[across]] + (max[AXES[across]] - min[AXES[across]]) * first;
          point[AXES[up]] = min[AXES[up]] + (max[AXES[up]] - min[AXES[up]]) * second;
          positions.push(point.x, point.y, point.z);
        }
        indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
      }
    }
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};

/** A prism of `sides` sides about the y axis, from y = 0 to 1, its ends fans about their middles. */
const prismMesh = (sides: number): MeshData => {
  const positions: number[] = [];
  const indices: number[] = [];
  const rim = (index: number, y: number): Scene.Vec3 => {
    const angle = (2 * Math.PI * index) / sides;
    return { x: Math.cos(angle), y, z: Math.sin(angle) };
  };
  // Each triangle's corners are given counter-clockwise seen from outside and stored clockwise, as Babylon winds them.
  const triangle = (first: Scene.Vec3, second: Scene.Vec3, third: Scene.Vec3) => {
    const base = positions.length / 3;
    for (const { x, y, z } of [first, third, second]) {
      positions.push(x, y, z);
    }
    indices.push(base, base + 1, base + 2);
  };
  for (let index = 0; index < sides; index++) {
    const [low, next] = [rim(index, 0), rim(index + 1, 0)];
    const [high, above] = [rim(index, 1), rim(index + 1, 1)];
    triangle(low, high, above);
    triangle(low, above, next);
    triangle({ x: 0, y: 1, z: 0 }, above, high);
    triangle({ x: 0, y: 0, z: 0 }, low, next);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
};

const concat = (...meshes: MeshData[]): MeshData => {
  let offset = 0;
  const indices = meshes.flatMap((mesh) => {
    const shifted = [...mesh.indices].map((index) => index + offset);
    offset += mesh.positions.length / 3;
    return shifted;
  });
  return {
    positions: Float32Array.from(meshes.flatMap((mesh) => [...mesh.positions])),
    indices: Uint32Array.from(indices),
  };
};

const named = ({ x, y, z }: Scene.Vec3) => [x, y, z].map((value) => Math.round(value * 1000) / 1000 + 0).join(',');
const edgeNames = (edges: readonly { ends: readonly [Scene.Vec3, Scene.Vec3] }[]) =>
  edges.map(({ ends }) => ends.map(named).sort().join(' ')).sort();

describe('meshParts', () => {
  test('a box has 6 faces, the 12 edges they meet at and its 8 corners', () => {
    const parts = meshParts(boxMesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 }));
    expect(parts.faces).toHaveLength(6);
    expect(parts.faces.every(({ ring }) => ring.length === 4)).toBe(true);
    expect(new Set(parts.faces.map(({ plane }) => plane)).size).toBe(6);
    expect(parts.edges).toHaveLength(12);
    // Each edge is where two sides meet, and each corner where three edges end.
    expect(parts.edges.every(({ planes }) => planes.length === 2)).toBe(true);
    expect(parts.points).toHaveLength(8);
    expect(parts.points.every(({ edges }) => edges.length === 3)).toBe(true);
    expect(parts.points.map(({ at }) => named(at)).sort()).toEqual(
      ['0,0,0', '0,0,3', '0,2,0', '0,2,3', '1,0,0', '1,0,3', '1,2,0', '1,2,3'].sort(),
    );
  });

  test('vertices on a straight run of a side end no edge', () => {
    const parts = meshParts(boxMesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 3));
    expect(parts.faces).toHaveLength(6);
    expect(parts.edges).toHaveLength(12);
    expect(parts.points).toHaveLength(8);
  });

  test('a prism of few sides has them as faces; one of many is a cylinder, whose side and rims are no parts', () => {
    const hexagon = meshParts(prismMesh(6));
    expect(hexagon.faces).toHaveLength(8);
    expect(hexagon.edges).toHaveLength(18);
    expect(hexagon.points).toHaveLength(12);

    // 24 sides turn 15 degrees each, under the crease, so only the two ends are flat, and a rim is no edge.
    const cylinder = meshParts(prismMesh(24));
    expect(cylinder.faces).toHaveLength(2);
    expect(cylinder.faces.every(({ ring }) => ring.length === 24)).toBe(true);
    expect(cylinder.edges).toHaveLength(0);
    expect(cylinder.points).toHaveLength(0);
  });

  test('a mesh with no flat face (every facet runs into the next) has no parts', () => {
    // The side of a 24-sided prism alone, closed by nothing.
    const whole = prismMesh(24);
    const side = { positions: whole.positions, indices: whole.indices.filter((_, index) => index % 12 < 6) };
    expect(meshParts(side)).toEqual({ faces: [], edges: [], points: [] });
  });

  test('two triangles folded too shallowly for their normals to tell apart are two faces and an edge', () => {
    // A fold of 0.2 degrees: the normals agree to within the merge's limit, but the far corner is 0.0035 off the plane.
    const angle = (0.2 * Math.PI) / 180;
    const fold = meshParts({
      positions: Float32Array.from([0, 0, 0, 0, 0, 1, -1, 0, 0, Math.cos(angle), Math.sin(angle), 0]),
      indices: Uint32Array.from([0, 1, 2, 1, 0, 3]),
    });
    expect(fold.faces).toHaveLength(2);
    expect(fold.faces.every(({ ring }) => ring.length === 3)).toBe(true);
    expect(edgeNames(fold.edges)).toEqual(['0,0,0 0,0,1']);
  });

  test("a narrow triangle folded off a broad one, its tip within reach of the broad one's plane, is a face of its own", () => {
    // The 0.2 degree fold with one triangle 0.01 across: its tip is 0.000035 off the broad plane, the broad corner 0.0035
    // off its plane.
    const angle = (0.2 * Math.PI) / 180;
    const fold = meshParts({
      positions: Float32Array.from([0, 0, 0, 0, 0, 1, -1, 0, 0, 0.01 * Math.cos(angle), 0.01 * Math.sin(angle), 0]),
      indices: Uint32Array.from([0, 1, 2, 1, 0, 3]),
    });
    expect(fold.faces.map(({ ring }) => ring.length)).toEqual([3, 3]);
    expect(edgeNames(fold.edges)).toEqual(['0,0,0 0,0,1']);
  });

  test("a side that runs past its neighbour's corner is cut there, and two bodies on one plane share a face", () => {
    // A unit block against the lower of two stacked ones: a step, whose triangles meet side to side as a union's do.
    const step = meshParts(
      concat(
        boxMesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }),
        boxMesh({ x: 1, y: 0, z: 0 }, { x: 2, y: 1, z: 1 }),
        boxMesh({ x: 1, y: 1, z: 0 }, { x: 2, y: 2, z: 1 }),
      ),
    );
    // The three fronts lie on one plane and share sides, so they are one face of six corners.
    const front = step.faces.filter(({ normal }) => normal.z < -0.5);
    expect(front).toHaveLength(1);
    expect(front[0].ring).toHaveLength(6);
    const names = edgeNames(step.edges);
    // The stacked blocks' near side runs from the ground to the top; the low block's top corner ends an edge on it.
    expect(names).toContain('1,1,0 1,2,0');
    expect(names).not.toContain('1,0,0 1,2,0');
    expect(step.points.map(({ at }) => named(at))).toContain('1,1,0');
  });
});
