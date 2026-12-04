//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type HullNode, type HullShape, type Link, type Node, type Point, isHullNode } from '@dxos/scene';

import { defaultNodeRegistry } from '../components/index.ts';
import { type RenderList2D } from '../model/index.ts';
import { insertNode } from './edits.ts';
import { wallCrossings } from './gutter-route.ts';
import {
  HULL_MARGIN,
  HULL_STYLE,
  type Wall,
  enclose,
  fitHulls,
  freeCellNear,
  hullAt,
  hullMembers,
  hullOutline,
  hullRegions,
  hullTiles,
  joinHull,
  tilesOutline,
} from './hull.ts';
import { type LatticeSpec, cellBounds, coveredCells } from './lattice.ts';
import { latticeEnds, latticeRoute } from './route.ts';
import { createNode } from './shapes.ts';

// The lattice these positions are worked out on: a pitch of 384 by 192.
const spec: LatticeSpec = { width: 256, height: 128, gutterX: 128, gutterY: 64 };

/** A one-cell shape on the lattice, inside the hull `parent` when it names one. */
const cell = (id: string, col: number, row: number, parent?: string): Node => {
  const { x, y, width, height } = cellBounds({ col, row, spanX: 1, spanY: 1 }, spec);
  return {
    ...createNode({
      kind: 'rect',
      id,
      z: id,
      center: { x: x + width / 2, y: y + height / 2 },
      size: { width, height },
    }),
    ...(parent ? { parent } : {}),
  };
};

/** A hull that names its border: a perimeter unless told, which is what most of these tests are about. */
const hull = (id: string, shape: HullShape = 'perimeter', parent?: string): HullNode => ({
  ...createNode({ kind: 'hull', id, z: `0${id}`, center: { x: 0, y: 0 }, size: { width: 10, height: 10 } }),
  kind: 'hull',
  shape,
  ...(parent ? { parent } : {}),
});

/** A hull drawn `count` grid cells inside its line; any other node as it is. */
const inset = (node: Node, count: number): Node => {
  if (!isHullNode(node)) {
    return node;
  }
  const drawn: HullNode = { ...node, inset: count };
  return drawn;
};

const sceneOf = (nodes: readonly Node[], links: readonly Link[] = []): RenderList2D => ({
  id: 'root',
  nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
  links: Object.fromEntries(links.map((link) => [link.id, link])),
});

const smart = (id: string, source: string, target: string): Link => ({
  kind: 'link',
  path: 'smart',
  id,
  z: `z${id}`,
  source: { node: source },
  target: { node: target },
});

/** The points a smart link's gutter route runs through, its two ports included. */
const routeOf = (nodes: readonly Node[], link: Link): Point[] => {
  const scene = sceneOf(nodes, [link]);
  return latticeEnds(scene, defaultNodeRegistry, link, latticeRoute(scene, spec))?.points ?? [];
};

/** Whether any run of the route lies on a wall. */
const onWall = (route: readonly Point[], walls: readonly Wall[]): boolean =>
  route.slice(1).some((to, index) => {
    const from = route[index];
    return walls.some((wall) =>
      wall.from.y === wall.to.y
        ? from.y === to.y &&
          from.y === wall.from.y &&
          Math.min(from.x, to.x) < Math.max(wall.from.x, wall.to.x) &&
          Math.max(from.x, to.x) > Math.min(wall.from.x, wall.to.x)
        : from.x === to.x &&
          from.x === wall.from.x &&
          Math.min(from.y, to.y) < Math.max(wall.from.y, wall.to.y) &&
          Math.max(from.y, to.y) > Math.min(wall.from.y, wall.to.y),
    );
  });

// An L of three shapes inside the hull H, and two outside it:
//
//   col   0   1   2   3
//   row 0 A   B   .   X
//   row 1 C   .   .   Y
const corner = (shape?: HullShape) => [
  hull('h', shape),
  cell('a', 0, 0, 'h'),
  cell('b', 1, 0, 'h'),
  cell('c', 0, 1, 'h'),
  cell('x', 3, 0),
  cell('y', 3, 1),
];

describe('hull', () => {
  test('the nodes inside a hull are those of every hull inside it, and a loop of parents ends', ({ expect }) => {
    const nodes = [
      hull('outer'),
      hull('inner', undefined, 'outer'),
      cell('a', 0, 0, 'outer'),
      cell('b', 1, 0, 'inner'),
    ];
    expect(
      hullMembers(nodes, 'outer')
        .map((node) => node.id)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(hullMembers(nodes, 'inner').map((node) => node.id)).toEqual(['b']);
    const loop = [hull('p', undefined, 'q'), hull('q', undefined, 'p'), cell('a', 0, 0, 'p')];
    expect(hullMembers(loop, 'p').map((node) => node.id)).toEqual(['a']);
  });

  test('on a lattice a perimeter runs round its tiles along gutter centre lines', ({ expect }) => {
    const [h, ...rest] = corner();
    expect(isHullNode(h) && hullOutline([h, ...rest], h, spec)).toEqual([
      { x: -192, y: -96 },
      { x: 576, y: -96 },
      { x: 576, y: 96 },
      { x: 192, y: 96 },
      { x: 192, y: 288 },
      { x: -192, y: 288 },
    ]);
  });

  test('on a lattice a box bounds its tiles, the free one among them', ({ expect }) => {
    const [h, ...rest] = corner('box');
    expect(isHullNode(h) && hullOutline([h, ...rest], h, spec)).toEqual([
      { x: -192, y: -96 },
      { x: 576, y: -96 },
      { x: 576, y: 288 },
      { x: -192, y: 288 },
    ]);
  });

  test('a perimeter joins shapes standing apart, round a shape that is not inside it', ({ expect }) => {
    const apart = [hull('h'), cell('a', 0, 0, 'h'), cell('b', 2, 0, 'h')];
    const [h] = apart;
    expect(isHullNode(h) && [...hullTiles(apart, h, spec)].sort()).toEqual(['0,0', '1,0', '2,0']);
    const blocked = [...apart, cell('other', 1, 0)];
    const tiles = isHullNode(h) ? hullTiles(blocked, h, spec) : new Set<string>();
    expect(tiles.has('1,0')).toBe(false);
    // One row over and back: three tiles join the two.
    expect(tiles.size).toBe(5);
    expect(tilesOutline(tiles, spec).length).toBe(8);
  });

  test('off a lattice a box stands a margin off its nodes and a perimeter is their convex hull', ({ expect }) => {
    const at = (id: string, x: number, y: number): Node => ({
      ...createNode({ kind: 'rect', id, z: id, center: { x, y }, size: { width: 100, height: 50 } }),
      parent: 'h',
    });
    const members = [at('a', 0, 0), at('b', 300, 0), at('c', 0, 200)];
    const box = fitHulls(sceneOf([hull('h', 'box'), ...members])).nodes.h;
    expect([box.center, box.size]).toEqual([
      { x: 150, y: 100 },
      { width: 400 + 2 * HULL_MARGIN, height: 250 + 2 * HULL_MARGIN },
    ]);
    const fitted = fitHulls(sceneOf([hull('h'), ...members]));
    const perimeter = fitted.nodes.h;
    // The far corner of the box is cut off: the hull runs from B's corner to C's.
    expect(isHullNode(perimeter) && perimeter.points?.length).toBe(5);
    expect(isHullNode(perimeter) && perimeter.points?.some((point) => point.x === 1 && point.y === 1)).toBe(false);
    // A scene already fitted is the same scene, so nothing downstream redraws.
    expect(fitHulls(fitted)).toBe(fitted);
  });

  test('a hull that names no border is a box, and so is one made of a selection', ({ expect }) => {
    const { shape: _shape, ...unnamed } = hull('h');
    const nodes = [unnamed, ...corner().slice(1)];
    // The L's three tiles and the free one in its corner, as a box takes them.
    expect(hullTiles(nodes, unnamed, spec).size).toBe(4);
    const made = enclose(sceneOf([cell('a', 0, 0), cell('b', 1, 0), cell('c', 0, 1)]), ['a', 'b', 'c'], 'new', {
      lattice: spec,
    });
    const border = made?.nodes.new;
    expect(border && isHullNode(border) && [border.shape, border.points?.length]).toEqual([undefined, 4]);
  });

  test('a hull with nothing inside it keeps the frame it was given', ({ expect }) => {
    const scene = sceneOf([hull('h'), cell('a', 0, 0)]);
    expect(fitHulls(scene, spec)).toBe(scene);
  });
});

describe('enclose', () => {
  test('a new hull holds the nodes named, under everything, fitted as it is made', ({ expect }) => {
    const scene = sceneOf([cell('a', 0, 0), cell('b', 1, 0), cell('x', 3, 0)]);
    const made = enclose(scene, ['a', 'b'], 'h', { lattice: spec });
    const hull = made?.nodes.h;
    expect(hull && isHullNode(hull) && [hull.parent, hull.overrides]).toEqual([undefined, HULL_STYLE]);
    expect([made?.nodes.a.parent, made?.nodes.b.parent, made?.nodes.x.parent]).toEqual(['h', 'h', undefined]);
    expect(Object.values(made?.nodes ?? {}).every((node) => node.id === 'h' || node.z > (hull?.z ?? ''))).toBe(true);
    // The two tiles of row 0.
    expect([hull?.center, hull?.size]).toEqual([
      { x: 192, y: 0 },
      { width: 768, height: 192 },
    ]);
  });

  test('a hull named goes in whole: it stands inside the new one, and keeps what is inside it', ({ expect }) => {
    // A and B in the hull H1, and C beside it: all four selected, as Select all leaves them.
    const scene = sceneOf([hull('h1'), cell('a', 0, 0, 'h1'), cell('b', 1, 0, 'h1'), cell('c', 0, 1)]);
    const made = enclose(scene, ['a', 'b', 'h1', 'c'], 'h2', { lattice: spec });
    expect(['a', 'b', 'c', 'h1', 'h2'].map((id) => made?.nodes[id].parent)).toEqual([
      'h1',
      'h1',
      'h2',
      'h2',
      undefined,
    ]);
    const nodes = Object.values(made?.nodes ?? {});
    expect(hullMembers(nodes, 'h1').map((node) => node.id)).toEqual(['a', 'b']);
    expect(
      hullMembers(nodes, 'h2')
        .map((node) => node.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
    // The outer hull is drawn under the inner, so the inner's border is not covered.
    expect((made?.nodes.h2.z ?? '') < (made?.nodes.h1.z ?? '')).toBe(true);
    // Each is fitted round what it holds: the inner the two tiles of row 0, the outer those and C's.
    expect(made?.nodes.h1.size).toEqual({ width: 768, height: 192 });
    expect(made?.nodes.h2.size).toEqual({ width: 768, height: 384 });
  });

  test('nodes of one hull are enclosed inside it; nodes of different hulls leave theirs', ({ expect }) => {
    const scene = sceneOf(corner());
    const inside = enclose(scene, ['a', 'b'], 'inner', { lattice: spec });
    expect(['a', 'b', 'c', 'inner', 'h'].map((id) => inside?.nodes[id].parent)).toEqual([
      'inner',
      'inner',
      'h',
      'h',
      undefined,
    ]);
    // Over the hull it stands in, and under everything else.
    const [outer, inner] = [inside?.nodes.h.z ?? '', inside?.nodes.inner.z ?? ''];
    expect(
      outer < inner && Object.values(inside?.nodes ?? {}).every((node) => isHullNode(node) || node.z > inner),
    ).toBe(true);
    expect(
      hullMembers(Object.values(inside?.nodes ?? {}), 'h')
        .map((node) => node.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);

    const across = enclose(scene, ['a', 'x'], 'new', { lattice: spec });
    expect(['a', 'x', 'new'].map((id) => across?.nodes[id].parent)).toEqual(['new', 'new', undefined]);
    expect(
      hullMembers(Object.values(across?.nodes ?? {}), 'h')
        .map((node) => node.id)
        .sort(),
    ).toEqual(['b', 'c']);
  });

  test('where no key fits its place, the stack is renumbered with the hull under what it holds', ({ expect }) => {
    /** The ids of a scene's nodes as they are painted, bottom first. */
    const painted = (scene: RenderList2D | undefined) =>
      Object.values(scene?.nodes ?? {})
        .sort((left, right) => (left.z < right.z ? -1 : left.z > right.z ? 1 : left.id < right.id ? -1 : 1))
        .map((node) => node.id);
    // The holder's key is `a` and its first shape's `a0`: no key lies between them.
    const outer: Node = { ...hull('h'), z: 'a' };
    const tight = sceneOf([outer, { ...cell('a', 0, 0, 'h'), z: 'a0' }, { ...cell('b', 1, 0, 'h'), z: 'b' }]);
    const inside = enclose(tight, ['a', 'b'], 'inner', { lattice: spec });
    expect(inside?.nodes.inner.parent).toBe('h');
    expect(painted(inside)).toEqual(['h', 'inner', 'a', 'b']);
    // The lowest key of the scene ends in a zero.
    const zero = sceneOf([
      { ...cell('a', 0, 0), z: 'a0' },
      { ...cell('b', 1, 0), z: 'b' },
    ]);
    expect(painted(enclose(zero, ['a', 'b'], 'new', { lattice: spec }))).toEqual(['new', 'a', 'b']);
    // A shape with no key at all, and an id that sorts before the hull's: a tie would paint the hull over it.
    const unkeyed = sceneOf([{ ...cell('a', 0, 0), z: '' }, cell('b', 1, 0)]);
    expect(painted(enclose(unkeyed, ['a', 'b'], 'new', { lattice: spec }))).toEqual(['new', 'a', 'b']);
    // Where a key does fit, nothing else is rekeyed.
    const plain = sceneOf([cell('a', 0, 0), cell('b', 1, 0)]);
    const made = enclose(plain, ['a', 'b'], 'new', { lattice: spec });
    expect([made?.nodes.a.z, made?.nodes.b.z]).toEqual([plain.nodes.a.z, plain.nodes.b.z]);
  });

  test('an empty hull inside a hull is inside its border on a lattice', ({ expect }) => {
    // The inner hull holds nothing and stands on the tile two along from the outer hull's one shape.
    const frame = cellBounds({ col: 2, row: 0, spanX: 1, spanY: 1 }, spec);
    const inner: HullNode = {
      ...hull('inner', 'box', 'outer'),
      center: { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 },
      size: { width: frame.width, height: frame.height },
    };
    const nodes = [hull('outer', 'box'), inner, cell('a', 0, 0, 'outer')];
    const [outer] = nodes;
    expect(isHullNode(outer) && [...hullTiles(nodes, outer, spec)].sort()).toEqual(['0,0', '1,0', '2,0']);
  });

  test('nothing is made of ids that are not nodes, or under an id that is taken', ({ expect }) => {
    const scene = sceneOf(corner());
    expect(enclose(scene, ['missing'], 'new')).toBeUndefined();
    expect(enclose(scene, ['a'], 'b')).toBeUndefined();
  });
});

describe('a hull drawn with its tool', () => {
  /** A hull as the tool lands it: its frame as it was drawn, from the top-left of one cell to the bottom-right of another. */
  const drawn = (id: string, from: readonly [number, number], to: readonly [number, number]): HullNode => {
    const [first, last] = [
      cellBounds({ col: from[0], row: from[1], spanX: 1, spanY: 1 }, spec),
      cellBounds({ col: to[0], row: to[1], spanX: 1, spanY: 1 }, spec),
    ];
    const [right, bottom] = [last.x + last.width, last.y + last.height];
    return {
      ...createNode({
        kind: 'hull',
        id,
        z: 'zz',
        center: { x: (first.x + right) / 2, y: (first.y + bottom) / 2 },
        size: { width: right - first.x, height: bottom - first.y },
      }),
      kind: 'hull',
    };
  };

  test('takes the shapes wholly inside its frame, as the command takes a selection', ({ expect }) => {
    const scene = sceneOf([cell('a', 0, 0), cell('b', 1, 0), cell('x', 3, 0)]);
    const made = insertNode(drawn('h', [0, 0], [1, 0]))(scene);
    expect(['a', 'b', 'x', 'h'].map((id) => made.nodes[id].parent)).toEqual(['h', 'h', undefined, undefined]);
    // The same hull the command makes of the same two shapes, before either is fitted.
    const commanded = enclose(scene, ['a', 'b'], 'h');
    expect(['a', 'b', 'x', 'h'].map((id) => commanded?.nodes[id].parent)).toEqual(['h', 'h', undefined, undefined]);
    expect(Object.values(made.nodes).every((node) => node.id === 'h' || node.z > made.nodes.h.z)).toBe(true);
  });

  test('drawn round a hull and a shape, it holds both and the hull keeps its own', ({ expect }) => {
    const scene = fitHulls(sceneOf([hull('h1'), cell('a', 0, 0, 'h1'), cell('b', 1, 0, 'h1'), cell('c', 0, 1)]));
    // The frame is drawn generously round the inner hull, whose border stands a margin off its shapes.
    const outer = drawn('h2', [-1, -1], [2, 2]);
    const made = insertNode(outer)(scene);
    expect(['a', 'b', 'c', 'h1', 'h2'].map((id) => made.nodes[id].parent)).toEqual(['h1', 'h1', 'h2', 'h2', undefined]);
    expect(made.nodes.h2.z < made.nodes.h1.z).toBe(true);
  });

  test('drawn round nothing over a shape whose key no key fits under, it is still painted under the shape', ({
    expect,
  }) => {
    // The frame covers half of A, so it holds nothing; A's key ends in a zero, or A has none.
    for (const z of ['a0', '']) {
      const scene = sceneOf([
        { ...cell('a', 0, 0), z },
        { ...cell('b', 3, 0), z: 'b' },
      ]);
      const frame = drawn('h', [0, 0], [0, 0]);
      const half: HullNode = { ...frame, size: { width: frame.size.width / 2, height: frame.size.height } };
      const made = insertNode(half)(scene);
      expect(made.nodes.a.parent).toBeUndefined();
      const painted = Object.values(made.nodes)
        .sort((left, right) => (left.z < right.z ? -1 : left.z > right.z ? 1 : left.id < right.id ? -1 : 1))
        .map((node) => node.id);
      expect(painted).toEqual(['h', 'a', 'b']);
    }
  });

  test('drawn round nothing, or round a locked shape alone, it stands empty where it was drawn', ({ expect }) => {
    const locked = { ...cell('a', 0, 0), locked: true };
    const scene = sceneOf([locked, cell('x', 3, 0)]);
    const frame = drawn('h', [0, 0], [1, 0]);
    const made = insertNode(frame)(scene);
    expect([made.nodes.a.parent, made.nodes.h.center, made.nodes.h.size]).toEqual([
      undefined,
      frame.center,
      frame.size,
    ]);
  });
});

describe('hull routing', () => {
  test('a link between two shapes inside a hull stays inside it', ({ expect }) => {
    const nodes = corner();
    const [region] = hullRegions(nodes, spec);
    const route = routeOf(nodes, smart('bc', 'b', 'c'));
    expect(route.length).toBeGreaterThan(1);
    expect(wallCrossings(route, region.walls)).toBe(0);
    expect(onWall(route, region.walls)).toBe(false);
    // The gutter between A's column and B's is the hull's edge below row 0, so the route runs down the track on the
    // hull's side of that border, a quarter of the gutter in from it.
    expect(route).toEqual([
      { x: 256, y: 0 },
      { x: 160, y: 0 },
      { x: 160, y: 192 },
      { x: 128, y: 192 },
    ]);
  });

  test('a link to a shape inside a hull crosses its border once', ({ expect }) => {
    const nodes = corner();
    const [region] = hullRegions(nodes, spec);
    for (const link of [smart('xb', 'x', 'b'), smart('yc', 'y', 'c'), smart('xc', 'x', 'c')]) {
      const route = routeOf(nodes, link);
      expect(route.length).toBeGreaterThan(1);
      expect(wallCrossings(route, region.walls)).toBe(1);
      expect(onWall(route, region.walls)).toBe(false);
    }
  });

  test('a link between two shapes outside a hull goes round it', ({ expect }) => {
    // A box over M (1, -1) and N (1, 1) holds the free tile between them, which the straight way from P to Q crosses.
    const nodes = [hull('g', 'box'), cell('m', 1, -1, 'g'), cell('n', 1, 1, 'g'), cell('p', 0, 0), cell('q', 2, 0)];
    const [region] = hullRegions(nodes, spec);
    const route = routeOf(nodes, smart('pq', 'p', 'q'));
    expect(route.length).toBeGreaterThan(2);
    expect(wallCrossings(route, region.walls)).toBe(0);
    expect(onWall(route, region.walls)).toBe(false);
    // Without the hull the same link runs straight across.
    expect(routeOf(nodes.slice(1), smart('pq', 'p', 'q'))).toEqual([
      { x: 128, y: 0 },
      { x: 640, y: 0 },
    ]);
  });

  test('a link with no hull to answer to routes as it did', ({ expect }) => {
    const nodes = corner().filter((node) => !isHullNode(node));
    expect(routeOf(nodes, smart('bc', 'b', 'c'))).toEqual([
      { x: 384, y: 64 },
      { x: 384, y: 192 },
      { x: 128, y: 192 },
    ]);
  });

  test('an inset border is drawn that many grid cells inside its gutter lines, short of the last before its shapes', ({
    expect,
  }) => {
    const [h, ...rest] = corner();
    const outline = (count: number) => {
      const drawn = inset(h, count);
      return isHullNode(drawn) ? hullOutline([drawn, ...rest], drawn, spec, 16) : [];
    };
    // One cell of 16 in from every run, the inner corner as square as the outer ones.
    expect(outline(1)).toEqual([
      { x: -176, y: -80 },
      { x: 560, y: -80 },
      { x: 560, y: 80 },
      { x: 176, y: 80 },
      { x: 176, y: 272 },
      { x: -176, y: 272 },
    ]);
    // The gutter is 128 across and 64 down, so three cells fit across and one down: a cell is left for the links.
    expect(outline(9)?.slice(0, 2)).toEqual([
      { x: -144, y: -80 },
      { x: 528, y: -80 },
    ]);
    expect(outline(0)).toEqual(isHullNode(h) && hullOutline([h, ...rest], h, spec));
  });

  test('off a lattice an inset takes its grid cells off the margin, down to the shapes themselves', ({ expect }) => {
    const member: Node = {
      ...createNode({ kind: 'rect', id: 'a', z: 'a', center: { x: 0, y: 0 }, size: { width: 100, height: 50 } }),
      parent: 'h',
    };
    const sized = (count: number) => {
      const scene = sceneOf([inset(hull('h', 'box'), count), member]);
      return fitHulls(scene, undefined, 12).nodes.h.size;
    };
    expect([sized(0), sized(1), sized(5)]).toEqual([
      { width: 100 + 2 * HULL_MARGIN, height: 50 + 2 * HULL_MARGIN },
      { width: 100 + 2 * (HULL_MARGIN - 12), height: 50 + 2 * (HULL_MARGIN - 12) },
      { width: 100, height: 50 },
    ]);
  });

  test('a link inside an inset hull runs between the border as drawn and the shapes', ({ expect }) => {
    const [h, ...rest] = corner();
    const fitted = fitHulls(sceneOf([inset(h, 1), ...rest]), spec, 16);
    const nodes = Object.values(fitted.nodes);
    const [region] = hullRegions(nodes, spec);
    // Each wall is where the border is drawn, and says how far inside its gutter line that is.
    expect(region.walls.map((wall) => wall.inset)).toEqual(Array.from({ length: 6 }, () => 16));
    expect(region.walls[0]).toMatchObject({ from: { x: -176, y: -80 }, to: { x: 560, y: -80 } });
    // Down the gutter between A's column and B's the border is at 176, so the track inside it is at 152, halfway to
    // C's edge at 128, where it was at 160 with the border on the line.
    const route = latticeEnds(fitted, defaultNodeRegistry, smart('bc', 'b', 'c'), latticeRoute(fitted, spec))?.points;
    expect(route).toEqual([
      { x: 256, y: 0 },
      { x: 152, y: 0 },
      { x: 152, y: 192 },
      { x: 128, y: 192 },
    ]);
    // A link from outside still crosses the border once.
    const across = latticeEnds(fitted, defaultNodeRegistry, smart('xb', 'x', 'b'), latticeRoute(fitted, spec))?.points;
    expect(wallCrossings(across ?? [], region.walls)).toBe(1);
  });

  test('an inset hull leaves its gutter line to the links outside it', ({ expect }) => {
    // P stands in the notch under B, and Q beside B, both outside the hull; R, under Q, is in the way of a straight run.
    const [h, ...rest] = corner();
    const others = [cell('p', 1, 1), cell('q', 2, 0), cell('r', 2, 1)];
    const routed = (count: number) => {
      const fitted = fitHulls(sceneOf([inset(h, count), ...rest, ...others]), spec, 16);
      const [region] = hullRegions(Object.values(fitted.nodes), spec);
      const points = latticeEnds(
        fitted,
        defaultNodeRegistry,
        smart('pq', 'p', 'q'),
        latticeRoute(fitted, spec),
      )?.points;
      return { points: points ?? [], region };
    };
    // Inset, the border beside B is at 560, so the link runs up the gutter's centre line at 576, as it would with no
    // hull there.
    const clear = routed(1);
    expect(clear.points).toEqual([
      { x: 512, y: 192 },
      { x: 576, y: 192 },
      { x: 576, y: 0 },
      { x: 640, y: 0 },
    ]);
    expect([wallCrossings(clear.points, clear.region.walls), onWall(clear.points, clear.region.walls)]).toEqual([
      0,
      false,
    ]);
    // On the line, the border takes it, and the link keeps to the track a quarter of the gutter outside it.
    const pushed = routed(0);
    expect(pushed.points).toEqual([
      { x: 512, y: 192 },
      { x: 608, y: 192 },
      { x: 608, y: 0 },
      { x: 640, y: 0 },
    ]);
    expect([wallCrossings(pushed.points, pushed.region.walls), onWall(pushed.points, pushed.region.walls)]).toEqual([
      0,
      false,
    ]);
  });
});

describe('joining a hull', () => {
  /** The centre of the lattice cell at `col`, `row`. */
  const centreOf = (col: number, row: number): Point => {
    const { x, y, width, height } = cellBounds({ col, row, spanX: 1, spanY: 1 }, spec);
    return { x: x + width / 2, y: y + height / 2 };
  };

  test('the hull under a point is the innermost, and never one being moved or inside one', ({ expect }) => {
    const nodes = [hull('outer'), hull('inner', 'box', 'outer'), cell('a', 0, 0, 'outer'), cell('b', 1, 0, 'inner')];
    const scene = fitHulls(sceneOf(nodes), spec);
    expect(hullAt(scene, centreOf(1, 0), [])).toBe('inner');
    expect(hullAt(scene, centreOf(0, 0), [])).toBe('outer');
    expect(hullAt(scene, centreOf(1, 0), ['inner'])).toBe('outer');
    expect(hullAt(scene, centreOf(1, 0), ['outer'])).toBeUndefined();
    expect(hullAt(scene, centreOf(5, 5), [])).toBeUndefined();
  });

  test('a point in the notch of a perimeter is outside it, and inside a box', ({ expect }) => {
    expect(hullAt(fitHulls(sceneOf(corner('perimeter')), spec), centreOf(1, 1), [])).toBeUndefined();
    expect(hullAt(fitHulls(sceneOf(corner('box')), spec), centreOf(1, 1), [])).toBe('h');
  });

  test('a node joins a hull or leaves every hull, and one carried by another stays with it', ({ expect }) => {
    const scene = sceneOf(corner());
    expect(joinHull(scene, ['x'], 'h').nodes.x.parent).toBe('h');
    expect(joinHull(scene, ['a'], undefined).nodes.a.parent).toBeUndefined();
    const nested = sceneOf([...corner(), hull('g', 'box', 'h'), cell('d', 1, 1, 'g')]);
    const moved = joinHull(nested, ['g', 'd'], undefined);
    expect([moved.nodes.g.parent, moved.nodes.d.parent]).toEqual([undefined, 'g']);
  });

  test('a node already in the hull, or locked, is left as it is', ({ expect }) => {
    const scene = sceneOf(corner());
    expect(joinHull(scene, ['a'], 'h')).toBe(scene);
    const locked = sceneOf([...corner().filter((node) => node.id !== 'x'), { ...cell('x', 3, 0), locked: true }]);
    expect(joinHull(locked, ['x'], 'h')).toBe(locked);
  });

  test('on a lattice a node put onto a member takes the free cell beside it nearest where it was put', ({ expect }) => {
    // X dropped onto A: the cell under A is C's, so it goes above A, nearer than the one to its left.
    const dropped = sceneOf(corner().map((node) => (node.id === 'x' ? { ...node, center: centreOf(0, 0) } : node)));
    const joined = joinHull(dropped, ['x'], 'h', spec);
    expect(joined.nodes.x.parent).toBe('h');
    expect(joined.nodes.x.center).toEqual(centreOf(0, -1));
    expect(joined.nodes.a.center).toEqual(centreOf(0, 0));
    // Dropped onto B, below its centre: the notch under B is free and nearer than the cell above.
    const below = { ...centreOf(1, 0), y: centreOf(1, 0).y + 40 };
    const notch = sceneOf(corner().map((node) => (node.id === 'x' ? { ...node, center: below } : node)));
    expect(joinHull(notch, ['x'], 'h', spec).nodes.x.center).toEqual(centreOf(1, 1));
  });

  test('a node put on a free cell keeps it', ({ expect }) => {
    const dropped = sceneOf(corner().map((node) => (node.id === 'x' ? { ...node, center: centreOf(1, 1) } : node)));
    expect(joinHull(dropped, ['x'], 'h', spec).nodes.x.center).toEqual(centreOf(1, 1));
  });

  test('the free cell nearest a drop is found by distance, however many rings out it lies', ({ expect }) => {
    // Columns 384 apart, rows 256: (0,7) is 1792 away and nearer than (5,0) at 1920, though three rings further out.
    const tall: LatticeSpec = { width: 256, height: 128, gutterX: 128, gutterY: 128 };
    const one = (col: number, row: number) => ({ col, row, spanX: 1, spanY: 1 });
    const occupied = new Map<string, string>();
    for (let row = -6; row <= 6; row++) {
      for (let col = -6; col <= 6; col++) {
        if (col !== 5 || row !== 0) {
          coveredCells(one(col, row)).forEach((key) => occupied.set(key, `n${col},${row}`));
        }
      }
    }
    for (let col = -7; col <= 7; col++) {
      coveredCells(one(col, -7)).forEach((key) => occupied.set(key, `n${col},-7`));
      if (col !== 0) {
        coveredCells(one(col, 7)).forEach((key) => occupied.set(key, `n${col},7`));
      }
    }
    const { x, y, width, height } = cellBounds(one(0, 0), tall);
    const centre = { x: x + width / 2, y: y + height / 2 };
    expect(freeCellNear(one(0, 0), centre, occupied, tall)).toEqual(one(0, 7));
  });
});
