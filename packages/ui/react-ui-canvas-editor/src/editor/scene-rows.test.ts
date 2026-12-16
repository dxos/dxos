//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { DSL } from '@dxos/diagram';
import { EXEMPLARS } from '@dxos/diagram/testing';
import { MAX_VIEW_TREE_ROWS, type ViewTreeItem, createNode, fromRenderLists2D } from '@dxos/react-ui-canvas';
import { createFractalTree } from '@dxos/react-ui-canvas/testing';
import { type Scene, applyIntent, applyModelIntent, findLayout } from '@dxos/scene';

import {
  duplicateObject,
  hiddenElements,
  layersOf,
  layoutTree,
  mergedLayers,
  movedLayers,
  objectEntries,
  restackIntent,
  selectedElement,
  withoutHidden,
} from './scene-rows.ts';

const encapsulated = () => DSL.readScenes(EXEMPLARS.encapsulated).document;

describe('scene rows', () => {
  test('the views tree is the scene layout: a portal is a View row with its full path, and a composite opens on its own', () => {
    const tree = layoutTree(encapsulated());
    expect(tree).toMatchObject({ kind: 'view', path: ['system'] });
    expect(tree.children.some((row) => row.kind === 'link')).toBe(true);
    // `shell` places `team`, whose parts are a plain View: the row opens that View, below the root.
    const shell = tree.children.find((row) => row.element === 'shell');
    expect(shell).toMatchObject({ kind: 'view', path: ['system', 'cluster'], container: 'system' });
    expect(shell?.children.every((row) => !row.readonly && row.path.join() === 'system,cluster')).toBe(true);
    // The ring group is a composite: its parts are read-only where it is placed and edited in it, opened on its own.
    const team = shell?.children.find((row) => row.element === 'team');
    expect(team).toMatchObject({ kind: 'instance', path: ['system', 'cluster'], container: 'cluster' });
    expect(team?.children.length).toBeGreaterThan(0);
    for (const part of team?.children ?? []) {
      expect(part).toMatchObject({ readonly: true, object: { path: ['cluster/team'], isolate: 'cluster/team' } });
    }
  });

  test('views that place each other on many paths stop at the row budget, the levels nearest the root whole', () => {
    const fractal = createFractalTree(4);
    const tree = layoutTree(fromRenderLists2D(fractal.views, { root: fractal.root }));
    const levels: ViewTreeItem[][] = [tree.children];
    while (levels[levels.length - 1].length > 0) {
      levels.push(levels[levels.length - 1].flatMap((row) => row.children));
    }
    const rows = levels.flat();
    expect(rows.length).toBeGreaterThanOrEqual(MAX_VIEW_TREE_ROWS);
    expect(rows.length).toBeLessThan(MAX_VIEW_TREE_ROWS + 4);
    expect(levels.slice(0, 5).map((level) => level.length)).toEqual([4, 16, 64, 256, 1024]);
    expect(rows.some((row) => row.truncated)).toBe(true);
    expect(
      levels
        .slice(0, 4)
        .flat()
        .some((row) => row.truncated),
    ).toBe(false);
  });

  test('views onto an empty layout past the row budget are not marked truncated', () => {
    const count = MAX_VIEW_TREE_ROWS + 1;
    const nodes = Object.fromEntries(
      Array.from({ length: count }, (_, index) => {
        const id = `v${index}`;
        return [id, createNode({ kind: 'view', id, z: `a${index}`, center: { x: 0, y: 0 }, scene: 'empty' })];
      }),
    );
    const tree = layoutTree(
      fromRenderLists2D(
        [
          { id: 'root', nodes, links: {} },
          { id: 'empty', nodes: {}, links: {} },
        ],
        { root: 'root' },
      ),
    );
    expect(tree.children).toHaveLength(count);
    expect(tree.children.some((row) => row.truncated)).toBe(false);
  });

  test("a part of an Object edited in place is found in the Object's definition, where it is stored", () => {
    const doc = encapsulated();
    const cluster = findLayout(doc, 'cluster');
    const parts = findLayout(doc, 'cluster/team');
    const [part] = Object.keys(parts?.elements ?? {});
    expect(part).toBeDefined();
    // The part is drawn in `cluster`, which places the Object, but is not one of that layout's own elements.
    expect(cluster?.elements[part]).toBeUndefined();
    const selected = cluster && selectedElement(doc, cluster, part);
    expect(selected && [selected.element.id, selected.layout]).toEqual([part, 'cluster/team']);
    // An element of the layout itself, and an id nothing has.
    expect(cluster && selectedElement(doc, cluster, 'team')?.layout).toBe('cluster');
    expect(cluster && selectedElement(doc, cluster, 'none')).toBeUndefined();
  });

  test('objects list the model with how many elements place each', () => {
    const doc = encapsulated();
    const entries = objectEntries(doc);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => entry.instances >= 0 && entry.name === entry.id)).toBe(true);
    expect(entries.some((entry) => entry.instances > 0)).toBe(true);
  });

  test("the library leaves out a group's object, and lists the Object that Make object defines", () => {
    const doc = DSL.readScenes(EXEMPLARS.links).document;
    const layout = doc.layouts[0];
    const model = doc.models[0];
    const first = 'a';
    const grouped = applyModelIntent(doc, {
      kind: 'group',
      model: model.id,
      layout: layout.id,
      id: 'g',
      members: [first],
    });
    expect(grouped.problems).toEqual([]);
    const before = objectEntries(doc).map((entry) => entry.id);
    expect(objectEntries(grouped.doc).map((entry) => entry.id)).toEqual(before);

    const extracted = applyModelIntent(doc, {
      kind: 'extract',
      model: model.id,
      layout: layout.id,
      ids: [first],
      object: { id: 'made', kind: 'rect' },
    });
    expect(extracted.problems).toEqual([]);
    expect(objectEntries(extracted.doc).map((entry) => entry.id)).toEqual([...before, 'made']);
  });

  test('a hidden layer hides the elements on it', () => {
    const layout = {
      id: 'l',
      dim: '3d' as const,
      layers: { a: { id: 'a', name: 'A', z: 'a0' }, b: { id: 'b', name: 'B', z: 'a1', hidden: true } },
      elements: {
        x: { id: 'x', kind: 'cube', layer: 'a' },
        y: { id: 'y', kind: 'cube', layer: 'b' },
        z: { id: 'z', kind: 'cube' },
      },
    };
    expect(layersOf(layout).map((layer) => layer.id)).toEqual(['a', 'b']);
    expect([...hiddenElements(layout)]).toEqual(['y']);
  });

  test('a document without its hidden layers drops their elements and the links bound to them', () => {
    const doc = DSL.readScenes(EXEMPLARS.links).document;
    const layout = doc.layouts[0];
    if (layout?.dim !== '2d') {
      throw new Error('expected a 2D layout');
    }
    const hidden = {
      ...doc,
      layouts: [
        {
          ...layout,
          layers: { h: { id: 'h', name: 'H', z: 'a0', hidden: true } },
          elements: { ...layout.elements, a: { ...layout.elements.a, layer: 'h' } },
        },
      ],
    };
    const shown = withoutHidden(hidden).layouts[0].elements;
    expect(Object.keys(shown).sort()).toEqual(['b', 'bc', 'c']);
    expect(withoutHidden(doc)).toBe(doc);
  });
});

describe('the icon a views row draws', () => {
  test("a 2D link's is its path's, the smart one where it names none; any other row's is its kind's", () => {
    const doc: Scene.SceneDocument = {
      scenes: [{ id: 's', dim: '2d', layout: 'root', camera: { center: { x: 0, y: 0 }, zoom: 1 } }],
      layouts: [
        {
          id: 'root',
          dim: '2d',
          elements: {
            a: { id: 'a', kind: 'rect', z: 'a1' },
            b: { id: 'b', kind: 'ellipse', z: 'a2' },
            ab: { id: 'ab', kind: 'link', path: 'ortho', z: 'a3', source: { node: 'a' }, target: { node: 'b' } },
            ba: { id: 'ba', kind: 'link', z: 'a4', source: { node: 'b' }, target: { node: 'a' } },
          },
        },
      ],
      models: [],
    };
    const rows = layoutTree(doc).children.map((row) => [row.id, row.kind, row.type]);
    expect(rows).toEqual([
      ['ba', 'link', 'smart'],
      ['ab', 'link', 'ortho'],
      ['b', 'node', 'ellipse'],
      ['a', 'node', 'rect'],
    ]);
  });

  test("a 3D link has no path, so its row's is the link kind's", () => {
    const camera: Scene.Camera3D = {
      target: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pitch: 0,
      distance: 10,
      fov: 0.8,
      projection: 'perspective',
    };
    const doc: Scene.SceneDocument = {
      scenes: [{ id: 's', dim: '3d', layout: 'root', camera }],
      layouts: [
        {
          id: 'root',
          dim: '3d',
          elements: {
            a: { id: 'a', kind: 'cube', z: 'a1' },
            aa: { id: 'aa', kind: 'link', z: 'a2', source: { node: 'a' }, target: { node: 'a' } },
          },
        },
      ],
      models: [],
    };
    expect(layoutTree(doc).children.map((row) => [row.id, row.kind, row.type])).toEqual([
      ['aa', 'link', 'link'],
      ['a', 'node', 'cube'],
    ]);
  });
});

const box = (id: string, z: string, layer: string): Scene.Element2D => ({
  id,
  kind: 'rect',
  center: { x: 0, y: 0 },
  size: { width: 10, height: 10 },
  z,
  layer,
});

const LAYERED: Scene.LayoutRecord2D = {
  id: 'L',
  dim: '2d',
  elements: { a: box('a', 'a', 'one'), b: box('b', 'b', 'two'), c: box('c', 'c', 'two') },
  layers: {
    one: { id: 'one', name: 'One', z: 'a' },
    two: { id: 'two', name: 'Two', z: 'b' },
    three: { id: 'three', name: 'Three', z: 'c' },
  },
};

describe('inspector edits on the document', () => {
  test('a layer moves to an index of the bottom-first order', () => {
    expect(movedLayers(layersOf(LAYERED), 'three', 0).map((layer) => layer.id)).toEqual(['three', 'one', 'two']);
    expect(movedLayers(layersOf(LAYERED), 'one', 2).map((layer) => layer.id)).toEqual(['two', 'three', 'one']);
  });

  test('merging moves the merged layers’ elements onto one layer and drops the others', () => {
    const { layers, intent } = mergedLayers(LAYERED, ['two', 'three'], 'one');
    expect(layers.map((layer) => layer.id)).toEqual(['one']);
    const merged = applyIntent(LAYERED, intent);
    expect(Object.values(merged.elements).map((element) => element.layer)).toEqual(['one', 'one', 'one']);
  });

  test('a restack draws the element just before or after its sibling', () => {
    const order = (record: Scene.LayoutRecord2D) =>
      Object.values(record.elements)
        .sort((left, right) => ((left.z ?? '') < (right.z ?? '') ? -1 : 1))
        .map((element) => element.id);
    expect(order(applyIntent(LAYERED, restackIntent(LAYERED, 'c', 'a', 'before')))).toEqual(['c', 'a', 'b']);
    expect(order(applyIntent(LAYERED, restackIntent(LAYERED, 'a', 'b', 'after')))).toEqual(['b', 'a', 'c']);
  });

  test('duplicating an object defines a copy under the next free id', () => {
    const doc: Scene.SceneDocument = {
      scenes: [],
      layouts: [],
      models: [{ id: 'm', dim: '2d', objects: { box: { id: 'box', kind: 'rect', style: 'card' } } }],
    };
    expect(duplicateObject(doc, 'box')).toEqual({
      kind: 'define',
      model: 'm',
      object: { id: 'box-2', kind: 'rect', style: 'card' },
    });
  });
});
