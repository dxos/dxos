//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test } from 'vitest';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { type Scene, resolveLayout3D } from '@dxos/scene';

import { edgeElement, placedEdge } from '../sketch.ts';
import { evaluateSolid } from '../solid.ts';
import { exportSTL, placePoint } from './stl.ts';

/** The triangle count a binary STL declares after its 80-byte header. */
const triangles = (buffer: ArrayBuffer) => new DataView(buffer).getUint32(80, true);

/** The volume a binary STL's triangles enclose; negative where they face inwards. */
const enclosed = (buffer: ArrayBuffer): number => {
  const view = new DataView(buffer);
  let volume = 0;
  for (let triangle = 0; triangle < triangles(buffer); triangle++) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from({ length: 9 }, (_, index) =>
      view.getFloat32(84 + triangle * 50 + 12 + index * 4, true),
    );
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return volume;
};

describe('exportSTL', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  test('the solid exemplar exports the evaluated solid, as many triangles as it draws', () => {
    const { document } = DSL.readScenes(EXEMPLARS.solid);
    const layout = document.layouts[0];
    expect(layout.dim).toBe('3d');
    if (layout.dim !== '3d') {
      return;
    }
    const evaluated = evaluateSolid(resolveLayout3D(document, layout), 'bracket', wasm);
    expect('mesh' in evaluated).toBe(true);
    const drawn = 'mesh' in evaluated ? evaluated.mesh.indices.length / 3 : 0;
    const buffer = exportSTL(document, layout.id, ['bracket'], wasm);
    expect(triangles(buffer)).toBe(drawn);
    expect(buffer.byteLength).toBe(84 + drawn * 50);
  });

  test('a solid that was moved is exported where it is drawn', () => {
    const { document } = DSL.readScenes(EXEMPLARS.solid);
    const layout = document.layouts[0];
    if (layout.dim !== '3d') {
      return;
    }
    const at = (x: number) => {
      const center = { x, y: 0, z: 0 };
      const moved = { ...layout, elements: { ...layout.elements, bracket: { ...layout.elements.bracket, center } } };
      // The first corner of the first triangle, after the header, the count and the normal.
      return new DataView(exportSTL({ ...document, layouts: [moved] }, layout.id, ['bracket'], wasm)).getFloat32(
        96,
        true,
      );
    };
    expect(at(5) - at(0)).toBeCloseTo(5);
  });

  test('a mirrored solid is exported the right way out', () => {
    const { document } = DSL.readScenes(EXEMPLARS.solid);
    const layout = document.layouts[0];
    if (layout.dim !== '3d') {
      return;
    }
    const volume = (scale: Scene.Vec3) => {
      const elements = { ...layout.elements, bracket: { ...layout.elements.bracket, scale } };
      return enclosed(exportSTL({ ...document, layouts: [{ ...layout, elements }] }, layout.id, ['bracket'], wasm));
    };
    const plain = volume({ x: 1, y: 1, z: 1 });
    expect(plain).toBeGreaterThan(0);
    expect(volume({ x: -1, y: 1, z: 1 })).toBeCloseTo(plain, 3);
  });

  test('a point is placed as the renderer places it, whatever axes it is turned about', () => {
    const [from, to] = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
    ];
    const edge = {
      ...edgeElement('e', from, to),
      center: { x: 1, y: 2, z: 3 },
      rotation: { x: 90, y: 20, z: 90 },
      scale: { x: 2, y: 1, z: 1 },
    };
    const [, drawn] = placedEdge(edge) ?? [];
    const placed = placePoint(edge, { x: 0.5, y: 0, z: 0 });
    expect(drawn).toBeDefined();
    expect(placed.x).toBeCloseTo(drawn?.x ?? NaN);
    expect(placed.y).toBeCloseTo(drawn?.y ?? NaN);
    expect(placed.z).toBeCloseTo(drawn?.z ?? NaN);
  });

  test('with no ids it exports every visible element, primitives included', () => {
    const { document } = DSL.readScenes(EXEMPLARS.cube);
    const layout = document.layouts[0];
    const buffer = exportSTL(document, layout.id, undefined, wasm);
    expect(triangles(buffer)).toBeGreaterThan(0);
  });
});
