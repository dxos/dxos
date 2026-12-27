//
// Copyright 2026 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, expect, test } from 'vitest';

import { type LayoutIntent, type Scene } from '@dxos/scene';

import { createEditorStore, createViewState, drillPath, withoutRemoved } from './store.ts';

describe('createViewState', () => {
  test('selection, tool and drill path are atoms the panels and viewport share', () => {
    const registry = Registry.make();
    const store = createViewState(registry);
    expect(registry.get(store.atoms.selection)).toEqual([]);
    expect(registry.get(store.atoms.tool)).toEqual({ id: 'select' });
    expect(registry.get(store.atoms.editing)).toEqual([]);

    // A panel writes through the store; the viewport reads the same atom.
    store.open(['root', 'gear']);
    store.select(['a', 'b']);
    store.setTool({ id: 'place', object: 'gear' });
    expect(registry.get(store.atoms.selection)).toEqual(['a', 'b']);
    expect(registry.get(store.atoms.tool)).toEqual({ id: 'place', object: 'gear' });
    expect(registry.get(store.atoms.editing)).toEqual(['root', 'gear']);
  });

  test('opening another layout clears the selection, as its elements are no longer drawn', () => {
    const registry = Registry.make();
    const store = createViewState(registry);
    store.select(['a']);
    store.open(['root', 'gear']);
    expect(registry.get(store.atoms.selection)).toEqual([]);
  });

  test("a path of the scene's own layout alone is no drill: the root is open", () => {
    const registry = Registry.make();
    const store = createViewState(registry);
    store.open(['root', 'gear']);
    store.open(['root']);
    expect(registry.get(store.atoms.editing)).toEqual([]);
  });

  test('parts belong to their element: selecting anything else closes it', () => {
    const registry = Registry.make();
    const store = createViewState(registry);
    store.select(['a']);
    store.setParts({ element: 'a', parts: [{ part: 'face', normal: { x: 0, y: 1, z: 0 } }] });
    store.select(['a', 'b']);
    expect(registry.get(store.atoms.parts)).toBeDefined();
    store.select(['b']);
    expect(registry.get(store.atoms.parts)).toBeUndefined();
  });
});

describe('createEditorStore', () => {
  test('a preview never writes the document; committing writes it once', () => {
    const registry = Registry.make();
    const written: { layout: string; intent: LayoutIntent }[] = [];
    const store = createEditorStore(registry, { onIntent: (layout, intent) => written.push({ layout, intent }) });
    for (let step = 1; step <= 5; step++) {
      store.preview('root', { kind: 'update', id: 'a', path: ['center'], value: { x: step, y: 0 } });
    }
    expect(written).toEqual([]);
    expect(registry.get(store.atoms.preview)?.intent).toMatchObject({ value: { x: 5, y: 0 } });

    store.commit();
    expect(written).toEqual([
      { layout: 'root', intent: { kind: 'update', id: 'a', path: ['center'], value: { x: 5, y: 0 } } },
    ]);
    expect(registry.get(store.atoms.preview)).toBeUndefined();
  });

  test('a cancelled preview writes nothing', () => {
    const registry = Registry.make();
    const written: LayoutIntent[] = [];
    const store = createEditorStore(registry, { onIntent: (_layout, intent) => written.push(intent) });
    store.preview('root', { kind: 'delete', ids: ['a'] });
    store.preview(undefined);
    store.commit();
    expect(written).toEqual([]);
  });
});

describe('drillPath', () => {
  test('opening a layout below the open one drills one level further in', () => {
    expect(drillPath([], 'root', 'b')).toEqual(['root', 'b']);
    expect(drillPath(['root', 'b'], 'root', 'e')).toEqual(['root', 'b', 'e']);
  });

  test('opening a layout already on the path drills out to it; the root is no drill', () => {
    expect(drillPath(['root', 'b', 'e'], 'root', 'b')).toEqual(['root', 'b']);
    expect(drillPath(['root', 'b', 'e'], 'root', 'root')).toEqual([]);
    expect(drillPath(['root', 'b'], 'root', undefined)).toEqual([]);
  });
});

describe('withoutRemoved', () => {
  const box = (id: string) => ({ id, kind: 'cube', center: { x: 0, y: 0, z: 0 } });
  const layout = (id: string, ids: readonly string[]): Scene.LayoutRecord3D => ({
    id,
    dim: '3d',
    elements: Object.fromEntries(ids.map((element) => [element, box(element)])),
  });

  test('an element deleted from every layout leaves the selection; one moved into a group stays', () => {
    const before = [layout('root', ['a', 'b', 'c'])];
    const after = [layout('root', ['c', 'group']), layout('group', ['b'])];
    expect(withoutRemoved(['a', 'b', 'c'], before, after)).toEqual(['b', 'c']);
  });

  test('a member of a group deleted there leaves the selection', () => {
    const before = [layout('root', ['group']), layout('group', ['b', 'c'])];
    const after = [layout('root', ['group']), layout('group', ['c'])];
    expect(withoutRemoved(['b', 'c'], before, after)).toEqual(['c']);
  });

  test('an id the open layout never held stays, since a gesture selects what it made first', () => {
    expect(withoutRemoved(['new'], [layout('root', [])], [layout('root', [])])).toEqual(['new']);
  });
});
