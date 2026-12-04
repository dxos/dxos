//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import {
  applyIntent,
  closesShell,
  isLayoutIntent,
  layoutChanges,
  reshapedId,
  solidBounds2D,
  solidOperands,
} from './intent.ts';
import type * as Scene from './Scene.ts';
import { layout2D, layout3D } from './testing.ts';

const cube = (id: string, x = 0) => ({ id, kind: 'cube', center: { x, y: 0, z: 0 } });

describe('applyIntent', () => {
  test('move adds a Vec3 delta to each 3D center and rounds to 0.001', () => {
    const layout = layout3D('l', [cube('a'), cube('b', 1)]);
    const moved = applyIntent(layout, { kind: 'move', ids: ['a', 'b'], delta: { x: 0.1 + 0.2, y: 1, z: -2 } });
    expect(moved.elements.a.center).toEqual({ x: 0.3, y: 1, z: -2 });
    expect(moved.elements.b.center).toEqual({ x: 1.3, y: 1, z: -2 });
  });

  test('rotate adds Euler degrees; scale multiplies per axis', () => {
    const layout = layout3D('l', [{ ...cube('a'), rotation: { x: 0, y: 10, z: 0 }, scale: { x: 1, y: 2, z: 1 } }]);
    const rotated = applyIntent(layout, { kind: 'rotate', ids: ['a'], delta: { x: 0, y: 35, z: 5 } });
    expect(rotated.elements.a.rotation).toEqual({ x: 0, y: 45, z: 5 });
    const scaled = applyIntent(layout, { kind: 'scale', ids: ['a'], factor: { x: 2, y: 0.5, z: 3 } });
    expect(scaled.elements.a.scale).toEqual({ x: 2, y: 1, z: 3 });
    const flat = layout2D('f', [{ id: 'r', kind: 'rect', size: { width: 128, height: 64 }, rotation: 0 }]);
    expect(applyIntent(flat, { kind: 'rotate', ids: ['r'], delta: 90 }).elements.r.rotation).toBe(90);
    expect(applyIntent(flat, { kind: 'scale', ids: ['r'], factor: { width: 2, height: 2 } }).elements.r.size).toEqual({
      width: 256,
      height: 128,
    });
  });

  test('delete removes the elements and every link bound to them', () => {
    const layout = layout3D('l', [
      cube('a'),
      cube('b'),
      cube('c'),
      { id: 'ab', kind: 'link', source: { node: 'a' }, target: { node: 'b' } },
      { id: 'bc', kind: 'link', source: { node: 'b' }, target: { node: 'c' } },
    ]);
    const after = applyIntent(layout, { kind: 'delete', ids: ['a'] });
    expect(Object.keys(after.elements).sort()).toEqual(['b', 'bc', 'c']);
  });

  test('moving an element of an arranged layout sets pinned', () => {
    const plain = layout3D('l', [cube('a')]);
    const arranged: Scene.LayoutRecord3D = { ...plain, arrange: { kind: 'ring' } };
    const delta = { x: 1, y: 0, z: 0 };
    expect(applyIntent(arranged, { kind: 'move', ids: ['a'], delta }).elements.a.pinned).toBe(true);
    expect(applyIntent(plain, { kind: 'move', ids: ['a'], delta }).elements.a.pinned).toBeUndefined();
  });

  test('an intent naming a missing id returns the layout unchanged', () => {
    const layout = layout3D('l', [cube('a')]);
    expect(applyIntent(layout, { kind: 'move', ids: ['missing'], delta: { x: 1, y: 0, z: 0 } })).toBe(layout);
    expect(applyIntent(layout, { kind: 'update', id: 'missing', path: ['label'], value: 'x' })).toBe(layout);
  });

  test('update writes a nested path, and unsets it with no value', () => {
    const layout = layout3D('l', [{ ...cube('a'), overrides: { color: 'blue' } }]);
    const updated = applyIntent(layout, { kind: 'update', id: 'a', path: ['overrides', 'color'], value: 'red' });
    expect(updated.elements.a.overrides).toEqual({ color: 'red' });
    expect(
      applyIntent(updated, { kind: 'update', id: 'a', path: ['overrides', 'color'] }).elements.a.overrides,
    ).toEqual({});
  });

  test('isLayoutIntent refuses a 2D delta on a 3D move', () => {
    expect(isLayoutIntent({ kind: 'move', ids: ['a'], delta: { x: 1, y: 2 } }, '3d')).toBe(false);
    expect(isLayoutIntent({ kind: 'move', ids: ['a'], delta: { x: 1, y: 2, z: 3 } }, '3d')).toBe(true);
    expect(isLayoutIntent({ kind: 'move', ids: ['a'], delta: { x: 1, y: 2 } }, '2d')).toBe(true);
    expect(isLayoutIntent({ kind: 'nonsense' })).toBe(false);
  });

  test('batch applies its intents in order', () => {
    const layout = layout3D('l', [cube('a')]);
    const after = applyIntent(layout, {
      kind: 'batch',
      intents: [
        { kind: 'create', element: cube('b', 2) },
        { kind: 'move', ids: ['b'], delta: { x: 1, y: 0, z: 0 } },
        { kind: 'reorder', id: 'b', order: 'a5' },
      ],
    });
    expect(after.elements.b).toMatchObject({ center: { x: 3, y: 0, z: 0 }, z: 'a5' });
  });

  test('create of an element placing an object keeps object and sets no kind', () => {
    const layout = layout3D('l', []);
    const after = applyIntent(layout, {
      kind: 'create',
      element: { id: 'p', object: 'chair', center: { x: 0, y: 0, z: 0 } },
    });
    expect(after.elements.p).toEqual({ id: 'p', object: 'chair', center: { x: 0, y: 0, z: 0 } });
  });

  test('bind adds a link between two elements, and refuses one bound to a missing element', () => {
    const layout = layout3D('l', [cube('a'), cube('b')]);
    const link = { id: 'ab', kind: 'link', source: { node: 'a' }, target: { node: 'b' } };
    expect(applyIntent(layout, { kind: 'bind', link }).elements.ab).toEqual(link);
    expect(applyIntent(layout, { kind: 'bind', link: { ...link, target: { node: 'missing' } } })).toBe(layout);
  });

  test('a move of a 3D element with no centre places it at the delta, where it was drawn from', () => {
    const layout = layout3D('l', [{ id: 's', kind: 'solid' }]);
    expect(applyIntent(layout, { kind: 'move', ids: ['s'], delta: { x: 1, y: 2, z: 3 } }).elements.s.center).toEqual({
      x: 1,
      y: 2,
      z: 3,
    });
  });
});

describe('solid intents', () => {
  const parts = () =>
    layout3D('l', [
      cube('box'),
      { id: 'hole', kind: 'cylinder', center: { x: 0, y: 0, z: 0 } },
      { id: 'other', kind: 'sphere', center: { x: 2, y: 0, z: 0 } },
    ]);

  test('join and subtract add a solid over their operands and hide them', () => {
    const joined = applyIntent(parts(), { kind: 'join', id: 'u', operands: ['box', 'other'] });
    expect(joined.elements.u).toEqual({ id: 'u', kind: 'solid', props: { op: 'union', operands: 'box other' } });
    expect(joined.elements.box.hidden).toBe(true);
    expect(joined.elements.other.hidden).toBe(true);
    const cut = applyIntent(parts(), { kind: 'subtract', id: 'd', base: 'box', tool: 'hole' });
    expect(cut.elements.d).toEqual({ id: 'd', kind: 'solid', props: { op: 'difference', operands: 'box hole' } });
    expect([cut.elements.box.hidden, cut.elements.hole.hidden, cut.elements.other.hidden]).toEqual([
      true,
      true,
      undefined,
    ]);
  });

  test('a subtraction of several tools is one solid: the base less each of them, in order', () => {
    const intent = { kind: 'subtract', id: 'd', base: 'box', tool: 'hole', tools: ['other'] } as const;
    expect(isLayoutIntent(intent, '3d')).toBe(true);
    const cut = applyIntent(parts(), intent);
    expect(cut.elements.d).toEqual({ id: 'd', kind: 'solid', props: { op: 'difference', operands: 'box hole other' } });
    expect([cut.elements.box.hidden, cut.elements.hole.hidden, cut.elements.other.hidden]).toEqual([true, true, true]);
    // Deleted, every one of them is drawn again.
    const restored = applyIntent(cut, { kind: 'delete', ids: ['d'] });
    expect([restored.elements.box.hidden, restored.elements.hole.hidden, restored.elements.other.hidden]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // A tool that is missing refuses the whole subtraction, as a missing operand does a join.
    const layout = parts();
    expect(applyIntent(layout, { ...intent, tools: ['missing'] })).toBe(layout);
  });

  test("a solid takes its base operand's style, so a subtraction keeps the colour it was cut from", () => {
    const styled = applyIntent(parts(), {
      kind: 'update',
      id: 'box',
      path: ['overrides'],
      value: { color: 'red/2' },
    });
    expect(applyIntent(styled, { kind: 'subtract', id: 'd', base: 'box', tool: 'hole' }).elements.d.overrides).toEqual({
      color: 'red/2',
    });
    expect(applyIntent(styled, { kind: 'join', id: 'u', operands: ['box', 'other'] }).elements.u.overrides).toEqual({
      color: 'red/2',
    });
    expect(
      applyIntent(parts(), { kind: 'join', id: 'u', operands: ['box', 'other'] }).elements.u.style,
    ).toBeUndefined();
  });

  test('extrude adds a solid over its target with the face and distance', () => {
    const after = applyIntent(parts(), {
      kind: 'extrude',
      id: 'e',
      target: 'box',
      face: { x: 0, y: 1, z: 0 },
      distance: 0.5,
    });
    expect(after.elements.e).toEqual({
      id: 'e',
      kind: 'solid',
      props: { op: 'extrude', target: 'box', face: { x: 0, y: 1, z: 0 }, distance: 0.5 },
    });
    expect(after.elements.box.hidden).toBe(true);
  });

  test('an extrusion of a region of the face stores its profile, and one of fewer than three points stores none', () => {
    const extrude = { kind: 'extrude', id: 'e', target: 'box', face: { x: 0, y: 1, z: 0 }, distance: -0.5 } as const;
    const plain = { op: 'extrude', target: 'box', face: { x: 0, y: 1, z: 0 }, distance: -0.5 };
    const corner = [
      { x: 0.5, y: 0.5, z: 0 },
      { x: 0.5, y: 0.5, z: 0.1 + 0.2 },
      { x: -0, y: 0.5, z: 0.5 },
    ];
    const intent = { ...extrude, profile: corner };
    expect(isLayoutIntent(intent, '3d')).toBe(true);
    expect(applyIntent(parts(), intent).elements.e).toEqual({
      id: 'e',
      kind: 'solid',
      props: { ...plain, profile: '0.5,0.5,0 0.5,0.5,0.3 0,0.5,0.5' },
    });
    expect(applyIntent(parts(), { ...extrude, profile: corner.slice(0, 2) }).elements.e.props).toEqual(plain);
    expect(applyIntent(parts(), { ...extrude, profile: [] }).elements.e.props).toEqual(plain);
    expect(applyIntent(parts(), extrude).elements.e.props).toEqual(plain);
    expect(isLayoutIntent({ ...extrude, profile: [{ x: 0, y: 0 }] }, '3d')).toBe(false);
  });

  const edge = [
    { x: 0.5, y: 0.5, z: -0.5 },
    { x: 0.5, y: 0.5, z: 0.1 + 0.2 },
  ];
  const reshape = { kind: 'reshape', id: 'm', target: 'box', vertices: edge, by: { x: 0, y: 0.25, z: 0 } } as const;

  test('a reshape of no corners is refused and leaves its target shown', () => {
    const layout = parts();
    expect(applyIntent(layout, { ...reshape, vertices: [] })).toBe(layout);
  });

  test('reshape adds a move solid over its target with the corners and how far they go, and hides the target', () => {
    expect(isLayoutIntent(reshape, '3d')).toBe(true);
    expect(reshapedId(parts(), reshape)).toBe('m');
    const after = applyIntent(parts(), reshape);
    expect(after.elements.m).toEqual({
      id: 'm',
      kind: 'solid',
      props: { op: 'move', target: 'box', vertices: '0.5,0.5,-0.5 0.5,0.5,0.3', by: { x: 0, y: 0.25, z: 0 } },
    });
    expect(after.elements.box.hidden).toBe(true);
    // Deleting it takes the element it moved the corners of too: the two are one body.
    expect(Object.keys(applyIntent(after, { kind: 'delete', ids: ['m'] }).elements)).toEqual(['hole', 'other']);
    const layout = parts();
    expect(applyIntent(layout, { ...reshape, target: 'missing' })).toBe(layout);
    expect(applyIntent(layout, { ...reshape, id: 'box' })).toBe(layout);
  });

  test('a reshape of the corners a move left goes on with that move, unless the move was placed or built from', () => {
    const once = applyIntent(parts(), reshape);
    const landed = edge.map((corner) => ({ ...corner, y: corner.y + 0.25 }));
    const again = {
      kind: 'reshape',
      id: 'n',
      target: 'm',
      vertices: [...landed].reverse(),
      by: { x: 0.5, y: 0.25, z: 0 },
    } as const;
    expect(reshapedId(once, again)).toBe('m');
    const twice = applyIntent(once, again);
    expect(twice.elements.n).toBeUndefined();
    expect(twice.elements.m.props).toEqual({ ...once.elements.m.props, by: { x: 0.5, y: 0.5, z: 0 } });
    expect(twice.elements.m.hidden).toBeUndefined();

    // Other corners, or one fewer, are a move of their own over the first.
    const other = { ...again, vertices: landed.slice(0, 1) };
    expect(reshapedId(once, other)).toBe('n');
    const stacked = applyIntent(once, other);
    expect(stacked.elements.n.props?.target).toBe('m');
    expect(stacked.elements.m.hidden).toBe(true);
    expect(stacked.elements.m.props).toEqual(once.elements.m.props);

    // A move that was itself moved as an element keeps its corners where it was built, so the next stacks.
    const placed = applyIntent(once, { kind: 'move', ids: ['m'], delta: { x: 1, y: 0, z: 0 } });
    expect(reshapedId(placed, again)).toBe('n');
    // One another solid builds from stays as that solid reads it.
    const used = applyIntent(once, { kind: 'join', id: 'u', operands: ['m', 'other'] });
    expect(reshapedId(used, again)).toBe('n');
  });

  test('nothing is reshaped in 2D', () => {
    expect(isLayoutIntent(reshape, '2d')).toBe(false);
    const layout = flat();
    expect(applyIntent(layout, { ...reshape, target: 'a' })).toBe(layout);
    expect(isLayoutIntent({ ...reshape, by: { x: 0, y: 1 } }, '3d')).toBe(false);
  });

  const erase = { kind: 'erase', id: 'o', target: 'box', face: { x: 0, y: 1, z: 0 } } as const;

  test('erase adds an erase solid over its target with the face, and its region where it has one, and hides the target', () => {
    expect(isLayoutIntent(erase, '3d')).toBe(true);
    const after = applyIntent(parts(), erase);
    expect(after.elements.o).toEqual({
      id: 'o',
      kind: 'solid',
      props: { op: 'erase', target: 'box', face: { x: 0, y: 1, z: 0 } },
    });
    expect(after.elements.box.hidden).toBe(true);
    const corner = [
      { x: 0.5, y: 0.5, z: 0 },
      { x: 0.5, y: 0.5, z: 0.1 + 0.2 },
      { x: 0, y: 0.5, z: 0.5 },
    ];
    expect(applyIntent(parts(), { ...erase, profile: corner }).elements.o.props).toEqual({
      op: 'erase',
      target: 'box',
      face: { x: 0, y: 1, z: 0 },
      profile: '0.5,0.5,0 0.5,0.5,0.3 0,0.5,0.5',
    });
    // A ring of fewer than three points bounds nothing, so the whole face is erased.
    expect(applyIntent(parts(), { ...erase, profile: corner.slice(0, 2) }).elements.o.props).toEqual(
      after.elements.o.props,
    );
    // Deleting it takes the element it erased the face of too: the two are one body.
    expect(Object.keys(applyIntent(after, { kind: 'delete', ids: ['o'] }).elements)).toEqual(['hole', 'other']);
    // A second face erased stacks over the first, which is then the one hidden.
    const twice = applyIntent(after, { ...erase, id: 'p', target: 'o', face: { x: 1, y: 0, z: 0 } });
    expect(twice.elements.o.hidden).toBe(true);
    expect(twice.elements.p.props).toEqual({ op: 'erase', target: 'o', face: { x: 1, y: 0, z: 0 } });
    const layout = parts();
    expect(applyIntent(layout, { ...erase, target: 'missing' })).toBe(layout);
    expect(applyIntent(layout, { ...erase, id: 'box' })).toBe(layout);
  });

  test('nothing is erased in 2D', () => {
    expect(isLayoutIntent(erase, '2d')).toBe(false);
    const layout = flat();
    expect(applyIntent(layout, { ...erase, target: 'a' })).toBe(layout);
    expect(isLayoutIntent({ ...erase, face: { x: 0, y: 1 } }, '3d')).toBe(false);
  });

  test('drawn edges and the face between them are elements: a face goes with any of its edges and moves by them', () => {
    // A triangle on the ground: three edges, each about its own middle, and the face that names them.
    const edge = (id: string, center: Scene.Vec3, along: string): Scene.Element3D => ({
      id,
      kind: 'edge',
      center,
      props: { along },
    });
    const sketch = [
      edge('e1', { x: 1, y: 0, z: 0 }, '-1,0,0 1,0,0'),
      edge('e2', { x: 1, y: 0, z: 1 }, '1,0,-1 -1,0,1'),
      edge('e3', { x: 0, y: 0, z: 1 }, '0,0,1 0,0,-1'),
      { id: 'f', kind: 'face', props: { edges: 'e1 e2 e3' } },
    ] satisfies Scene.Element3D[];
    const drawn = applyIntent(parts(), {
      kind: 'batch',
      intents: sketch.map((element) => ({ kind: 'create', element })),
    });
    expect(isLayoutIntent({ kind: 'create', element: sketch[0] }, '3d')).toBe(true);
    expect(isLayoutIntent({ kind: 'create', element: sketch[3] }, '3d')).toBe(true);
    expect(drawn.elements.f).toEqual(sketch[3]);

    // Deleting an edge takes the face it bounds, and leaves the other edges.
    const open = applyIntent(drawn, { kind: 'delete', ids: ['e2'] });
    expect(Object.keys(open.elements).sort()).toEqual(['box', 'e1', 'e3', 'hole', 'other']);
    // Deleting the face leaves its edges.
    const bare = applyIntent(drawn, { kind: 'delete', ids: ['f'] });
    expect(Object.keys(bare.elements).sort()).toEqual(['box', 'e1', 'e2', 'e3', 'hole', 'other']);

    // A face has no place of its own: moved, its edges move, each once even where one is moved with it.
    const moved = applyIntent(drawn, { kind: 'move', ids: ['f', 'e1'], delta: { x: 0, y: 2, z: 0 } });
    expect(moved.elements.f).toEqual(sketch[3]);
    expect(['e1', 'e2', 'e3'].map((id) => moved.elements[id].center?.y)).toEqual([2, 2, 2]);
    // A fractional move shifts every edge by the same step: 0.0005 rounded on its own lifts 0 to 0.001 but leaves 0.5.
    const thin = applyIntent(parts(), {
      kind: 'batch',
      intents: [
        edge('t1', { x: 0, y: 0, z: 0 }, '0,0,-1 0,0,1'),
        edge('t2', { x: 0.5, y: 0, z: 0.5 }, '-0.5,0,0.5 0.5,0,-0.5'),
        edge('t3', { x: 0.5, y: 0, z: -0.5 }, '0.5,0,0.5 -0.5,0,-0.5'),
        { id: 't', kind: 'face', props: { edges: 't1 t2 t3' } },
      ].map((element) => ({ kind: 'create', element })),
    });
    const nudged = applyIntent(thin, { kind: 'move', ids: ['t'], delta: { x: 0.0005, y: 0, z: 0 } });
    expect(['t1', 't2', 't3'].map((id) => nudged.elements[id].center?.x)).toEqual([0.001, 0.501, 0.501]);
    // Turned or resized about each edge's own middle the edges would come apart, so a face is neither.
    expect(applyIntent(drawn, { kind: 'rotate', ids: ['f'], delta: { x: 0, y: 90, z: 0 } })).toBe(drawn);
    expect(applyIntent(drawn, { kind: 'scale', ids: ['f'], factor: { x: 2, y: 2, z: 2 } })).toBe(drawn);

    // Neither has a volume, so no solid is built from one.
    const extrude = { kind: 'extrude', id: 's', target: 'f', face: { x: 0, y: 1, z: 0 }, distance: 1 } as const;
    expect(applyIntent(drawn, extrude)).toBe(drawn);
    expect(applyIntent(drawn, { ...extrude, target: 'e1' })).toBe(drawn);
    expect(applyIntent(drawn, { kind: 'join', id: 's', operands: ['box', 'f'] })).toBe(drawn);
    expect(applyIntent(drawn, { kind: 'erase', id: 's', target: 'f', face: { x: 0, y: 1, z: 0 } })).toBe(drawn);
  });

  describe('shell', () => {
    // An edge stored as the canvas draws one: about its middle.
    const segment = (id: string, from: Scene.Vec3, to: Scene.Vec3): Scene.Element3D => {
      const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, z: (from.z + to.z) / 2 };
      const about = (point: Scene.Vec3) => `${point.x - center.x},${point.y - center.y},${point.z - center.z}`;
      return { id, kind: 'edge', center, props: { along: `${about(from)} ${about(to)}` } };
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
    const pyramid = (extra: Scene.Element3D[] = []) =>
      layout3D('l', [
        cube('box'),
        ...sheets.map((index) => segment(`r${index}`, corners[index], corners[(index + 1) % 4])),
        ...sheets.map((index) => segment(`s${index}`, corners[index], apex)),
        ...sheets.map((index): Scene.Element3D => ({
          id: `f${index}`,
          kind: 'face',
          props: { edges: `r${index} s${(index + 1) % 4} s${index}` },
        })),
        ...extra,
      ]);
    const faces = sheets.map((index) => `f${index}`);
    const edges = [...sheets.map((index) => `r${index}`), ...sheets.map((index) => `s${index}`)];

    test('a shell over faces that close but for one flat rim is a solid that hides them and their edges', () => {
      const intent = { kind: 'shell', id: 'p', faces } as const;
      expect(isLayoutIntent(intent, '3d')).toBe(true);
      expect(isLayoutIntent(intent, '2d')).toBe(false);
      const made = applyIntent(pyramid(), intent);
      expect(made.elements.p).toEqual({ id: 'p', kind: 'solid', props: { op: 'shell', operands: 'f0 f1 f2 f3' } });
      expect([...faces, ...edges].filter((id) => !made.elements[id].hidden)).toEqual([]);
      expect(made.elements.box.hidden).toBeUndefined();
    });

    test('faces that close with no rim are a shell too', () => {
      const cap: Scene.Element3D = { id: 'cap', kind: 'face', props: { edges: 'r0 r1 r2 r3' } };
      const made = applyIntent(pyramid([cap]), { kind: 'shell', id: 'p', faces: [...faces, 'cap'] });
      expect(made.elements.p?.props?.operands).toBe('f0 f1 f2 f3 cap');
    });

    test('faces whose edges each are named twice are refused where an edge was moved off its corners', () => {
      const cap: Scene.Element3D = { id: 'cap', kind: 'face', props: { edges: 'r0 r1 r2 r3' } };
      const layout = applyIntent(pyramid([cap]), { kind: 'move', ids: ['s0'], delta: { x: 3, y: 0, z: 0 } });
      expect(closesShell(layout.elements, [...faces, 'cap'])).toBe(false);
      expect(applyIntent(layout, { kind: 'shell', id: 'p', faces: [...faces, 'cap'] })).toBe(layout);
    });

    test('deleting a shell draws its faces and their edges again', () => {
      const made = applyIntent(pyramid(), { kind: 'shell', id: 'p', faces });
      const after = applyIntent(made, { kind: 'delete', ids: ['p'] });
      expect(after.elements.p).toBeUndefined();
      expect([...faces, ...edges].filter((id) => after.elements[id]?.hidden !== undefined)).toEqual([]);
    });

    test('an edge another face also bounds stays drawn, so that face keeps its side', () => {
      const ground: Scene.Element3D[] = [
        segment('g1', corners[0], { x: 0, y: 2, z: -3 }),
        segment('g2', { x: 0, y: 2, z: -3 }, corners[1]),
        { id: 'g', kind: 'face', props: { edges: 'r0 g2 g1' } },
      ];
      const made = applyIntent(pyramid(ground), { kind: 'shell', id: 'p', faces });
      expect(edges.filter((id) => !made.elements[id].hidden)).toEqual(['r0']);
      expect(made.elements.g.hidden).toBeUndefined();
    });

    test('closesShell answers what the intent accepts, so an editor can ask before it offers one', () => {
      const layout = pyramid();
      expect(closesShell(layout.elements, faces)).toBe(true);
      expect(closesShell(layout.elements, faces.slice(0, 3))).toBe(false);
      expect(closesShell(layout.elements, [])).toBe(false);
    });

    test('faces that bound no solid are refused', () => {
      const layout = pyramid();
      // Three sheets leave a rim that climbs to the apex, which no flat cap closes.
      expect(applyIntent(layout, { kind: 'shell', id: 'p', faces: faces.slice(0, 3) })).toBe(layout);
      expect(applyIntent(layout, { kind: 'shell', id: 'p', faces: [...faces, 'f0'] })).toBe(layout);
      expect(applyIntent(layout, { kind: 'shell', id: 'p', faces: [...faces, 'box'] })).toBe(layout);
      expect(applyIntent(layout, { kind: 'shell', id: 'p', faces: ['f0'] })).toBe(layout);
      expect(applyIntent(layout, { kind: 'shell', id: 'box', faces })).toBe(layout);
      // A face another shell already hides is not drawn, so it is not offered again.
      const made = applyIntent(layout, { kind: 'shell', id: 'p', faces });
      expect(applyIntent(made, { kind: 'shell', id: 'q', faces })).toBe(made);
    });
  });

  test('deleting an element takes the lines scored across its faces, and leaves those across another', () => {
    const score = (id: string, target: string): Scene.Element3D => ({
      id,
      kind: 'score',
      props: { target, face: { x: 0, y: 1, z: 0 }, along: '0,0.5,0.5 0.5,0.5,0' },
    });
    const scored = [score('s1', 'box'), score('s2', 'other')].reduce(
      (layout, element) => applyIntent(layout, { kind: 'create', element }),
      parts(),
    );
    expect(Object.keys(scored.elements)).toEqual(expect.arrayContaining(['s1', 's2']));
    const after = applyIntent(scored, { kind: 'delete', ids: ['box'] });
    expect(after.elements.s1).toBeUndefined();
    expect(after.elements.s2).toEqual(score('s2', 'other'));
  });

  test('deleting a solid built step by step over one element takes every step, down to one another solid uses', () => {
    // A box with an edge moved, its top then extruded and a face of that erased: three solids, each over the last.
    const moved = applyIntent(parts(), {
      kind: 'reshape',
      id: 'm',
      target: 'box',
      vertices: [{ x: 0.5, y: 0.5, z: -0.5 }],
      by: { x: 0, y: 0.25, z: 0 },
    });
    const pulled = applyIntent(moved, {
      kind: 'extrude',
      id: 'e',
      target: 'm',
      face: { x: 0, y: 1, z: 0 },
      distance: 1,
    });
    const opened = applyIntent(pulled, { kind: 'erase', id: 'o', target: 'e', face: { x: 1, y: 0, z: 0 } });
    expect(Object.keys(opened.elements).sort()).toEqual(['box', 'e', 'hole', 'm', 'o', 'other']);
    // Deleted, nothing of the body is left to be drawn in its place: not the step before, as an undo would leave.
    expect(Object.keys(applyIntent(opened, { kind: 'delete', ids: ['o'] }).elements)).toEqual(['hole', 'other']);
    // A join of the first step with another element still builds from it, so the delete stops there.
    const joined = applyIntent(opened, { kind: 'join', id: 'u', operands: ['m', 'other'] });
    const after = applyIntent(joined, { kind: 'delete', ids: ['o'] });
    expect(Object.keys(after.elements).sort()).toEqual(['box', 'hole', 'm', 'other', 'u']);
    expect(after.elements.m.hidden).toBe(true);
    // A join's operands are other bodies: deleting the join draws them again, and takes none of them.
    const apart = applyIntent(after, { kind: 'delete', ids: ['u'] });
    expect(Object.keys(apart.elements).sort()).toEqual(['box', 'hole', 'm', 'other']);
    expect([apart.elements.m.hidden, apart.elements.other.hidden, apart.elements.box.hidden]).toEqual([
      undefined,
      undefined,
      true,
    ]);
  });

  test('deleting a solid shows its operands again, unless another solid still uses them', () => {
    const joined = applyIntent(parts(), { kind: 'join', id: 'u', operands: ['box', 'other'] });
    const both = applyIntent(joined, {
      kind: 'extrude',
      id: 'e',
      target: 'box',
      face: { x: 1, y: 0, z: 0 },
      distance: 1,
    });
    const after = applyIntent(both, { kind: 'delete', ids: ['u'] });
    expect(after.elements.other.hidden).toBeUndefined();
    expect(after.elements.box.hidden).toBe(true);
  });

  test('a solid naming itself, a missing operand or an existing id is refused', () => {
    const layout = parts();
    expect(applyIntent(layout, { kind: 'join', id: 'u', operands: ['box', 'u'] })).toBe(layout);
    expect(applyIntent(layout, { kind: 'join', id: 'u', operands: ['box', 'missing'] })).toBe(layout);
    expect(applyIntent(layout, { kind: 'subtract', id: 'box', base: 'other', tool: 'hole' })).toBe(layout);
    expect(applyIntent(layout, { kind: 'join', id: 'u', operands: [] })).toBe(layout);
  });

  const flat = () =>
    layout2D('f', [
      { id: 'a', kind: 'rect', z: 'a1', center: { x: 0, y: 0 }, size: { width: 100, height: 60 } },
      { id: 'b', kind: 'ellipse', z: 'a3', center: { x: 60, y: 30 }, size: { width: 80, height: 80 } },
      { id: 'c', kind: 'rect', z: 'a2', center: { x: 0, y: 0 }, size: { width: 40, height: 40 }, rotation: 45 },
    ]);

  test('a 2D join is a solid framed by all its operands, on top of them; they are hidden', () => {
    expect(isLayoutIntent({ kind: 'join', id: 'u', operands: ['a', 'b'] }, '2d')).toBe(true);
    const joined = applyIntent(flat(), { kind: 'join', id: 'u', operands: ['a', 'b'] });
    expect(joined.elements.u).toEqual({
      id: 'u',
      kind: 'solid',
      z: 'a3',
      center: { x: 25, y: 20 },
      size: { width: 150, height: 100 },
      props: { op: 'union', operands: 'a b' },
    });
    expect([joined.elements.a.hidden, joined.elements.b.hidden, joined.elements.c.hidden]).toEqual([
      true,
      true,
      undefined,
    ]);
    const restored = applyIntent(joined, { kind: 'delete', ids: ['u'] });
    expect([restored.elements.a.hidden, restored.elements.b.hidden]).toEqual([undefined, undefined]);
  });

  test("a 2D subtraction is framed by its base alone, where it was in the stack, and keeps the base's look", () => {
    const styled = applyIntent(flat(), { kind: 'update', id: 'a', path: ['overrides'], value: { color: 'red' } });
    const cut = applyIntent(styled, { kind: 'subtract', id: 'd', base: 'a', tool: 'b' });
    expect(cut.elements.d).toEqual({
      id: 'd',
      kind: 'solid',
      z: 'a1',
      center: { x: 0, y: 0 },
      size: { width: 100, height: 60 },
      overrides: { color: 'red' },
      props: { op: 'difference', operands: 'a b' },
    });
  });

  test('a 2D subtraction of several tools is still framed by its base', () => {
    const cut = applyIntent(flat(), { kind: 'subtract', id: 'd', base: 'a', tool: 'b', tools: ['c'] });
    expect(cut.elements.d).toMatchObject({
      center: { x: 0, y: 0 },
      size: { width: 100, height: 60 },
      props: { op: 'difference', operands: 'a b c' },
    });
    expect([cut.elements.a.hidden, cut.elements.b.hidden, cut.elements.c.hidden]).toEqual([true, true, true]);
  });

  test('a turned operand is measured as it stands', () => {
    const bounds = solidBounds2D('union', [flat().elements.c]);
    expect(bounds?.width).toBeCloseTo(40 * Math.SQRT2, 2);
    expect(bounds?.x).toBeCloseTo(-20 * Math.SQRT2, 2);
    expect(solidBounds2D('difference', [flat().elements.a, undefined])).toEqual({
      x: -50,
      y: -30,
      width: 100,
      height: 60,
    });
    expect(solidBounds2D('union', [flat().elements.a, { center: { x: 0, y: 0 } }])).toBeUndefined();
  });

  test('operands the layout cannot measure still make a solid, with no frame; nothing is extruded in 2D', () => {
    // Placed objects take their size from the model, which a layout alone does not hold.
    const layout = layout2D('f', [
      { id: 'r', object: 'box', center: { x: 0, y: 0 } },
      { id: 's', object: 'box', center: { x: 50, y: 0 } },
    ]);
    const joined = applyIntent(layout, { kind: 'join', id: 'u', operands: ['r', 's'] });
    expect(joined.elements.u).toEqual({ id: 'u', kind: 'solid', props: { op: 'union', operands: 'r s' } });
    expect([joined.elements.r.hidden, joined.elements.s.hidden]).toEqual([true, true]);
    expect(
      isLayoutIntent({ kind: 'extrude', id: 'e', target: 'r', face: { x: 0, y: 1, z: 0 }, distance: 1 }, '2d'),
    ).toBe(false);
  });

  test('the ids a solid names are read from its operands', () => {
    expect(solidOperands('a  b c')).toEqual(['a', 'b', 'c']);
    expect(solidOperands(undefined)).toEqual([]);
  });

  test('a layout intent writes 2D layout fields in the same batch as the elements, and unsets one with undefined', () => {
    const layout = layout2D('l', [{ id: 'a', kind: 'rect', center: { x: 0, y: 0 } }]);
    const constraints: Scene.Constraint[] = [{ subject: 'a', relation: 'right-of', object: 'b' }];
    const lattice = { width: 256, height: 128, gutterX: 128, gutterY: 64 };
    const after = applyIntent(layout, {
      kind: 'batch',
      intents: [
        { kind: 'move', ids: ['a'], delta: { x: 10, y: 0 } },
        { kind: 'layout', patch: { constraints } },
        { kind: 'layout', patch: { lattice } },
      ],
    });
    expect(after.elements.a.center).toEqual({ x: 10, y: 0 });
    expect(after.constraints).toEqual(constraints);
    expect(after.lattice).toEqual(lattice);
    const unset = applyIntent(after, { kind: 'layout', patch: { lattice: undefined } });
    expect('lattice' in unset).toBe(false);
    expect(unset.constraints).toEqual(constraints);
    // A patch to the values already there changes nothing.
    expect(applyIntent(after, { kind: 'layout', patch: { constraints: [...constraints] } })).toBe(after);
  });

  test("a layout intent writes the layout's kind, name and anonymity, so a layout the canvas creates keeps what it is", () => {
    const layout = layout2D('g', []);
    const composite = applyIntent(layout, {
      kind: 'layout',
      patch: { kind: 'composite', anonymous: true, name: 'Group' },
    });
    expect(composite).toMatchObject({ kind: 'composite', anonymous: true, name: 'Group' });
    expect('anonymous' in applyIntent(composite, { kind: 'layout', patch: { anonymous: undefined } })).toBe(false);
  });

  test('layout intents carry 2D fields only', () => {
    const patch = { kind: 'layout', patch: { constraints: [] } };
    expect(isLayoutIntent(patch, '2d')).toBe(true);
    expect(isLayoutIntent(patch, '3d')).toBe(false);
    const solid = layout3D('l', [cube('a')]);
    expect(applyIntent(solid, { kind: 'layout', patch: { constraints: [] } })).toBe(solid);
  });
});

describe('layoutChanges', () => {
  test('one batch takes a 2D layout to another: creates, updates and deletes, and applying it reproduces the target', () => {
    const before = layout2D('l', [
      { id: 'a', kind: 'rect', center: { x: 0, y: 0 } },
      { id: 'b', kind: 'rect', center: { x: 64, y: 0 } },
    ]);
    const after = layout2D('l', [
      { id: 'a', kind: 'rect', center: { x: 32, y: 0 }, dsl: { object: 'pm', element: 'box' } },
      { id: 'c', kind: 'ellipse', center: { x: 0, y: 64 } },
    ]);
    const intent = layoutChanges(before.elements, after.elements);
    expect(intent.kind).toBe('batch');
    expect(applyIntent(before, intent).elements).toEqual(after.elements);
    expect(layoutChanges(after.elements, after.elements)).toEqual({ kind: 'batch', intents: [] });
  });

  test('a link re-attached off an element that goes is kept: it is updated before the element is deleted', () => {
    // A and B grouped under G: the link from X that ended at A now ends at G, on the port named by A.
    const before = layout2D('l', [
      { id: 'a', kind: 'rect', center: { x: 0, y: 0 } },
      { id: 'b', kind: 'rect', center: { x: 64, y: 0 } },
      { id: 'x', kind: 'rect', center: { x: 256, y: 0 } },
      { id: 'xa', kind: 'link', source: { node: 'x' }, target: { node: 'a' } },
      { id: 'ab', kind: 'link', source: { node: 'a' }, target: { node: 'b' } },
    ]);
    const after = layout2D('l', [
      { id: 'g', kind: 'rect', center: { x: 32, y: 0 } },
      { id: 'x', kind: 'rect', center: { x: 256, y: 0 } },
      { id: 'xa', kind: 'link', source: { node: 'x' }, target: { node: 'g', port: 'a' } },
    ]);
    const applied = applyIntent(before, layoutChanges(before.elements, after.elements)).elements;
    expect(applied).toEqual(after.elements);
    // The link wholly inside the group went with the shapes; the one across its edge did not.
    expect([applied.xa?.target, applied.ab]).toEqual([{ node: 'g', port: 'a' }, undefined]);
  });

  test('the same helper diffs 3D layouts, so both dimensions write through one intent vocabulary', () => {
    const before = layout3D('l', [cube('a'), cube('b', 1)]);
    const after = layout3D('l', [cube('a', 2)]);
    expect(applyIntent(before, layoutChanges(before.elements, after.elements)).elements).toEqual(after.elements);
  });
});
