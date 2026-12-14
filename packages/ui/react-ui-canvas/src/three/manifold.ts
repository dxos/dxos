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
  const solids = new Map<string, { mesh: MeshData } | { error: string }>();
  // Only the latest solid asked about and not drawn is kept, since a drag asks about a new candidate on every move.
  let asked: { key: string; built: { mesh: MeshData } | { error: string } } | undefined;
  // Built only when a failed solid is drawn, since a rejected reshape candidate is asked about and never drawn.
  const fallbacks = new Map<string, MeshData | undefined>();
  const reported = new Set<string>();
  let roundedCube: MeshData | undefined;
  /** A solid's triangles, or why it could not be built. */
  const solidOf = (key: string, elements: Elements3D, id: string): { mesh: MeshData } | { error: string } =>
    solids.get(key) ?? (asked?.key === key ? asked.built : evaluateSolid(elements, id, wasm));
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
    const key = solidKey(item.elements, item.id);
    const built = solidOf(key, item.elements, item.id);
    solids.set(key, built);
    if ('mesh' in built) {
      return built.mesh;
    }
    if (!reported.has(item.key)) {
      reported.add(item.key);
      log.warn('solid draws its operands instead', { solid: item.key, error: built.error });
    }
    if (!fallbacks.has(key)) {
      fallbacks.set(key, fallbackMesh(item.elements, item.id, wasm));
    }
    return fallbacks.get(key);
  };
  source.problem = (elements, id) => {
    const key = solidKey(elements, id);
    const built = solidOf(key, elements, id);
    if (!solids.has(key)) {
      asked = { key, built };
    }
    return 'error' in built ? built.error : undefined;
  };
  return source;
};
