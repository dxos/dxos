//
// Copyright 2026 DXOS.org
//

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, test, vi } from 'vitest';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';

import { manifoldGeometry } from './manifold.ts';
import { renderList } from './render-list.ts';
import { fallbackMesh } from './solid.ts';

vi.mock('./solid.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./solid.ts')>();
  return { ...actual, fallbackMesh: vi.fn(actual.fallbackMesh) };
});

describe('manifoldGeometry', () => {
  let wasm: ManifoldToplevel;

  beforeAll(async () => {
    const Module = await import('manifold-3d');
    wasm = await Module.default();
    wasm.setup();
  });

  test('an equal solid in a new layout record is not rebuilt', () => {
    const geometry = manifoldGeometry(wasm);
    const first = renderList(DSL.readScenes(EXEMPLARS.solid).document).items[0];
    const second = renderList(DSL.readScenes(EXEMPLARS.solid).document).items[0];
    expect(second.elements).not.toBe(first.elements);
    expect(geometry(second)).toBe(geometry(first));
  });

  test('a changed solid is rebuilt', () => {
    const geometry = manifoldGeometry(wasm);
    const first = renderList(DSL.readScenes(EXEMPLARS.solid).document).items[0];
    const changed = renderList(DSL.readScenes(EXEMPLARS.solid.replace('distance=0.5', 'distance=1')).document).items[0];
    expect(geometry(changed)).not.toBe(geometry(first));
  });

  test('a solid that cannot be built is said to be, before it is drawn, and one that can is not', () => {
    const geometry = manifoldGeometry(wasm);
    const { elements, id } = renderList(DSL.readScenes(EXEMPLARS.solid).document).items[0];
    expect(geometry.problem?.(elements, id)).toBeUndefined();
    const broken = { ...elements, [id]: { ...elements[id], props: { op: 'union', operands: 'nothing' } } };
    expect(geometry.problem?.(broken, id)).toContain('nothing');
  });

  test('a failed solid that is only asked about builds no fallback; drawing it builds one, once', () => {
    const geometry = manifoldGeometry(wasm);
    const item = renderList(DSL.readScenes(EXEMPLARS.solid).document).items[0];
    const broken = {
      ...item,
      elements: {
        ...item.elements,
        [item.id]: { ...item.elements[item.id], props: { op: 'union', operands: 'nothing' } },
      },
    };
    vi.mocked(fallbackMesh).mockClear();
    expect(geometry.problem?.(broken.elements, broken.id)).toContain('nothing');
    expect(fallbackMesh).not.toHaveBeenCalled();
    geometry(broken);
    geometry(broken);
    expect(fallbackMesh).toHaveBeenCalledTimes(1);
  });
});
