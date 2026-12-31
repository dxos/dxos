//
// Copyright 2026 DXOS.org
//

//
// Link routes as SVG path data in scene coordinates, one per link path: `line` is straight, `curve`
// leaves each port along its side's normal and bends toward the other end, `spline` is the polyline
// through the link's control points with its corners rounded, and `ortho` leaves each port along its side's normal
// and turns at right angles, as seldom as it can (`orthoRoute`).
//

import { Nudge } from '@dxos/diagram';
import {
  type Bounds,
  DEFAULT_GRID,
  type Endpoint,
  type Link,
  type LinkPath,
  MAJOR_GRID_RATIO,
  type Node,
  type Point,
  type Port,
  type PortEndpoint,
  type Side,
  isCloudNode,
  isEllipseNode,
  isHullNode,
  isPointEndpoint,
  linkPath,
  portOffset,
  portSide,
} from '@dxos/scene';

import { type NodeRegistry, type RenderList2D } from '../model/index.ts';
import { type DiagramRoute, diagramRoute, isRouteObstacle } from './diagram-shape.ts';
import { gutterRoute, gutterRouteWithCost } from './gutter-route.ts';
import { type HullWalls, hullRegions, routeWalls } from './hull.ts';
import { type LatticeSpec, onLattice, quantize } from './lattice.ts';
import { orthoRoute } from './ortho-route.ts';
import {
  type PortTerminal,
  frameExit,
  nearestPort,
  nodePorts,
  pairPorts,
  portCandidates,
  portPoint,
  sideNormal,
} from './ports.ts';
import { nodeBounds } from './shapes.ts';

const MIN_TANGENT = 40;
const TANGENT_RATIO = 0.4;

//
// A route's own lengths are counts of the drawing's minor grid cells (`grid`, scene px), so a drawing on a coarser or
// finer grid keeps the proportions of its elbows; every function that draws a route takes the grid and defaults to
// `DEFAULT_GRID`.
//

/**
 * How far a rounded corner reaches back along each of its segments: one minor grid cell, so every corner of a route
 * has the same radius (a gutter route's port stubs are half a gutter, at least a cell).
 */
const cornerRadius = (grid: number): number => grid;

/** How far a link's stub leaves its port along the side's normal: half a major cell. */
const portStub = (grid: number): number => (grid * MAJOR_GRID_RATIO) / 2;

/**
 * A resolved link end. `free` marks a point end (one being dragged, or left on empty canvas): it has no port to
 * leave along, so a route runs straight to it rather than turning to its side's normal. `bounds` is the frame of the
 * node a port end is on, which an orthogonal route goes round.
 */
export type RouteEnd = { point: Point; side: Side; free?: boolean; bounds?: Bounds };

const pt = ({ x, y }: Point) => `${x} ${y}`;

export const linePath = (from: Point, to: Point): string => `M ${pt(from)} L ${pt(to)}`;

const curveControls = (from: RouteEnd, to: RouteEnd): [Point, Point] => {
  const dx = to.point.x - from.point.x;
  const dy = to.point.y - from.point.y;
  const tangent = Math.max(MIN_TANGENT, Math.hypot(dx, dy) * TANGENT_RATIO);
  // A free end takes no tangent: its control point sits on the end, so the curve arrives straight at it.
  const control = (end: RouteEnd): Point => {
    const normal = sideNormal(end.side);
    return end.free ? end.point : { x: end.point.x + normal.x * tangent, y: end.point.y + normal.y * tangent };
  };
  return [control(from), control(to)];
};

/** Cubic Bézier whose control points sit `tangent` px out along each port's normal. */
export const curvePath = (from: RouteEnd, to: RouteEnd): string => {
  const [control1, control2] = curveControls(from, to);
  return `M ${pt(from.point)} C ${pt(control1)}, ${pt(control2)}, ${pt(to.point)}`;
};

/** Point on the curve at parameter `t`, for placing a label at the midpoint. */
export const curvePoint = (from: RouteEnd, to: RouteEnd, t: number): Point => {
  const [p1, p2] = curveControls(from, to);
  const p0 = from.point;
  const p3 = to.point;
  const u = 1 - t;
  return {
    x: u ** 3 * p0.x + 3 * u ** 2 * t * p1.x + 3 * u * t ** 2 * p2.x + t ** 3 * p3.x,
    y: u ** 3 * p0.y + 3 * u ** 2 * t * p1.y + 3 * u * t ** 2 * p2.y + t ** 3 * p3.y,
  };
};

const distance = (from: Point, to: Point): number => Math.hypot(to.x - from.x, to.y - from.y);

/** The point `length` along the way from `from` towards `to`, or `from` when the two coincide. */
const towards = (from: Point, to: Point, length: number): Point => {
  const span = distance(from, to);
  return span === 0
    ? from
    : { x: from.x + ((to.x - from.x) / span) * length, y: from.y + ((to.y - from.y) / span) * length };
};

/**
 * The polyline through every point with its corners rounded: each interior point becomes a quadratic
 * Bézier that takes the point as its control, so the route bends around a control point rather than
 * through it and a corner reads as a corner. The radius shrinks to half the shorter adjoining segment
 * where a point is close to its neighbours, so two corners never eat into each other.
 */
export const splinePath = (points: readonly Point[], grid = DEFAULT_GRID): string => {
  if (points.length < 2) {
    return '';
  }
  const last = points.length - 1;
  const segments: string[] = [`M ${pt(points[0])}`];
  for (let index = 1; index < last; index++) {
    const previous = points[index - 1];
    const vertex = points[index];
    const next = points[index + 1];
    const radius = Math.min(cornerRadius(grid), distance(previous, vertex) / 2, distance(vertex, next) / 2);
    segments.push(`L ${pt(towards(vertex, previous, radius))}`);
    segments.push(`Q ${pt(vertex)}, ${pt(towards(vertex, next, radius))}`);
  }
  segments.push(`L ${pt(points[last])}`);
  return segments.join(' ');
};

/** The route of a link between two resolved ends, by its path; on a lattice a smart link takes the gutters. */
export const linkRoutePath = (
  link: Link,
  from: RouteEnd,
  to: RouteEnd,
  lattice?: LatticeRoute,
  grid = DEFAULT_GRID,
): string => {
  switch (linkPath(link)) {
    case 'line':
      return linePath(from.point, to.point);
    case 'curve':
      return curvePath(from, to);
    case 'ortho':
      return splinePath(orthoPoints(from, to, grid), grid);
    case 'spline':
      return splinePath([from.point, ...(link.points ?? []), to.point], grid);
    case 'smart':
      // A free end (one being dragged) takes no gutter: the route runs straight to it.
      return splinePath(
        (lattice &&
          !from.free &&
          !to.free &&
          gutterRoute(lattice.nodes, lattice.spec, from, to, lattice.walls?.(link))) ||
          smartPoints(from, to, grid),
        grid,
      );
    default:
      // A path this engine does not know (saved by a newer one) draws as the core base: a straight line.
      return linePath(from.point, to.point);
  }
};

/**
 * What gutter routing needs: the lattice, the nodes whose frames block it, and the hull borders a link answers to,
 * which depend on the hulls its two ends are inside.
 */
export type LatticeRoute = {
  spec: LatticeSpec;
  nodes: readonly Node[];
  walls?: (link: Link) => HullWalls | undefined;
};

/** The gutter routing of a scene on a lattice; its hulls are measured once for every link routed with it. */
export const latticeRoute = (scene: RenderList2D, spec: LatticeSpec): LatticeRoute => {
  const nodes = Object.values(scene.nodes);
  const regions = hullRegions(nodes, spec);
  return {
    spec,
    nodes,
    walls: (link) => {
      const source = isPointEndpoint(link.source) ? undefined : scene.nodes[link.source.node];
      const target = isPointEndpoint(link.target) ? undefined : scene.nodes[link.target.node];
      return source && target ? routeWalls(regions, spec, source, target) : undefined;
    },
  };
};

/**
 * Whether a link may take the gutters: each node end that keeps to the lattice sits on whole cells. A shape between
 * cells (one in flight) would re-route on every pixel, two port pairs tying on bends and the nearer one flipping, so
 * its links take the plain route until it lands.
 */
const onCells = (scene: RenderList2D, link: Link, spec: LatticeSpec): boolean =>
  [link.source, link.target].every((end) => {
    const node = isPointEndpoint(end) ? undefined : scene.nodes[end.node];
    if (!node || !onLattice(node)) {
      return true;
    }
    const bounds = nodeBounds(node);
    const cell = quantize(bounds, spec);
    // A snapped shape sits exactly on its cells, so any offset at all means it is between them.
    return (['x', 'y', 'width', 'height'] as const).every((key) => Math.abs(cell[key] - bounds[key]) < 1e-6);
  });

/** Two coordinates count as lined up within this, in scene px: a sub-pixel offset is not a bend worth drawing. */
const ORTHO_EPSILON = 0.5;

const isSideways = (side: Side): boolean => side === 'right' || side === 'left';

/**
 * The elbow a smart link draws to an end on no port: two turns, halfway between its ends, so the line splits evenly
 * and stays so while either end is dragged. It leaves a port along the port's own axis and reaches the free end along
 * the same one; with neither end on a port it runs sideways first. Ends that line up on an axis join straight.
 */
const elbowPoints = (from: RouteEnd, to: RouteEnd): Point[] => {
  const [a, b] = [from.point, to.point];
  if (Math.abs(a.x - b.x) < ORTHO_EPSILON || Math.abs(a.y - b.y) < ORTHO_EPSILON) {
    return [a, b];
  }
  const sideways = from.free ? to.free || isSideways(to.side) : isSideways(from.side);
  const [midX, midY] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  return sideways ? [a, { x: midX, y: a.y }, { x: midX, y: b.y }, b] : [a, { x: a.x, y: midY }, { x: b.x, y: midY }, b];
};

/**
 * The polyline a smart link follows: a stub out of each port along its side's normal, then one segment
 * joining them. `splinePath` rounds where they meet, so a pair of facing ports reads as the elbow the
 * ports imply rather than a straight line cutting across their own nodes. An end on no port has no normal to leave
 * along, so the link draws an even elbow to it instead ({@link elbowPoints}).
 */
export const smartPoints = (from: RouteEnd, to: RouteEnd, grid = DEFAULT_GRID): Point[] => {
  if (from.free || to.free) {
    return elbowPoints(from, to);
  }
  const length = portStub(grid);
  const stub = (end: RouteEnd): Point => {
    const normal = sideNormal(end.side);
    // A port inside its frame leaves it before its stub starts, so the joining segment stays clear of the shape.
    const exit = frameExit(end.point, end.side, end.bounds);
    return { x: exit.x + normal.x * length, y: exit.y + normal.y * length };
  };
  return [from.point, stub(from), stub(to), to.point];
};

/**
 * The route of an orthogonal link with an end on no port, or between two shapes that overlap: straight where its ends
 * line up on an axis, one corner where their sides are perpendicular, and otherwise two turns at the midpoint between
 * them.
 *
 * A free end (one being dragged, or left on empty canvas) has no side to leave by. It takes the axis its other end
 * does not, so the two meet at one corner, and with both ends free the route leaves sideways. Neither choice reads
 * which way the far end lies, so the corner holds still while an end is dragged, rather than jumping across the line
 * each time the drag crosses the diagonal.
 */
const cornerPoints = (from: RouteEnd, to: RouteEnd): Point[] => {
  const [a, b] = [from.point, to.point];
  if (Math.abs(a.x - b.x) < ORTHO_EPSILON || Math.abs(a.y - b.y) < ORTHO_EPSILON) {
    return [a, b];
  }
  const fromSideways = from.free ? to.free || !isSideways(to.side) : isSideways(from.side);
  const toSideways = to.free ? !fromSideways : isSideways(to.side);
  if (fromSideways !== toSideways) {
    return [a, fromSideways ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b];
  }
  return fromSideways
    ? [a, { x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, b]
    : [a, { x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, b];
};

/**
 * The polyline an orthogonal link follows. Between two ports each end leaves along its side's normal by a stub, and
 * the route between the stubs turns at right angles as seldom as it can without crossing either shape
 * ({@link orthoRoute}): straight where the ports face each other on one line, one corner where their sides meet, two
 * turns for a step or a U, up to four where a port faces away. It reads only its own two ends and their frames, so a
 * shape moving elsewhere never re-routes it, which is what makes it predictable to draw a diagram with.
 *
 * An end on no port has no normal to leave along, so the route meets it at one corner ({@link cornerPoints}).
 */
export const orthoPoints = (from: RouteEnd, to: RouteEnd, grid = DEFAULT_GRID): Point[] =>
  from.free || to.free ? cornerPoints(from, to) : (orthoRoute(from, to, portStub(grid)) ?? cornerPoints(from, to));

export type LinkGeometry = {
  link: Link;
  path: string;
  source: RouteEnd;
  target: RouteEnd;
  /** A diagram connector's route, which the diagram renderer draws in place of `path`. */
  diagram?: DiagramRoute;
};

/** The straight segments through `points`, as the diagram renderer draws a route. */
const polylinePath = (points: readonly Point[]): string =>
  points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${pt(point)}`).join(' ');

/** A diagram connector between two nodes, routed as the diagram renderer draws it (`diagramRoute`). */
const diagramGeometry = (scene: RenderList2D, link: Link): LinkGeometry | undefined => {
  if (!link.connector || isPointEndpoint(link.source) || isPointEndpoint(link.target)) {
    return undefined;
  }
  const [source, target] = [scene.nodes[link.source.node], scene.nodes[link.target.node]];
  if (!source || !target) {
    return undefined;
  }
  const obstacles = Object.values(scene.nodes)
    .filter((node) => node !== source && node !== target && isRouteObstacle(node))
    .map(nodeBounds);
  const route = diagramRoute(link.connector, nodeBounds(source), nodeBounds(target), obstacles);
  const { points } = route;
  if (points.length < 2) {
    return undefined;
  }
  const [first, second, last, previous] = [points[0], points[1], points[points.length - 1], points[points.length - 2]];
  return {
    link,
    path: polylinePath(points),
    source: { point: first, side: sideToward(first, second) },
    target: { point: last, side: sideToward(last, previous) },
    diagram: route,
  };
};

/** The side of a free end: the one facing the other end, so the route leaves it toward that end. */
export const sideToward = (from: Point, to: Point): Side => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top';
};

/** A node end as the port picker sees it, or nothing when the node is gone. */
const terminalOf = (
  scene: RenderList2D,
  registry: NodeRegistry,
  end: PortEndpoint,
  grid: number,
): PortTerminal | undefined => {
  const node = scene.nodes[end.node];
  return node ? { bounds: nodeBounds(node), ports: nodePorts(registry, node, grid), port: end.port } : undefined;
};

const routeEnd = (terminal: PortTerminal, port: Port): RouteEnd => ({
  point: portPoint(terminal.bounds, port),
  side: portSide(port),
  bounds: terminal.bounds,
});

/** Port pairs searched per tier of fewest possible bends. */
/** The minor grid cells between lanes of one gutter where they fit, which leaves room for a label on each. */
const LANE_CELLS = 2;

const PAIRS_PER_TIER = 3;

/**
 * The fewest bends any right-angled route between two ports could take: none when they face each other on one line,
 * one when their sides are perpendicular and each points toward the corner they share, otherwise at least two.
 */
const leastBends = (from: RouteEnd, to: RouteEnd): number => {
  const out = sideNormal(from.side);
  // A route arrives at its target moving against the target side's normal.
  const arrive = sideNormal(to.side);
  const [dx, dy] = [to.point.x - from.point.x, to.point.y - from.point.y];
  const ahead = (normal: Point, x: number, y: number) => normal.x * x + normal.y * y > 0;
  if (out.x === -arrive.x && out.y === -arrive.y) {
    const aligned = out.x !== 0 ? dy === 0 : dx === 0;
    return aligned && ahead(out, dx, dy) ? 0 : 2;
  }
  if (out.x * arrive.x + out.y * arrive.y === 0) {
    // The corner is where the source's line meets the target's.
    const corner = out.x !== 0 ? { x: to.point.x, y: from.point.y } : { x: from.point.x, y: to.point.y };
    const first = ahead(out, corner.x - from.point.x, corner.y - from.point.y);
    const second = ahead({ x: -arrive.x, y: -arrive.y }, to.point.x - corner.x, to.point.y - corner.y);
    return first && second ? 1 : 2;
  }
  return 2;
};

/**
 * The ends and gutter route of a smart link between two nodes on a lattice: of the pairs of side-centre ports (or the
 * pinned ones), the one whose route is cheapest, fewest bends first, so a link leaves straight down a free column
 * rather than from the nearest port round a corner. Pairs are tried nearest first, so a tie keeps the nearest.
 */
export const latticeEnds = (
  scene: RenderList2D,
  registry: NodeRegistry,
  link: Link,
  route: LatticeRoute,
  grid = DEFAULT_GRID,
): { from: RouteEnd; to: RouteEnd; points: Point[] } | undefined => {
  if (linkPath(link) !== 'smart' || isPointEndpoint(link.source) || isPointEndpoint(link.target)) {
    return undefined;
  }
  const source = terminalOf(scene, registry, link.source, grid);
  const target = terminalOf(scene, registry, link.target, grid);
  if (!source || !target) {
    return undefined;
  }
  // A side's centre, where a side has one; a pinned port or a custom layout keeps what it offers.
  const centres = (ports: readonly Port[]) => {
    const middle = ports.filter((port) => portOffset(port) === 0.5);
    return middle.length > 0 ? middle : ports;
  };
  const sources = centres(portCandidates(source, 'out'));
  const targets = centres(portCandidates(target, 'in'));
  // Fewest possible bends first, then nearest: the search stops once no pair left could bend less than the best found.
  const pairs = sources
    .flatMap((from) => targets.map((to) => ({ from: routeEnd(source, from), to: routeEnd(target, to) })))
    .map((pair) => ({
      ...pair,
      least: leastBends(pair.from, pair.to),
      distance: Math.hypot(pair.from.point.x - pair.to.point.x, pair.from.point.y - pair.to.point.y),
    }))
    .sort((left, right) => left.least - right.least || left.distance - right.distance);
  const walls = route.walls?.(link);
  const least = walls?.least ?? 0;
  let best: { from: RouteEnd; to: RouteEnd; points: Point[]; bends: number; crossings: number } | undefined;
  // Within a tier only the nearest few are searched: a farther pair seldom routes better, and each search has a cost.
  const tried = new Map<number, number>();
  for (const pair of pairs) {
    // A route that crosses a hull's border more often than it must is worse than any that bends more.
    if (best && best.crossings <= least && pair.least >= best.bends) {
      break;
    }
    const count = tried.get(pair.least) ?? 0;
    if (count >= PAIRS_PER_TIER) {
      continue;
    }
    tried.set(pair.least, count + 1);
    const routed = gutterRouteWithCost(route.nodes, route.spec, pair.from, pair.to, walls);
    // The route's points are its ends and its corners.
    const bends = routed ? routed.points.length - 2 : Infinity;
    const better =
      routed &&
      (!best || routed.crossings < best.crossings || (routed.crossings === best.crossings && bends < best.bends));
    if (routed && better) {
      best = { from: pair.from, to: pair.to, points: routed.points, bends, crossings: routed.crossings };
    }
  }
  return best;
};

/**
 * Resolve a link's ends and route it by its path: two node ends take the automatic (or pinned) port pair,
 * a node end facing a free point takes the port nearest that point, and two free points face each other.
 */
export const linkGeometry = (
  scene: RenderList2D,
  registry: NodeRegistry,
  link: Link,
  lattice?: LatticeSpec,
  grid = DEFAULT_GRID,
): LinkGeometry | undefined => {
  const diagram = diagramGeometry(scene, link);
  if (diagram) {
    return diagram;
  }
  const route = lattice && onCells(scene, link, lattice) ? latticeRoute(scene, lattice) : undefined;
  const routed = route && latticeEnds(scene, registry, link, route, grid);
  if (routed) {
    return { link, path: splinePath(routed.points, grid), source: routed.from, target: routed.to };
  }
  const ends = resolveEnds(scene, registry, link.source, link.target, grid, linkPath(link));
  if (!ends) {
    return undefined;
  }
  const [from, to] = ends;
  return { link, path: linkRoutePath(link, from, to, route, grid), source: from, target: to };
};

/**
 * Where a line aimed at `node`'s centre from `toward` meets its outline (an ellipse for ellipses and clouds, else its
 * frame), and the side it crosses: a plain line to a node bound to no port points straight at the shape.
 */
const centredEnd = (node: Node, toward: Point): RouteEnd => {
  const { center } = node;
  const [halfWidth, halfHeight] = [node.size.width / 2, node.size.height / 2];
  const [dx, dy] = [toward.x - center.x, toward.y - center.y];
  if ((dx === 0 && dy === 0) || halfWidth === 0 || halfHeight === 0) {
    return { point: center, side: 'right' };
  }
  const round = isEllipseNode(node) || isCloudNode(node);
  const scale = round
    ? 1 / Math.hypot(dx / halfWidth, dy / halfHeight)
    : Math.min(dx === 0 ? Infinity : halfWidth / Math.abs(dx), dy === 0 ? Infinity : halfHeight / Math.abs(dy));
  return {
    point: { x: center.x + dx * scale, y: center.y + dy * scale },
    side: sideToward(center, toward),
  };
};

/**
 * A plain (non-smart) link's ends: a free point stays where it is, a named port is used as given, and a node end with
 * no port points at the node's centre, from the other end's centre (or port, or point), stopping at its outline.
 */
const centredEnds = (scene: RenderList2D, registry: NodeRegistry, source: Endpoint, target: Endpoint, grid: number) => {
  const anchor = (end: Endpoint): Point | undefined => {
    if (isPointEndpoint(end)) {
      return end.point;
    }
    const terminal = terminalOf(scene, registry, end, grid);
    const port = end.port === undefined ? undefined : terminal?.ports.find((candidate) => candidate.id === end.port);
    return terminal && port ? portPoint(terminal.bounds, port) : scene.nodes[end.node]?.center;
  };
  const [from, to] = [anchor(source), anchor(target)];
  if (!from || !to) {
    return undefined;
  }
  const endOf = (end: Endpoint, other: Point): RouteEnd | undefined => {
    if (isPointEndpoint(end)) {
      return { point: end.point, side: sideToward(end.point, other), free: true };
    }
    const node = scene.nodes[end.node];
    if (!node) {
      return undefined;
    }
    const terminal = terminalOf(scene, registry, end, grid);
    const port = end.port === undefined ? undefined : terminal?.ports.find((candidate) => candidate.id === end.port);
    return terminal && port ? routeEnd(terminal, port) : centredEnd(node, other);
  };
  const sourceEnd = endOf(source, to);
  const targetEnd = endOf(target, from);
  return sourceEnd && targetEnd ? ([sourceEnd, targetEnd] as [RouteEnd, RouteEnd]) : undefined;
};

const resolveEnds = (
  scene: RenderList2D,
  registry: NodeRegistry,
  source: Endpoint,
  target: Endpoint,
  grid: number,
  path?: LinkPath,
): [RouteEnd, RouteEnd] | undefined => {
  if (path !== undefined && path !== 'smart' && path !== 'ortho') {
    return centredEnds(scene, registry, source, target, grid);
  }
  if (isPointEndpoint(source)) {
    if (isPointEndpoint(target)) {
      return [
        { point: source.point, side: sideToward(source.point, target.point), free: true },
        { point: target.point, side: sideToward(target.point, source.point), free: true },
      ];
    }
    const terminal = terminalOf(scene, registry, target, grid);
    const port = terminal && nearestPort(terminal, source.point, 'in');
    if (!terminal || !port) {
      return undefined;
    }
    const to = routeEnd(terminal, port);
    return [{ point: source.point, side: sideToward(source.point, to.point), free: true }, to];
  }
  if (isPointEndpoint(target)) {
    const terminal = terminalOf(scene, registry, source, grid);
    const port = terminal && nearestPort(terminal, target.point, 'out');
    if (!terminal || !port) {
      return undefined;
    }
    const from = routeEnd(terminal, port);
    return [from, { point: target.point, side: sideToward(target.point, from.point), free: true }];
  }
  const sourceTerminal = terminalOf(scene, registry, source, grid);
  const targetTerminal = terminalOf(scene, registry, target, grid);
  const pair = sourceTerminal && targetTerminal && pairPorts(sourceTerminal, targetTerminal);
  if (!sourceTerminal || !targetTerminal || !pair) {
    return undefined;
  }
  return [routeEnd(sourceTerminal, pair.source), routeEnd(targetTerminal, pair.target)];
};

/**
 * Every link's geometry, routed together: on a lattice scene the smart links take the gutters and are
 * then nudged apart (`@dxos/diagram`'s `Nudge`, `LANE_CELLS` minor grid units between lanes where they fit, else one) so links sharing a
 * gutter run side by side in their own lanes, ordered so their turn-offs do not cross (DESIGN §8b).
 * Other links, and any scene without a lattice, route one by one as `linkGeometry` does.
 *
 * With `drawn` (the shapes of a move in flight, between cells), each lane is routed where the shapes land (`scene`)
 * and stretched to where they are drawn, so a link keeps the gutters for the whole drag; other links are drawn as
 * `drawn` places their ends.
 */
export const viewLinkGeometry = (
  scene: RenderList2D,
  registry: NodeRegistry,
  links: readonly Link[],
  lattice?: LatticeSpec,
  grid = DEFAULT_GRID,
  drawn?: RenderList2D,
): LinkGeometry[] => {
  if (!lattice) {
    return links.flatMap((link) => linkGeometry(drawn ?? scene, registry, link, undefined, grid) ?? []);
  }
  // A diagram connector keeps its own route, so it neither takes the gutters nor is nudged into a lane.
  const diagrams = new Map(
    links.flatMap((link) => {
      const geometry = diagramGeometry(drawn ?? scene, link);
      return geometry ? [[link.id, geometry] as const] : [];
    }),
  );
  const nodes = Object.values(scene.nodes);
  const rect = (bounds: { x: number; y: number; width: number; height: number }) => ({
    x: bounds.x,
    y: bounds.y,
    w: bounds.width,
    h: bounds.height,
  });
  const frameOf = (end: Endpoint) => {
    const node = isPointEndpoint(end) ? undefined : scene.nodes[end.node];
    return node ? rect(nodeBounds(node)) : undefined;
  };
  const route = latticeRoute(scene, lattice);
  const routed = links
    .filter((link) => !diagrams.has(link.id))
    .flatMap((link) => {
      if (!onCells(scene, link, lattice)) {
        // Routed on its own and left out of the lanes, which are for gutter routes.
        const geometry = linkGeometry(scene, registry, link, undefined, grid);
        return geometry ? [{ link, from: geometry.source, to: geometry.target, points: undefined }] : [];
      }
      const chosen = latticeEnds(scene, registry, link, route, grid);
      if (chosen) {
        return [{ link, from: chosen.from, to: chosen.to, points: chosen.points }];
      }
      const ends = resolveEnds(scene, registry, link.source, link.target, grid, linkPath(link));
      if (!ends) {
        return [];
      }
      const [from, to] = ends;
      // An end on no port stands off the lattice's cells, so its link takes no gutter: it is drawn as it is anywhere.
      const isSmart = linkPath(link) === 'smart';
      const gutters = isSmart && !from.free && !to.free;
      const points = isSmart
        ? (gutters && gutterRoute(nodes, lattice, from, to, route.walls?.(link))) || smartPoints(from, to, grid)
        : undefined;
      return [{ link, from, to, points }];
    });
  const smart = routed.filter((entry) => entry.points !== undefined);
  const nudged = Nudge.nudge(
    smart.map(({ link, points }) => ({
      points: points ?? [],
      source: frameOf(link.source),
      target: frameOf(link.target),
    })),
    // A hull's frame covers the nodes inside it, so as an obstacle it would hold every lane inside it where it is.
    {
      spacing: grid,
      preferred: grid * LANE_CELLS,
      obstacles: nodes.filter((node) => !isHullNode(node)).map((node) => rect(nodeBounds(node))),
    },
  );
  const lanes = new Map(smart.map((entry, index) => [entry.link.id, nudged[index]]));
  const geometries = new Map(
    routed.flatMap(({ link, from, to }) => {
      const lane = lanes.get(link.id);
      if (!lane || lane.length < 2) {
        const geometry = drawn
          ? linkGeometry(drawn, registry, link, undefined, grid)
          : { link, path: linkRoutePath(link, from, to, undefined, grid), source: from, target: to };
        return geometry ? [[link.id, geometry] as const] : [];
      }
      const points = drawn
        ? stretchLane(lane, endShift(scene, drawn, link.source), endShift(scene, drawn, link.target))
        : lane;
      // A nudged port may slide along its side, so the ends are read back from the lane.
      const source = { point: points[0], side: from.side };
      const target = { point: points[points.length - 1], side: to.side };
      return [[link.id, { link, path: splinePath(points, grid), source, target }] as const];
    }),
  );
  // In the order given, which is the paint order.
  return links.flatMap((link) => diagrams.get(link.id) ?? geometries.get(link.id) ?? []);
};

/** How far a link end's node is drawn from where it lands; none for a free end. */
const endShift = (landed: RenderList2D, drawn: RenderList2D, end: Endpoint): Point => {
  const [from, to] = isPointEndpoint(end) ? [] : [landed.nodes[end.node], drawn.nodes[end.node]];
  return from && to ? { x: to.center.x - from.center.x, y: to.center.y - from.center.y } : { x: 0, y: 0 };
};

const isZero = ({ x, y }: Point): boolean => x === 0 && y === 0;

/**
 * The orthogonal lane `points` with its first end moved by `start` and its last by `end`: a lane whose ends move
 * together moves whole, and an end that moves alone drags the bend next to it along the end's segment, so every
 * segment stays straight. A lane of one segment gets a dogleg at its middle to take the offset.
 */
export const stretchLane = (points: readonly Point[], start: Point, end: Point): Point[] => {
  if (isZero(start) && isZero(end)) {
    return [...points];
  }
  if (start.x === end.x && start.y === end.y) {
    return points.map(({ x, y }) => ({ x: x + end.x, y: y + end.y }));
  }
  // A repeated point or one inside a straight run is not a bend: moved with an end it would tilt the run. Each point
  // is tested against the bends kept so far, so a repeated corner is kept once rather than taken for a run.
  const bends = (input: readonly Point[]): Point[] => {
    const kept: Point[] = [];
    for (const point of input) {
      const last = kept.at(-1);
      if (last && Math.abs(last.x - point.x) < ORTHO_EPSILON && Math.abs(last.y - point.y) < ORTHO_EPSILON) {
        continue;
      }
      if (kept.length >= 2 && collinear(kept[kept.length - 2], kept[kept.length - 1], point)) {
        kept.pop();
      }
      kept.push(point);
    }
    return kept;
  };
  const stretchEnd = (lane: Point[], delta: Point): Point[] => {
    if (isZero(delta) || lane.length < 2) {
      return lane;
    }
    const last = lane.length - 1;
    const [before, tip] = [lane[last - 1], lane[last]];
    const level = Math.abs(before.y - tip.y) < ORTHO_EPSILON;
    const moved = { x: tip.x + delta.x, y: tip.y + delta.y };
    if (lane.length === 2) {
      // One segment: a dogleg at its middle takes the offset across it.
      const middle = level ? (before.x + moved.x) / 2 : (before.y + moved.y) / 2;
      return level
        ? [before, { x: middle, y: before.y }, { x: middle, y: moved.y }, moved]
        : [before, { x: before.x, y: middle }, { x: moved.x, y: middle }, moved];
    }
    const bend = level ? { x: before.x, y: before.y + delta.y } : { x: before.x + delta.x, y: before.y };
    return [...lane.slice(0, last - 1), bend, moved];
  };
  // Again between the ends: the first may collapse a run, whose zero length the second would read as the wrong axis.
  const forward = bends(stretchEnd(bends(points), end));
  return stretchEnd(forward.reverse(), start).reverse();
};

const collinear = (a: Point, b: Point, c: Point): boolean =>
  (Math.abs(a.x - b.x) < ORTHO_EPSILON && Math.abs(b.x - c.x) < ORTHO_EPSILON) ||
  (Math.abs(a.y - b.y) < ORTHO_EPSILON && Math.abs(b.y - c.y) < ORTHO_EPSILON);

/** Index at which a new control point at `point` keeps the polyline `ends`+`points` in order. */
export const insertIndex = (from: Point, points: readonly Point[], to: Point, point: Point): number => {
  const polyline = [from, ...points, to];
  let best = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < polyline.length - 1; index++) {
    const distance = segmentDistance(polyline[index], polyline[index + 1], point);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
};

const segmentDistance = (a: Point, b: Point, p: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
};
