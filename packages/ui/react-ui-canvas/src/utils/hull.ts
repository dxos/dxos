//
// Copyright 2026 DXOS.org
//

//
// Hull geometry: the border a hull draws round the nodes inside it. Off a lattice the border is the box that bounds
// them or their convex hull, a margin out. On a lattice it runs along gutter centre lines, round the tiles its nodes
// stand on: a tile is a cell and half of each gutter beside it, so the tiles cover the plane and a border between two
// of them splits the gutter into a track inside the hull and a track outside it.
//

import {
  type Bounds,
  DEFAULT_GRID,
  DEFAULT_HULL_SHAPE,
  type HullNode,
  type HullShape,
  type Node,
  type Point,
  type Style2D,
  isHullNode,
} from '@dxos/scene';

import { type RenderList2D } from '../model/index.ts';
import {
  type LatticeCell,
  type LatticeSpec,
  type Occupancy,
  cellBounds,
  collides,
  coveredCells,
  nearestFree,
  occupancy,
  onLattice,
  toCell,
} from './lattice.ts';
import { initialKeys, keyBetween, sortByZ, topZ } from './order.ts';
import { createNode, nodeBounds, resizeNode } from './shapes.ts';
import { restackZ } from './view-tree.ts';

/**
 * The look a hull is made with: an outline, dashed. An ordinary look rather than a guide's, which is dashed and
 * unfilled whatever it is set to, so a hull's border, fill and line are the ones its look asks for.
 */
export const HULL_STYLE: Style2D = { color: 'default/0', stroke: 'dashed' };

/**
 * A hull's name in scene px when its look sets no size: small, as a caption in the corner of its border, where a
 * shape's label fills the shape. The view draws it with the class of the same size (`text-sm`).
 */
export const HULL_FONT_SIZE = 14;

/** How far a hull's border stands off the nodes inside it where no lattice places it, in scene px. */
export const HULL_MARGIN = DEFAULT_GRID * 2;

/**
 * An axis-aligned run of a hull's border on a lattice, as it is drawn, with the hull on its right. `inset` is how
 * far inside its gutter's centre line the run is, in scene px; unset, it is on that line.
 */
export type Wall = { readonly from: Point; readonly to: Point; readonly inset?: number };

/** A hull's reach on a lattice: the tiles it covers and the runs of its border. */
export type HullRegion = { readonly id: string; readonly tiles: ReadonlySet<string>; readonly walls: readonly Wall[] };

/**
 * The borders a gutter route answers to. No route runs along a border, and each border has a track either side of
 * it; a route crosses only the borders that are not `closed` to it.
 */
export type HullWalls = {
  readonly borders: readonly Wall[];
  /** The borders of the hulls that hold both ends of the route or neither, which it therefore has no cause to cross. */
  readonly closed: readonly Wall[];
  /** The borders of the hulls that hold one end of the route, each of which it must cross, and should cross once. */
  readonly open: readonly Wall[];
  /** How many hulls hold one end of the route: the fewest borders any route between its ends can cross. */
  readonly least: number;
};

type Tile = { readonly col: number; readonly row: number };

const tileKey = ({ col, row }: Tile): string => `${col},${row}`;

const tileOf = (key: string): Tile => {
  const [col, row] = key.split(',').map(Number);
  return { col, row };
};

const NEIGHBOURS: readonly Tile[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

/** The nodes directly inside each hull, by the hull's id. */
const childrenOf = (nodes: readonly Node[]): Map<string, Node[]> => {
  const children = new Map<string, Node[]>();
  for (const node of nodes) {
    if (node.parent !== undefined) {
      children.set(node.parent, [...(children.get(node.parent) ?? []), node]);
    }
  }
  return children;
};

/**
 * The nodes inside a hull, through any hull inside it. A hull is not one of them: it stands nowhere of its own, only
 * round what is inside it. A hull named as its own ancestor is followed once, so the walk ends.
 */
export const hullMembers = (nodes: readonly Node[], hullId: string): Node[] => {
  const children = childrenOf(nodes);
  const seen = new Set<string>([hullId]);
  const members: Node[] = [];
  const visit = (id: string) => {
    for (const child of children.get(id) ?? []) {
      if (seen.has(child.id)) {
        continue;
      }
      seen.add(child.id);
      if (isHullNode(child)) {
        visit(child.id);
      } else {
        members.push(child);
      }
    }
  };
  visit(hullId);
  return members;
};

/** How many hulls a node is inside, counting each once. */
export const hullDepth = (nodes: Readonly<Record<string, Node>>, node: Node): number => {
  const seen = new Set<string>([node.id]);
  let depth = 0;
  for (let parent = node.parent; parent !== undefined && !seen.has(parent); parent = nodes[parent]?.parent) {
    seen.add(parent);
    depth++;
  }
  return depth;
};

/** Every tile a lattice node stands on. */
const nodeTiles = (node: Node, spec: LatticeSpec): Tile[] => {
  const { col, row, spanX, spanY } = toCell(nodeBounds(node), spec);
  return Array.from({ length: spanX * spanY }, (_, index) => ({
    col: col + (index % spanX),
    row: row + Math.floor(index / spanX),
  }));
};

/** The tile a lattice node is on (its first, for a node spanning several), which says which hulls it is inside. */
export const tileOfNode = (node: Node, spec: LatticeSpec): string => {
  const { col, row } = toCell(nodeBounds(node), spec);
  return tileKey({ col, row });
};

/** The groups of tiles joined edge to edge. */
const components = (tiles: ReadonlySet<string>): Set<string>[] => {
  const left = new Set(tiles);
  const groups: Set<string>[] = [];
  for (const start of tiles) {
    if (!left.has(start)) {
      continue;
    }
    const group = new Set<string>([start]);
    left.delete(start);
    for (const queue = [start]; queue.length > 0;) {
      const { col, row } = tileOf(queue.pop() ?? start);
      for (const step of NEIGHBOURS) {
        const next = tileKey({ col: col + step.col, row: row + step.row });
        if (left.has(next)) {
          left.delete(next);
          group.add(next);
          queue.push(next);
        }
      }
    }
    groups.push(group);
  }
  return groups;
};

/**
 * The shortest run of tiles from `from` to any tile of `to`, a tile at a time through those `open` lets it take, kept
 * within a tile of the two groups' bounds; the tiles strictly between them, or undefined when `open` leaves no way.
 */
const bridge = (
  from: ReadonlySet<string>,
  to: ReadonlySet<string>,
  open: (key: string) => boolean,
): string[] | undefined => {
  const all = [...from, ...to].map(tileOf);
  const [minCol, maxCol] = [Math.min(...all.map(({ col }) => col)) - 1, Math.max(...all.map(({ col }) => col)) + 1];
  const [minRow, maxRow] = [Math.min(...all.map(({ row }) => row)) - 1, Math.max(...all.map(({ row }) => row)) + 1];
  const previous = new Map<string, string | undefined>([...from].map((key) => [key, undefined]));
  const queue = [...from];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    const { col, row } = tileOf(current);
    for (const step of NEIGHBOURS) {
      const tile = { col: col + step.col, row: row + step.row };
      const next = tileKey(tile);
      if (previous.has(next) || tile.col < minCol || tile.col > maxCol || tile.row < minRow || tile.row > maxRow) {
        continue;
      }
      if (to.has(next)) {
        const path: string[] = [];
        for (let back: string | undefined = current; back !== undefined && !from.has(back); back = previous.get(back)) {
          path.push(back);
        }
        return path;
      }
      if (open(next)) {
        previous.set(next, current);
        queue.push(next);
      }
    }
  }
  return undefined;
};

/**
 * The tiles a hull covers on a lattice. A `box` covers the rectangle that bounds its nodes' tiles. A `perimeter`
 * covers just those tiles, joined into one piece where they stand apart by the shortest run of tiles between them,
 * through tiles no other node stands on where there is such a run.
 */
export const hullTiles = (nodes: readonly Node[], hull: HullNode, spec: LatticeSpec): Set<string> => {
  // A hull inside it that holds nothing has no shapes to stand for it, so it counts by the tiles its own frame is on.
  const empty = hullDescendants(nodes, hull.id).filter(
    (node) => isHullNode(node) && hullMembers(nodes, node.id).length === 0,
  );
  const members = [...hullMembers(nodes, hull.id).filter(onLattice), ...empty];
  const inside = new Set(members.map((member) => member.id));
  const tiles = new Set(members.flatMap((member) => nodeTiles(member, spec)).map(tileKey));
  if (tiles.size === 0) {
    return tiles;
  }
  if ((hull.shape ?? DEFAULT_HULL_SHAPE) === 'box') {
    const all = [...tiles].map(tileOf);
    const [minCol, maxCol] = [Math.min(...all.map(({ col }) => col)), Math.max(...all.map(({ col }) => col))];
    const [minRow, maxRow] = [Math.min(...all.map(({ row }) => row)), Math.max(...all.map(({ row }) => row))];
    for (let col = minCol; col <= maxCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        tiles.add(tileKey({ col, row }));
      }
    }
    return tiles;
  }
  const taken = new Set(
    nodes
      .filter((node) => onLattice(node) && !inside.has(node.id))
      .flatMap((node) => nodeTiles(node, spec))
      .map(tileKey),
  );
  for (let groups = components(tiles); groups.length > 1; groups = components(tiles)) {
    const [first, ...rest] = groups;
    const others = new Set(rest.flatMap((group) => [...group]));
    const path = bridge(first, others, (key) => !taken.has(key)) ?? bridge(first, others, () => true);
    // Groups are apart by at least a tile, so a run found always adds one and the loop ends.
    if (!path || path.length === 0) {
      break;
    }
    path.forEach((key) => tiles.add(key));
  }
  return tiles;
};

type Edge = { readonly from: Point; readonly to: Point };

const pointKey = ({ x, y }: Point): string => `${x},${y}`;

const ringArea = (ring: readonly Point[]): number =>
  Math.abs(
    ring.reduce((sum, point, index) => {
      const next = ring[(index + 1) % ring.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );

/** Drops the middle of any three points in a line, so only the corners of a closed ring remain. */
const corners = (ring: readonly Point[]): Point[] =>
  ring.filter((point, index) => {
    const before = ring[(index + ring.length - 1) % ring.length];
    const after = ring[(index + 1) % ring.length];
    return !((before.x === point.x && point.x === after.x) || (before.y === point.y && point.y === after.y));
  });

/**
 * The border of a set of tiles, as the corners of its outer ring in scene coordinates, clockwise: every edge lies on
 * a gutter centre line. A hole (a tile the set surrounds without covering) is not part of it.
 */
export const tilesOutline = (tiles: ReadonlySet<string>, spec: LatticeSpec): Point[] => {
  const [pitchX, pitchY] = [spec.width + spec.gutterX, spec.height + spec.gutterY];
  const edges: Edge[] = [];
  for (const key of tiles) {
    const { col, row } = tileOf(key);
    const [left, right] = [(col - 0.5) * pitchX, (col + 0.5) * pitchX];
    const [top, bottom] = [(row - 0.5) * pitchY, (row + 0.5) * pitchY];
    // Clockwise round the tile, so the set is on the right of every edge kept.
    if (!tiles.has(tileKey({ col, row: row - 1 }))) {
      edges.push({ from: { x: left, y: top }, to: { x: right, y: top } });
    }
    if (!tiles.has(tileKey({ col: col + 1, row }))) {
      edges.push({ from: { x: right, y: top }, to: { x: right, y: bottom } });
    }
    if (!tiles.has(tileKey({ col, row: row + 1 }))) {
      edges.push({ from: { x: right, y: bottom }, to: { x: left, y: bottom } });
    }
    if (!tiles.has(tileKey({ col: col - 1, row }))) {
      edges.push({ from: { x: left, y: bottom }, to: { x: left, y: top } });
    }
  }
  const leaving = new Map<string, Edge[]>();
  for (const edge of edges) {
    leaving.set(pointKey(edge.from), [...(leaving.get(pointKey(edge.from)) ?? []), edge]);
  }
  const used = new Set<Edge>();
  const rings: Point[][] = [];
  for (const start of edges) {
    if (used.has(start)) {
      continue;
    }
    const ring: Point[] = [];
    for (let edge: Edge | undefined = start; edge && !used.has(edge);) {
      used.add(edge);
      ring.push(edge.from);
      const heading = { x: Math.sign(edge.to.x - edge.from.x), y: Math.sign(edge.to.y - edge.from.y) };
      // Where two tiles meet at a corner only, the ring turns right, back round the tile it is on.
      const turn = (next: Edge) => {
        const way = { x: Math.sign(next.to.x - next.from.x), y: Math.sign(next.to.y - next.from.y) };
        return heading.x * way.y - heading.y * way.x;
      };
      edge = (leaving.get(pointKey(edge.to)) ?? [])
        .filter((next) => !used.has(next))
        .sort((left, right) => turn(right) - turn(left))[0];
    }
    rings.push(corners(ring));
  }
  return rings.sort((left, right) => ringArea(right) - ringArea(left))[0] ?? [];
};

/** The convex hull of `points`, clockwise on screen (Andrew's monotone chain). */
export const convexHull = (points: readonly Point[]): Point[] => {
  const sorted = [...points].sort((left, right) => left.x - right.x || left.y - right.y);
  const cross = (origin: Point, a: Point, b: Point) =>
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  const chain = (source: readonly Point[]) => {
    const kept: Point[] = [];
    for (const point of source) {
      while (kept.length >= 2 && cross(kept[kept.length - 2], kept[kept.length - 1], point) <= 0) {
        kept.pop();
      }
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
};

const grown = (bounds: Bounds, margin: number): Bounds => ({
  x: bounds.x - margin,
  y: bounds.y - margin,
  width: bounds.width + 2 * margin,
  height: bounds.height + 2 * margin,
});

const boundsCorners = ({ x, y, width, height }: Bounds): Point[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

const boundsOf = (points: readonly Point[]): Bounds => {
  const [left, right] = [Math.min(...points.map(({ x }) => x)), Math.max(...points.map(({ x }) => x))];
  const [top, bottom] = [Math.min(...points.map(({ y }) => y)), Math.max(...points.map(({ y }) => y))];
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** A hull's inset in scene px on a grid of `grid`: a whole number of its cells, and never an outset. */
const insetOf = (hull: HullNode, grid: number): number => Math.max(0, Math.round(hull.inset ?? 0)) * grid;

/**
 * How far inside its gutter line a lattice hull's border is drawn on each axis, in scene px: its inset, short of the
 * last grid cell before its nodes, which is left for the links inside it to run in.
 */
const latticeInset = (hull: HullNode, spec: LatticeSpec, grid: number): Point => ({
  x: Math.min(insetOf(hull, grid), Math.max(0, spec.gutterX / 2 - grid)),
  y: Math.min(insetOf(hull, grid), Math.max(0, spec.gutterY / 2 - grid)),
});

/**
 * A ring of right-angled runs, clockwise, drawn `inset` inside itself: each corner moves in from both of the runs
 * that meet at it, so a run keeps its direction and an inner corner is as square as an outer one.
 */
const insetRing = (ring: readonly Point[], inset: Point): Point[] =>
  inset.x === 0 && inset.y === 0
    ? [...ring]
    : ring.map((point, index) => {
        const before = ring[(index + ring.length - 1) % ring.length];
        const after = ring[(index + 1) % ring.length];
        // Clockwise, the inside is on the right of a run: below one heading right, left of one heading down.
        const inward = (from: Point, to: Point): Point => ({
          x: -Math.sign(to.y - from.y),
          y: Math.sign(to.x - from.x),
        });
        const [arriving, leaving] = [inward(before, point), inward(point, after)];
        return {
          x: point.x + (arriving.x + leaving.x) * inset.x,
          y: point.y + (arriving.y + leaving.y) * inset.y,
        };
      });

/**
 * A hull's border as the corners of a closed ring in scene coordinates; undefined while nothing is inside it. On a
 * lattice it follows the hull's tiles; off one, or where none of its nodes keeps to the lattice, it stands
 * `HULL_MARGIN` off the nodes directly inside it (a hull inside it counting by its own frame). Either way it is drawn
 * the hull's `inset` cells of `grid` inside that line, as far as its nodes allow.
 */
export const hullOutline = (
  nodes: readonly Node[],
  hull: HullNode,
  lattice?: LatticeSpec,
  grid = DEFAULT_GRID,
): Point[] | undefined => {
  if (lattice) {
    const tiles = hullTiles(nodes, hull, lattice);
    if (tiles.size > 0) {
      return insetRing(tilesOutline(tiles, lattice), latticeInset(hull, lattice, grid));
    }
  }
  const frames = nodes.filter((node) => node.parent === hull.id && node.id !== hull.id).map(nodeBounds);
  if (frames.length === 0) {
    return undefined;
  }
  const margin = Math.max(0, HULL_MARGIN - insetOf(hull, grid));
  const points = frames.flatMap((frame) => boundsCorners(grown(frame, margin)));
  return (hull.shape ?? DEFAULT_HULL_SHAPE) === 'box' ? boundsCorners(boundsOf(points)) : convexHull(points);
};

const samePoints = (left: readonly Point[] | undefined, right: readonly Point[]): boolean =>
  left !== undefined &&
  left.length === right.length &&
  left.every((point, index) => point.x === right[index].x && point.y === right[index].y);

/**
 * The scene with every hull's frame and border set from the nodes inside it, innermost first so a hull is fitted
 * round the hulls inside it as they are drawn. A hull already fitted is returned as it is, and so is a scene with no
 * hull to fit. `grid` is the pitch a hull's inset counts in.
 */
export const fitHulls = (scene: RenderList2D, lattice?: LatticeSpec, grid = DEFAULT_GRID): RenderList2D => {
  const hulls = Object.values(scene.nodes).filter(isHullNode);
  if (hulls.length === 0) {
    return scene;
  }
  const nodes: Record<string, Node> = { ...scene.nodes };
  let changed = false;
  for (const hull of [...hulls].sort((left, right) => hullDepth(nodes, right) - hullDepth(nodes, left))) {
    const outline = hullOutline(Object.values(nodes), hull, lattice, grid);
    if (!outline || outline.length < 3) {
      continue;
    }
    const bounds = boundsOf(outline);
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    const size = { width: bounds.width, height: bounds.height };
    const points = outline.map(({ x, y }) => ({
      x: size.width === 0 ? 0 : (x - bounds.x) / size.width,
      y: size.height === 0 ? 0 : (y - bounds.y) / size.height,
    }));
    const fitted =
      hull.center.x === center.x &&
      hull.center.y === center.y &&
      hull.size.width === size.width &&
      hull.size.height === size.height &&
      samePoints(hull.points, points);
    if (!fitted) {
      const next: HullNode = { ...hull, center, size, points };
      nodes[hull.id] = next;
      changed = true;
    }
  }
  return changed ? { ...scene, nodes } : scene;
};

/**
 * Every hull's reach on a lattice: its tiles, and its border as the walls a gutter route answers to. A wall is where
 * the border is drawn, and says how far inside its gutter's centre line that is, which is read off the hull as it is
 * fitted ({@link fitHulls}): its frame is its border's, so the frame's edge is that far inside the line.
 */
export const hullRegions = (nodes: readonly Node[], spec: LatticeSpec): HullRegion[] =>
  nodes.filter(isHullNode).flatMap((hull) => {
    const tiles = hullTiles(nodes, hull, spec);
    const ring = tiles.size === 0 ? [] : tilesOutline(tiles, spec);
    if (ring.length < 3) {
      return [];
    }
    const [line, drawn] = [boundsOf(ring), nodeBounds(hull)];
    const within = (inset: number, gutter: number) => (inset > 0 && inset < gutter / 2 ? inset : 0);
    const inset = { x: within(drawn.x - line.x, spec.gutterX), y: within(drawn.y - line.y, spec.gutterY) };
    const border = insetRing(ring, inset);
    const walls = border.map((from, index): Wall => {
      const to = border[(index + 1) % border.length];
      const by = from.x === to.x ? inset.x : inset.y;
      return by > 0 ? { from, to, inset: by } : { from, to };
    });
    return [{ id: hull.id, tiles, walls }];
  });

/**
 * The walls a route between two lattice nodes answers to: a hull holding both, or neither, is closed to it, so the
 * route stays inside the one and goes round the other; a hull holding one of them it crosses, once, to reach it.
 * A node is inside a hull whose tiles it stands on, whatever it names as its parent, since the border is where it is.
 */
export const routeWalls = (
  regions: readonly HullRegion[],
  spec: LatticeSpec,
  source: Node,
  target: Node,
): HullWalls | undefined => {
  if (regions.length === 0) {
    return undefined;
  }
  const [from, to] = [tileOfNode(source, spec), tileOfNode(target, spec)];
  const open = regions.filter((region) => region.tiles.has(from) !== region.tiles.has(to));
  return {
    borders: regions.flatMap((region) => region.walls),
    closed: regions.filter((region) => !open.includes(region)).flatMap((region) => region.walls),
    open: open.flatMap((region) => region.walls),
    least: open.length,
  };
};

export type EncloseOptions = {
  lattice?: LatticeSpec;
  /** The drawing's grid pitch, which a hull's inset counts in. */
  grid?: number;
  /** Unset, `DEFAULT_HULL_SHAPE`. */
  shape?: HullShape;
};

/** Every node inside the hull `id`, through any hull inside it, those hulls among them. */
export const hullDescendants = (nodes: readonly Node[], id: string): Node[] => {
  const children = childrenOf(nodes);
  const seen = new Set<string>([id]);
  const found: Node[] = [];
  for (const queue = [id]; queue.length > 0;) {
    for (const child of children.get(queue.pop() ?? id) ?? []) {
      if (!seen.has(child.id)) {
        seen.add(child.id);
        found.push(child);
        queue.push(child.id);
      }
    }
  }
  return found;
};

/**
 * The scene with `node` put in at place `at` of the order it is painted in (0 is under everything): keyed between its
 * neighbours where a key fits, else with the whole stack renumbered as it is painted, since a stored key may be one
 * no key fits beside and a key made up there could land on the wrong side of the other neighbour.
 */
export const insertInStack = (scene: RenderList2D, node: Node, at: number): RenderList2D => {
  const stack = sortByZ([...Object.values(scene.nodes), ...Object.values(scene.links)]).filter(
    (entry) => entry.id !== node.id,
  );
  const key = keyBetween(stack[at - 1]?.z, stack[at]?.z);
  if (key !== undefined) {
    return { ...scene, nodes: { ...scene.nodes, [node.id]: { ...node, z: key } } };
  }
  const order = [...stack.slice(0, at).map(({ id }) => id), node.id, ...stack.slice(at).map(({ id }) => id)];
  const keys = initialKeys(order.length);
  const zOf = new Map(order.map((id, index) => [id, keys[index]]));
  const rekeyed = <T extends { id: string; z: string }>(entry: T): T => ({ ...entry, z: zOf.get(entry.id) ?? entry.z });
  return {
    ...scene,
    nodes: Object.fromEntries(
      Object.values({ ...scene.nodes, [node.id]: node }).map((entry): [string, Node] => [entry.id, rekeyed(entry)]),
    ),
    links: Object.fromEntries(Object.values(scene.links).map((link) => [link.id, rekeyed(link)])),
  };
};

/**
 * The nodes of `ids` a hull made round them holds itself: a node inside a hull that is going in too stays inside
 * that hull, which carries it.
 */
const encloseUnits = (scene: RenderList2D, ids: readonly string[]): Node[] => {
  const chosen = new Set(ids);
  const carried = (node: Node): boolean => {
    const seen = new Set<string>([node.id]);
    for (let parent = node.parent; parent !== undefined && !seen.has(parent); parent = scene.nodes[parent]?.parent) {
      if (chosen.has(parent)) {
        return true;
      }
      seen.add(parent);
    }
    return false;
  };
  return [...chosen].flatMap((id) => scene.nodes[id] ?? []).filter((node) => !carried(node));
};

/**
 * The scene with `hull` put in round the nodes `ids`: how a hull is made, whether it is drawn round them with the
 * Hull tool or made of a selection. A hull among them goes in whole, with what is inside it. Where they all stand in
 * one hull the new one stands in it too, between it and them; nodes of different hulls leave theirs for it. It is
 * drawn under what it holds, so a press on a node inside it reaches the node. Undefined when none of `ids` is a
 * node of the scene.
 */
export const encloseIn = (scene: RenderList2D, hull: HullNode, ids: readonly string[]): RenderList2D | undefined => {
  const members = encloseUnits(scene, ids).filter((member) => member.id !== hull.id);
  if (members.length === 0) {
    return undefined;
  }
  const parents = new Set(members.map((member) => member.parent));
  const [parent] = parents.size === 1 ? [...parents] : [undefined];
  const holder = parent === undefined ? undefined : scene.nodes[parent];
  const stack = sortByZ([...Object.values(scene.nodes), ...Object.values(scene.links)]);
  // Inside a hull it is drawn just over that hull, and so under everything else the hull holds; in none, at the bottom.
  const at = holder ? stack.findIndex((entry) => entry.id === holder.id) + 1 : 0;
  const { parent: _parent, ...rest } = hull;
  const placed: HullNode = { ...rest, ...(holder ? { parent: holder.id } : {}) };
  const inside = Object.fromEntries(members.map((member) => [member.id, { ...member, parent: hull.id }]));
  return insertInStack({ ...scene, nodes: { ...scene.nodes, ...inside } }, placed, at);
};

/**
 * The scene with a new hull `id` round the nodes `ids` ({@link encloseIn}), fitted to them. Undefined when none of
 * `ids` is a node of the scene, or `id` is taken.
 */
export const enclose = (
  scene: RenderList2D,
  ids: readonly string[],
  id: string,
  { lattice, grid, shape }: EncloseOptions = {},
): RenderList2D | undefined => {
  const members = encloseUnits(scene, ids);
  if (members.length === 0 || scene.nodes[id] !== undefined || scene.links[id] !== undefined) {
    return undefined;
  }
  const bounds = boundsOf(members.flatMap((member) => boundsCorners(nodeBounds(member))));
  const hull: HullNode = {
    ...createNode({
      kind: 'hull',
      id,
      z: topZ(Object.values(scene.nodes)),
      center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      size: { width: bounds.width, height: bounds.height },
    }),
    kind: 'hull',
    overrides: HULL_STYLE,
    ...(shape ? { shape } : {}),
  };
  const held = encloseIn(scene, hull, ids);
  return held && fitHulls(held, lattice, grid);
};

/**
 * The scene with the node `id` inside the hull `hull`, or inside none: beside `beside.target` in the drawing order
 * where one is given, else over everything (a hull, under its own shapes). Undefined when `id` is no node, `hull`
 * is no hull of the scene, or the move would put a hull inside itself.
 */
export const moveToHull = (
  scene: RenderList2D,
  id: string,
  hull: string | undefined,
  beside?: { target: string; position: 'before' | 'after' },
): RenderList2D | undefined => {
  const node = scene.nodes[id];
  const holder = hull === undefined ? undefined : scene.nodes[hull];
  // A hull goes inside another, but not inside itself or a hull it holds.
  const within =
    hull !== undefined &&
    (hull === id || hullDescendants(Object.values(scene.nodes), id).some((inner) => inner.id === hull));
  if (!node || within || (hull !== undefined && !(holder && isHullNode(holder)))) {
    return undefined;
  }
  const all = Object.values(scene.nodes);
  // A hull stays under what it holds: over the hull it goes into where a key fits between that one and its own
  // shapes, else where it was, which is already under them.
  const [lowest] = sortByZ(hullDescendants(all, id));
  const under = holder ? (keyBetween(holder.z, lowest?.z) ?? node.z) : node.z;
  const z = beside
    ? (restackZ(scene, id, beside.target, beside.position) ?? node.z)
    : isHullNode(node)
      ? under
      : topZ(all);
  const { parent: _parent, ...rest } = node;
  const moved: Node = { ...rest, z, ...(hull !== undefined ? { parent: hull } : {}) };
  return { ...scene, nodes: { ...scene.nodes, [id]: moved } };
};

/**
 * The free cell of `cell`'s span whose centre is nearest `point`. A lattice's columns and rows are not the same pitch,
 * so the ring a cell is in is not how far away it is: rings are searched outward until none left can hold a nearer
 * cell.
 */
export const freeCellNear = (
  cell: LatticeCell,
  point: Point,
  occupied: Occupancy,
  spec: LatticeSpec,
): LatticeCell | undefined => {
  const first = nearestFree(cell, occupied);
  if (!first) {
    return undefined;
  }
  const centre = (candidate: LatticeCell): Point => {
    const { x, y, width, height } = cellBounds(candidate, spec);
    return { x: x + width / 2, y: y + height / 2 };
  };
  const distance = (candidate: LatticeCell) => {
    const { x, y } = centre(candidate);
    return Math.hypot(x - point.x, y - point.y);
  };
  const origin = centre(cell);
  const pitch = Math.min(
    Math.abs(centre({ ...cell, col: cell.col + 1 }).x - origin.x),
    Math.abs(centre({ ...cell, row: cell.row + 1 }).y - origin.y),
  );
  const offset = Math.hypot(origin.x - point.x, origin.y - point.y);
  let best = first;
  let bestDistance = distance(first);
  // Every cell of ring `ring` is at least `ring * pitch` from the origin cell's centre.
  for (let ring = 0; pitch > 0 && ring * pitch - offset < bestDistance; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) {
          continue;
        }
        const candidate = { ...cell, col: cell.col + dx, row: cell.row + dy };
        const candidateDistance = distance(candidate);
        if (candidateDistance < bestDistance && !collides(candidate, occupied)) {
          best = candidate;
          bestDistance = candidateDistance;
        }
      }
    }
  }
  return best;
};

/** The border a hull is drawn with, in scene px: its fitted outline, else its frame. Undefined for any other node. */
export const hullRing = (node: Node | undefined): Point[] | undefined => {
  if (!node || !isHullNode(node)) {
    return undefined;
  }
  const bounds = nodeBounds(node);
  const outline = node.points ?? [];
  return outline.length >= 3
    ? outline.map(({ x, y }) => ({ x: bounds.x + x * bounds.width, y: bounds.y + y * bounds.height }))
    : boundsCorners(bounds);
};

/** Whether `point` is inside the border `hull` is drawn with. */
const withinHull = (hull: HullNode, point: Point): boolean => {
  const ring = hullRing(hull) ?? [];
  // Even-odd: a ray to the right of the point crosses the border an odd number of times only from inside it.
  let inside = false;
  ring.forEach((from, index) => {
    const to = ring[(index + 1) % ring.length];
    if (
      from.y > point.y !== to.y > point.y &&
      point.x < ((to.x - from.x) * (point.y - from.y)) / (to.y - from.y) + from.x
    ) {
      inside = !inside;
    }
  });
  return inside;
};

/**
 * The innermost hull whose border holds `point` that the nodes `ids` could go into: not one of them, and not one
 * inside them. Borders are read off `scene` as it stands, so while a move is in flight a hull's border stays where it
 * was when the move began, and a member dragged out past it leaves rather than stretching it.
 */
export const hullAt = (scene: RenderList2D, point: Point, ids: readonly string[]): string | undefined => {
  const all = Object.values(scene.nodes);
  const moving = new Set(ids.flatMap((id) => [id, ...hullDescendants(all, id).map((node) => node.id)]));
  const area = (node: Node) => node.size.width * node.size.height;
  const [innermost] = all
    .filter((node): node is HullNode => isHullNode(node) && !moving.has(node.id) && withinHull(node, point))
    .sort((left, right) => hullDepth(scene.nodes, right) - hullDepth(scene.nodes, left) || area(left) - area(right));
  return innermost?.id;
};

/**
 * The scene with the nodes of `ids` inside the hull `hull`, or inside none, each one carried by another of them left
 * where that one takes it. Joining a hull needs no room inside it, since its border is fitted round whatever it holds:
 * on a lattice a node that goes in onto cells another shape covers takes the free cell nearest where it was put
 * instead, and the border grows round it there. The scene itself when no node changes hull.
 */
export const joinHull = (
  scene: RenderList2D,
  ids: readonly string[],
  hull: string | undefined,
  lattice?: LatticeSpec,
): RenderList2D => {
  // A node held by something other than a hull (a part of an Object) is that Object's to place.
  const heldElsewhere = (node: Node) => {
    const holder = node.parent === undefined ? undefined : scene.nodes[node.parent];
    return holder !== undefined && !isHullNode(holder);
  };
  const going = encloseUnits(scene, ids).filter((node) => !node.locked && node.parent !== hull && !heldElsewhere(node));
  let next = scene;
  const joined: string[] = [];
  for (const node of going) {
    const moved = moveToHull(next, node.id, hull);
    if (moved) {
      next = moved;
      joined.push(node.id);
    }
  }
  if (!lattice || hull === undefined || joined.length === 0) {
    return next;
  }
  const nodes = { ...next.nodes };
  const occupied = new Map(occupancy(Object.values(nodes), lattice, new Set(joined)));
  for (const id of joined) {
    const node = nodes[id];
    if (!node || !onLattice(node)) {
      continue;
    }
    const cell = toCell(nodeBounds(node), lattice);
    const free = freeCellNear(cell, node.center, occupied, lattice) ?? cell;
    if (free.col !== cell.col || free.row !== cell.row) {
      nodes[id] = resizeNode(node, cellBounds(free, lattice));
    }
    for (const key of coveredCells(free)) {
      occupied.set(key, id);
    }
  }
  return { ...next, nodes };
};
