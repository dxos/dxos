//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test } from 'vitest';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { resolveLayout3D } from '@dxos/scene';

import { evaluateSolid } from '../solid.ts';
import { exportSTL } from './stl.ts';

/** The triangle count a binary STL declares after its 80-byte header. */
const triangles = (buffer: ArrayBuffer) => new DataView(buffer).getUint32(80, true);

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

  test('with no ids it exports every visible element, primitives included', () => {
    const { document } = DSL.readScenes(EXEMPLARS.cube);
    const layout = document.layouts[0];
    const buffer = exportSTL(document, layout.id, undefined, wasm);
    expect(triangles(buffer)).toBeGreaterThan(0);
  });
});
