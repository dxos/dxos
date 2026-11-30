//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { copyElements, pasteIntent } from './clipboard.ts';
import { applyIntent } from './intent.ts';
import { layout2D, layout3D } from './testing.ts';

const cube = (id: string, x = 0) => ({ id, kind: 'cube', center: { x, y: 0, z: 0 } });
const link = (id: string, from: string, to: string) => ({
  id,
  kind: 'link',
  source: { node: from },
  target: { node: to },
});

const scene = () => layout3D('l', [cube('a'), cube('b', 2), cube('c', 4), link('ab', 'a', 'b'), link('bc', 'b', 'c')]);

const counter = () => {
  let next = 0;
  return (prefix: string) => `${prefix}-${next++}`;
};

describe('clipboard', () => {
  test('a copy keeps a link only when both its ends are copied', () => {
    const fragment = copyElements(scene(), ['a', 'b']);
    expect(Object.keys(fragment.elements).sort()).toEqual(['a', 'ab', 'b']);
  });

  test('a paste gives every element a new id, rebinds links to them, and shifts each centre', () => {
    const fragment = copyElements(scene(), ['a', 'b']);
    const paste = pasteIntent(scene(), fragment, { offset: { x: 1, y: 0, z: 1 }, newId: counter() });
    const after = applyIntent(scene(), paste!.intent);
    expect(paste!.ids).toHaveLength(3);
    const [a, b, ab] = ['a', 'b', 'ab'].map((id) => after.elements[paste!.ids[['a', 'b', 'ab'].indexOf(id)]]);
    expect(a.center).toEqual({ x: 1, y: 0, z: 1 });
    expect(b.center).toEqual({ x: 3, y: 0, z: 1 });
    expect(ab.source && 'node' in ab.source && ab.source.node).toBe(a.id);
    expect(ab.target && 'node' in ab.target && ab.target.node).toBe(b.id);
    expect(Object.keys(after.elements)).toHaveLength(8);
  });

  test('a paste refuses a fragment placing an object that would contain itself', () => {
    const fragment = layout3D('clipboard', [{ id: 'x', kind: 'sphere', object: 'team' }]);
    expect(
      pasteIntent(scene(), fragment, {
        offset: { x: 1, y: 0, z: 1 },
        newId: counter(),
        refuses: (id) => id === 'team',
      }),
    ).toBeUndefined();
  });

  test('a copied face brings its edges, and its paste names the pasted edges', () => {
    const edge = (id: string, x: number) => ({
      id,
      kind: 'edge',
      center: { x, y: 0, z: 0 },
      props: { along: '0,0,-1 0,0,1' },
    });
    const sketch = layout3D('l', [
      edge('e1', 0),
      edge('e2', 1),
      edge('e3', 2),
      { id: 'f', kind: 'face', props: { edges: 'e1 e2 e3' } },
    ]);
    const fragment = copyElements(sketch, ['f']);
    expect(Object.keys(fragment.elements).sort()).toEqual(['e1', 'e2', 'e3', 'f']);
    const paste = pasteIntent(sketch, fragment, { offset: { x: 0, y: 0, z: 1 }, newId: counter() });
    const after = applyIntent(sketch, paste?.intent ?? { kind: 'batch', intents: [] });
    const pasted = Object.values(after.elements).find((element) => element.kind === 'face' && element.id !== 'f');
    const named = String(pasted?.props?.edges).split(' ');
    expect(named).toHaveLength(3);
    expect(named.every((id) => paste?.ids.includes(id) && after.elements[id]?.kind === 'edge')).toBe(true);
    // The original is untouched by the copy: deleting one of its edges leaves the pasted face.
    const cut = applyIntent(after, { kind: 'delete', ids: ['e1'] });
    expect(pasted && cut.elements[pasted.id]).toBeTruthy();
    expect(cut.elements.f).toBeUndefined();
  });

  test('a paste refuses a fragment of the other dimension', () => {
    const fragment = layout2D('clipboard', [{ id: 'r', kind: 'rect', center: { x: 0, y: 0 } }]);
    expect(pasteIntent(scene(), fragment, { offset: { x: 1, y: 0, z: 1 }, newId: counter() })).toBeUndefined();
  });
});
