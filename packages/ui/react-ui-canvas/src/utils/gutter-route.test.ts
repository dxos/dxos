//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Link, type Node } from '@dxos/scene';

import { defaultNodeRegistry } from '../components/index.ts';
import { type RenderList2D } from '../model/index.ts';
import { gutterRoute } from './gutter-route.ts';
import { type LatticeSpec, cellBounds } from './lattice.ts';
import { viewLinkGeometry } from './route.ts';
import { createLink, createNode } from './shapes.ts';

// The lattice these positions are worked out on: a pitch of 384 by 192.
const spec: LatticeSpec = { width: 256, height: 128, gutterX: 128, gutterY: 64 };

const cellNode = (id: string, col: number, row: number, spanX = 1, spanY = 1): Node => {
  const { x, y, width, height } = cellBounds({ col, row, spanX, spanY }, spec);
  return createNode({
    kind: 'rect',
    id,
    z: id,
    center: { x: x + width / 2, y: y + height / 2 },
    size: { width, height },
  });
};

// The Lattice story's layout: A, B, C down column -1; a free cell above D and E in column 0; F spanning
// rows -1..1 of column 1. Gutter centre lines sit at x = (k + 1/2) x 384 and y = (k + 1/2) x 192.
const nodes = [
  cellNode('a', -1, -1),
  cellNode('b', -1, 0),
  cellNode('c', -1, 1),
  cellNode('d', 0, 0),
  cellNode('e', 0, 1),
  cellNode('f', 1, -1, 1, 3),
];

describe('gutter route', () => {
  test('A bottom to E top runs through the gutters at right angles', ({ expect }) => {
    const route = gutterRoute(
      nodes,
      spec,
      { point: { x: -384, y: -128 }, side: 'bottom' },
      { point: { x: 0, y: 128 }, side: 'top' },
    );
    expect(route).toEqual([
      // Out of A's bottom port to the gutter below A, then along it to the column gutter.
      { x: -384, y: -128 },
      { x: -384, y: -96 },
      { x: -192, y: -96 },
      // Down the column gutter between B and D, to the gutter above E, then into E's top port.
      { x: -192, y: 96 },
      { x: 0, y: 96 },
      { x: 0, y: 128 },
    ]);
  });

  test('facing ports across one gutter join straight', ({ expect }) => {
    const route = gutterRoute(
      nodes,
      spec,
      { point: { x: -256, y: 0 }, side: 'right' },
      { point: { x: -128, y: 0 }, side: 'left' },
    );
    expect(route).toEqual([
      { x: -256, y: 0 },
      { x: -128, y: 0 },
    ]);
  });

  test('a gutter a shape spans is not a track', ({ expect }) => {
    // E's right port to F's left port: F covers the row gutters inside its span, so the route stays in the
    // column gutter between them rather than crossing F.
    const route = gutterRoute(
      nodes,
      spec,
      { point: { x: 128, y: 192 }, side: 'right' },
      { point: { x: 256, y: 192 }, side: 'left' },
    );
    expect(route).toEqual([
      { x: 128, y: 192 },
      { x: 256, y: 192 },
    ]);
    for (const point of route ?? []) {
      // Nothing of the route lies inside F (x 256..640, y -256..256).
      expect(point.x > 256 && point.x < 640 && point.y > -256 && point.y < 256).toBe(false);
    }
  });

  test('a route runs straight through free cells', ({ expect }) => {
    // A's right port to F's left side level with it: the cell between them (column 0, row -1) is free.
    const route = gutterRoute(
      nodes,
      spec,
      { point: { x: -256, y: -192 }, side: 'right' },
      { point: { x: 256, y: -192 }, side: 'left' },
    );
    expect(route).toEqual([
      { x: -256, y: -192 },
      { x: 256, y: -192 },
    ]);
  });

  test('a route still detours round an occupied cell', ({ expect }) => {
    // B's right port to F's left side level with it: D sits in between, so the run leaves for a gutter.
    const route = gutterRoute(
      nodes,
      spec,
      { point: { x: -256, y: 0 }, side: 'right' },
      { point: { x: 256, y: 0 }, side: 'left' },
    );
    expect(route?.length).toBeGreaterThan(2);
    for (const point of route ?? []) {
      // Nothing of the route lies inside D (x -128..128, y -64..64).
      expect(point.x > -128 && point.x < 128 && point.y > -64 && point.y < 64).toBe(false);
    }
  });

  test('a wall wider than the search margin is still routed round', ({ expect }) => {
    // Eleven cells wide across row 0, between two ends in column 0: the way round lies beyond its ends.
    const wall = cellNode('wall', -5, 0, 11, 1);
    const route = gutterRoute(
      [wall],
      spec,
      { point: { x: 0, y: -128 }, side: 'bottom' },
      { point: { x: 0, y: 128 }, side: 'top' },
    );
    expect(route).toBeDefined();
    const { x, y, width, height } = cellBounds({ col: -5, row: 0, spanX: 11, spanY: 1 }, spec);
    for (const [from, to] of (route ?? []).slice(1).map((point, index) => [route?.[index] ?? point, point])) {
      // No segment passes through the wall's interior.
      const crosses =
        Math.min(from.x, to.x) < x + width &&
        Math.max(from.x, to.x) > x &&
        Math.min(from.y, to.y) < y + height &&
        Math.max(from.y, to.y) > y;
      expect(crosses).toBe(false);
    }
  });

  test('a distant shape adds no lines to the search', ({ expect }) => {
    // A shape a million pitches away is no obstacle; the route between B and D is found as without it.
    const far = cellNode('far', 1_000_000, 1_000_000);
    const ends = [
      { point: { x: -256, y: 0 }, side: 'right' },
      { point: { x: -128, y: 0 }, side: 'left' },
    ] as const;
    const started = performance.now();
    const route = gutterRoute([...nodes, far], spec, ...ends);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(route).toEqual(gutterRoute(nodes, spec, ...ends));
  });

  test('a chain of abutting shapes does not widen a local search', ({ expect }) => {
    // A row of cells running far to the right, each within reach of the next: only a failed local search
    // may follow the chain, and B to D routes without it.
    const chain = Array.from({ length: 400 }, (_, index) => cellNode(`chain-${index}`, index, 3));
    const ends = [
      { point: { x: -256, y: 0 }, side: 'right' },
      { point: { x: -128, y: 0 }, side: 'left' },
    ] as const;
    const started = performance.now();
    const route = gutterRoute([...nodes, ...chain], spec, ...ends);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(route).toEqual(gutterRoute(nodes, spec, ...ends));
  });

  test('links sharing a gutter are nudged into separate lanes', ({ expect }) => {
    const scene: RenderList2D = { id: 's', nodes: Object.fromEntries(nodes.map((node) => [node.id, node])), links: {} };
    const link = (id: string, source: string, sourcePort: string, target: string, targetPort: string): Link =>
      createLink({
        path: 'smart',
        id,
        z: id,
        source: { node: source, port: sourcePort },
        target: { node: target, port: targetPort },
      });
    // Both run down the column gutter at x = -192 and along the row gutter at y = 96 into E's top side.
    const links = [link('ae', 'a', 's2', 'e', 'n2'), link('be', 'b', 'e2', 'e', 'n2')];
    const [first, second] = viewLinkGeometry(scene, defaultNodeRegistry, links, spec).map(({ path }) => path);
    // The vertical runs near the column gutter: each link has its own, a lane apart.
    const verticalX = (path: string) =>
      [...path.matchAll(/L (-?[\d.]+) (-?[\d.]+)/g)]
        .map((match) => Number(match[1]))
        .filter((x) => Math.abs(x + 192) <= 32);
    const lanes = new Set([...verticalX(first), ...verticalX(second)]);
    expect(lanes.size).toBeGreaterThanOrEqual(2);
    expect(first).not.toEqual(second);
  });
});

describe('links of a move in flight', () => {
  test('a lane is routed where its shapes land and stretched to where they are drawn', ({ expect }) => {
    const landed: RenderList2D = {
      id: 's',
      nodes: { a: cellNode('a', 0, 0), b: cellNode('b', 1, 1) },
      links: {},
    };
    const link = createLink({ path: 'smart', id: 'ab', z: 'ab', source: { node: 'a' }, target: { node: 'b' } });
    // B is drawn 40 px right and 30 px down of its cell, between cells.
    const b = landed.nodes.b;
    const drawn: RenderList2D = {
      ...landed,
      nodes: { ...landed.nodes, b: { ...b, center: { x: b.center.x + 40, y: b.center.y + 30 } } },
    };
    const [routed] = viewLinkGeometry(landed, defaultNodeRegistry, [link], spec);
    const [stretched] = viewLinkGeometry(landed, defaultNodeRegistry, [link], spec, undefined, drawn);
    const [plain] = viewLinkGeometry(drawn, defaultNodeRegistry, [link], spec);
    // The landed route keeps its start, and its end follows B.
    expect(stretched.source.point).toEqual(routed.source.point);
    expect(stretched.target.point).toEqual({ x: routed.target.point.x + 40, y: routed.target.point.y + 30 });
    // Between cells the link would otherwise take the plain route.
    expect(stretched.path).not.toEqual(plain.path);
  });
});
