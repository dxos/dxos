//
// Copyright 2026 DXOS.org
//

//
// What drawing a line does to a sketch of edges and faces, as SketchUp does it: the line is cut where it meets the
// edges already there, which are cut too, and the smallest closed loops through it are faces. All of it is geometry
// on segments: no element, no renderer.
//

import { type Scene } from '@dxos/scene';

import { planeBasis, toPlane } from './regions.ts';

type Vec3 = Scene.Vec3;
type Flat = { x: number; y: number };

/** An edge where it stands, in its layout's coordinates. */
export type Segment = { id: string; from: Vec3; to: Vec3 };

/** A face: the edges round it. */
export type Loop = { id: string; edges: string[] };

/** How near two points are and still one, and how far off a plane or a line a point may be and still on it. */
const NEAR = 1e-4;

const subtract = (left: Vec3, right: Vec3): Vec3 => ({ x: left.x - right.x, y: left.y - right.y, z: left.z - right.z });

const dot = (left: Vec3, right: Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

const length = (vector: Vec3): number => Math.hypot(vector.x, vector.y, vector.z);

const same = (first: Vec3, second: Vec3): boolean => length(subtract(first, second)) <= NEAR;

const lerp = (from: Vec3, to: Vec3, share: number): Vec3 => ({
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
  z: from.z + (to.z - from.z) * share,
});

/**
 * The unit normal of the plane a ring of `points` lies on, by Newell's sum, about which the ring turns
 * counter-clockwise; undefined where the ring bounds no area or a point is off the plane.
 */
export const ringNormal = (points: readonly Vec3[]): Vec3 | undefined => {
  if (points.length < 3) {
    return undefined;
  }
  const sum = points.reduce(
    (total, from, index) => {
      const to = points[(index + 1) % points.length];
      return {
        x: total.x + (from.y - to.y) * (from.z + to.z),
        y: total.y + (from.z - to.z) * (from.x + to.x),
        z: total.z + (from.x - to.x) * (from.y + to.y),
      };
    },
    { x: 0, y: 0, z: 0 },
  );
  const size = length(sum);
  const extent = Math.max(1, ...points.map((point) => length(subtract(point, points[0]))));
  // Twice the area: under the tolerance squared the ring is a line, however its points wander.
  if (!(size > NEAR * extent * extent)) {
    return undefined;
  }
  const normal = { x: sum.x / size, y: sum.y / size, z: sum.z / size };
  const flat = points.every((point) => Math.abs(dot(normal, subtract(point, points[0]))) <= NEAR * extent);
  return flat ? normal : undefined;
};

/** How far along `segment` a point on its inside is, as a share of it; undefined off the segment or at an end of it. */
const insideAt = (point: Vec3, { from, to }: Pick<Segment, 'from' | 'to'>): number | undefined => {
  const along = subtract(to, from);
  const span = length(along);
  if (!(span > NEAR)) {
    return undefined;
  }
  const share = dot(subtract(point, from), along) / (span * span);
  const inside = share * span > NEAR && (1 - share) * span > NEAR;
  return inside && same(point, lerp(from, to, share)) ? share : undefined;
};

/** The segments joined into a graph on a plane: its corners, and a half-edge each way along every segment. */
type Graph = {
  corners: Flat[];
  halves: { edge: string; from: number; to: number }[];
  /** The half-edges leaving each corner, counter-clockwise by direction. */
  leaving: number[][];
};

const graphOf = (segments: readonly Segment[], normal: Vec3): Graph | undefined => {
  const basis = planeBasis(normal);
  if (!basis) {
    return undefined;
  }
  const corners: Flat[] = [];
  const weld = (point: Vec3): number => {
    const flat = toPlane(basis, point);
    const found = corners.findIndex((other) => Math.hypot(other.x - flat.x, other.y - flat.y) <= NEAR);
    return found === -1 ? corners.push(flat) - 1 : found;
  };
  const halves: Graph['halves'] = [];
  for (const { id, from, to } of segments) {
    const [start, end] = [weld(from), weld(to)];
    if (start !== end) {
      // A half-edge and its twin sit side by side, so each is the other's index with its last bit turned.
      halves.push({ edge: id, from: start, to: end }, { edge: id, from: end, to: start });
    }
  }
  const leaving: number[][] = corners.map(() => []);
  halves.forEach((half, index) => leaving[half.from].push(index));
  const heading = (index: number): number => {
    const { from, to } = halves[index];
    return Math.atan2(corners[to].y - corners[from].y, corners[to].x - corners[from].x);
  };
  leaving.forEach((around) => around.sort((left, right) => heading(left) - heading(right)));
  return { corners, halves, leaving };
};

/**
 * The loop a half-edge runs round with the loop's inside on its left: at each corner it takes the next edge clockwise
 * from the one it came by, which is the sharpest turn left. The edges of the loop in order, with the spurs that run
 * into it and back left out; undefined for a loop that bounds nothing on its left (the outside of the whole figure,
 * or a line that goes nowhere).
 */
const loopFrom = ({ corners, halves, leaving }: Graph, start: number): string[] | undefined => {
  const walked = [start];
  for (let at = start; ;) {
    const around = leaving[halves[at].to];
    const back = around.indexOf(at ^ 1);
    at = around[(back - 1 + around.length) % around.length];
    if (at === start) {
      break;
    }
    walked.push(at);
    if (walked.length > halves.length) {
      return undefined;
    }
  }
  const area = walked.reduce((sum, index) => {
    const [from, to] = [corners[halves[index].from], corners[halves[index].to]];
    return sum + from.x * to.y - to.x * from.y;
  }, 0);
  if (!(area > NEAR * NEAR)) {
    return undefined;
  }
  const edges = walked.map((index) => halves[index].edge);
  // A spur is walked out and back, so its edges come twice; the loop is what is left.
  const loop = edges.filter((edge) => edges.indexOf(edge) === edges.lastIndexOf(edge));
  return loop.length >= 3 ? loop : undefined;
};

const keyOf = (edges: readonly string[]): string => [...edges].sort().join(' ');

/**
 * The smallest closed loops that pass through each of the edges `through`, among `segments` on the plane `normal`
 * faces: the faces those edges bound, at most two an edge. Each loop is its edges in order, and each comes once.
 */
export const loopsThrough = (segments: readonly Segment[], through: readonly string[], normal: Vec3): string[][] => {
  const graph = graphOf(segments, normal);
  if (!graph) {
    return [];
  }
  const found = new Map<string, string[]>();
  graph.halves.forEach((half, index) => {
    const loop = through.includes(half.edge) ? loopFrom(graph, index) : undefined;
    loop && !found.has(keyOf(loop)) && found.set(keyOf(loop), loop);
  });
  return [...found.values()];
};

/** What drawing a line changes: the edges it makes and the ones it cuts, and the faces it makes, changes and ends. */
export type Drawn = {
  created: Segment[];
  /** Edges that were there, now shorter: cut where the line met them, the rest of each among `created`. */
  changed: Segment[];
  faces: { created: Loop[]; changed: Loop[]; deleted: string[] };
};

/**
 * Draws the line from `from` to `to` on the plane through `from` that `normal` faces, among the `segments` and
 * `faces` already there.
 * - The line is cut at every edge end it runs over and, on that plane, wherever it crosses an edge; a piece that lies
 *   along an edge already there is not drawn again.
 * - An edge is cut where an end of the line lands on its inside and where the line crosses it; every face that named
 *   it names its pieces.
 * - Each smallest loop through a piece of the line, drawn or already there, is a face, unless a face has those edges.
 *   A face made only for a loop through the line is why a face that was deleted is not made again by a line drawn
 *   elsewhere, and is by one drawn along its edge.
 * - A face that was a smallest loop and no longer is, since the line runs across it, ends; the loops either side of
 *   the line are among those made.
 * `nextId` names a new edge or face.
 */
export const drawLine = ({
  segments,
  faces,
  from,
  to,
  normal,
  nextId,
}: {
  segments: readonly Segment[];
  faces: readonly Loop[];
  from: Vec3;
  to: Vec3;
  normal: Vec3;
  nextId: (kind: 'edge' | 'face') => string;
}): Drawn => {
  const nothing: Drawn = { created: [], changed: [], faces: { created: [], changed: [], deleted: [] } };
  const basis = planeBasis(normal);
  if (!basis || same(from, to)) {
    return nothing;
  }
  const onPlane = (point: Vec3): boolean => Math.abs(dot(basis.normal, subtract(point, from))) <= NEAR;
  const flatOf = (point: Vec3): Flat => toPlane(basis, point, from);
  const line = { from, to };

  // Where the line crosses each edge on its plane, between the ends of both.
  const crossings = new Map<string, Vec3[]>();
  const cuts: Vec3[] = [];
  const [start, end] = [flatOf(from), flatOf(to)];
  for (const segment of segments) {
    if (!onPlane(segment.from) || !onPlane(segment.to)) {
      continue;
    }
    const [first, second] = [flatOf(segment.from), flatOf(segment.to)];
    const [along, across] = [
      { x: end.x - start.x, y: end.y - start.y },
      { x: second.x - first.x, y: second.y - first.y },
    ];
    const turn = along.x * across.y - along.y * across.x;
    // Two that run the same way meet at their ends or lie along each other, which the ends alone settle.
    if (Math.abs(turn) <= NEAR * Math.hypot(along.x, along.y) * Math.hypot(across.x, across.y)) {
      continue;
    }
    const share = ((first.x - start.x) * across.y - (first.y - start.y) * across.x) / turn;
    const point = lerp(from, to, share);
    if (insideAt(point, line) !== undefined && insideAt(point, segment) !== undefined) {
      cuts.push(point);
      crossings.set(segment.id, [...(crossings.get(segment.id) ?? []), point]);
    }
  }

  // Each edge cut where the line's ends land on it and where the line crosses it: the first piece keeps its name.
  const pieces = new Map<string, string[]>();
  const changed: Segment[] = [];
  const created: Segment[] = [];
  const standing: Segment[] = [];
  for (const segment of segments) {
    const stops = [from, to, ...(crossings.get(segment.id) ?? [])]
      .flatMap((point) => {
        const share = insideAt(point, segment);
        return share === undefined ? [] : [{ point, share }];
      })
      .sort((left, right) => left.share - right.share)
      .filter(({ point }, index, all) => index === 0 || !same(point, all[index - 1].point));
    if (stops.length === 0) {
      standing.push(segment);
      continue;
    }
    const ends = [segment.from, ...stops.map(({ point }) => point), segment.to];
    const names = ends.slice(1).map((_, index) => (index === 0 ? segment.id : nextId('edge')));
    pieces.set(segment.id, names);
    names.forEach((id, index) => {
      const piece = { id, from: ends[index], to: ends[index + 1] };
      (index === 0 ? changed : created).push(piece);
      standing.push(piece);
    });
  }

  // The line itself, cut at every edge end it runs over and every crossing; a piece along an edge is that edge.
  const stops = [
    ...cuts,
    ...standing.flatMap((segment) => [segment.from, segment.to]).filter((point) => insideAt(point, line) !== undefined),
  ]
    .map((point) => ({ point, share: insideAt(point, line) ?? 0 }))
    .sort((left, right) => left.share - right.share);
  const ends = [from, ...stops.map(({ point }) => point), to].filter(
    (point, index, all) => index === 0 || !same(point, all[index - 1]),
  );
  const through: string[] = [];
  ends.slice(1).forEach((point, index) => {
    const before = ends[index];
    const along = standing.find(
      (segment) =>
        (same(segment.from, before) && same(segment.to, point)) ||
        (same(segment.to, before) && same(segment.from, point)),
    );
    if (along) {
      through.push(along.id);
      return;
    }
    const piece = { id: nextId('edge'), from: before, to: point };
    created.push(piece);
    through.push(piece.id);
  });

  // Every face names the pieces of an edge that was cut, where it named the edge.
  const renamed = faces.map((face) => ({
    ...face,
    edges: face.edges.flatMap((edge) => pieces.get(edge) ?? [edge]),
    cut: face.edges.some((edge) => pieces.has(edge)),
  }));

  const before = standing.filter((segment) => onPlane(segment.from) && onPlane(segment.to));
  const after = [...before, ...created.filter((piece) => !standing.includes(piece))];
  const isSmallest = (among: readonly Segment[], edges: readonly string[]): boolean =>
    loopsThrough(among, edges.slice(0, 1), normal).some((loop) => keyOf(loop) === keyOf(edges));
  const ended = renamed.filter(({ edges }) => isSmallest(before, edges) && !isSmallest(after, edges));
  const kept = renamed.filter((face) => !ended.includes(face));
  const made = loopsThrough(after, through, normal).filter(
    (loop) => !kept.some(({ edges }) => keyOf(edges) === keyOf(loop)),
  );
  return {
    created,
    changed,
    faces: {
      created: made.map((edges) => ({ id: nextId('face'), edges })),
      changed: kept.filter(({ cut }) => cut).map(({ id, edges }) => ({ id, edges })),
      deleted: ended.map(({ id }) => id),
    },
  };
};
