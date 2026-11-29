//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
// Vite resolves the WASM asset's URL at build and serve time.
import wasmUrl from 'manifold-3d/manifold.wasm?url';

import { log } from '@dxos/log';

import { type GeometrySource, type MeshData } from './renderer.ts';
import { type Elements3D, evaluateSolid, fallbackMesh, primitiveSolid, solidKey, toMeshData } from './solid.ts';
import { isRounded } from './style.ts';

let loading: Promise<ManifoldToplevel> | undefined;

/** Loads the Manifold WASM module once, on first use, since most scenes have no solids. */
export const loadManifold = (): Promise<ManifoldToplevel> => {
  loading ??= import('manifold-3d').then(async (module) => {
    const wasm = await module.default({ locateFile: () => wasmUrl });
    wasm.setup();
    return wasm;
  });
  return loading;
};

/**
 * Geometry Babylon has no builder for: solids from their operation trees, and rounded cubes at unit size. Results are
 * cached by the elements they are built from, so a frame that changes nothing a solid uses does not rebuild it, and a
 * solid asked about (`problem`) before it is drawn is built once.
 */
export const manifoldGeometry = (wasm: ManifoldToplevel): GeometrySource => {
  const solids = new Map<string, { mesh?: MeshData; error?: string }>();
  const reported = new Set<string>();
  let roundedCube: MeshData | undefined;
  /** A solid's triangles, or its operands' with why it could not be built. */
  const solidOf = (elements: Elements3D, id: string): { mesh?: MeshData; error?: string } => {
    const key = solidKey(elements, id);
    const known = solids.get(key);
    if (known) {
      return known;
    }
    const result = evaluateSolid(elements, id, wasm);
    const built =
      'mesh' in result ? { mesh: result.mesh } : { mesh: fallbackMesh(elements, id, wasm), error: result.error };
    solids.set(key, built);
    return built;
  };
  const source: GeometrySource = (item) => {
    if (item.type === 'cube' && isRounded(item.style)) {
      if (!roundedCube) {
        const solid = primitiveSolid(wasm, 'cube', { x: 1, y: 1, z: 1 }, true);
        roundedCube = toMeshData(solid);
        solid.delete();
      }
      return roundedCube;
    }
    if (item.type !== 'solid') {
      return undefined;
    }
    const { mesh, error } = solidOf(item.elements, item.id);
    if (error !== undefined && !reported.has(item.key)) {
      reported.add(item.key);
      log.warn('solid draws its operands instead', { solid: item.key, error });
    }
    return mesh;
  };
  source.problem = (elements, id) => solidOf(elements, id).error;
  return source;
};
