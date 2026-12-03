//
// Copyright 2026 DXOS.org
//

//
// What drawing a line does to a sketch of edges and faces, as SketchUp does it: the line is cut where it meets the
// edges already there, which are cut too, and the smallest closed loops through it are faces, in whichever plane the
// line and the edges at its ends lie. The edges of the solids standing by are sides a loop may run along. All of it
// is geometry on segments: no element, no renderer.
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
  /** Each edge's half-edge that runs it from its start to its end; its twin is the next. */
  forward: Map<string, number>;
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
  const forward = new Map<string, number>();
  for (const { id, from, to } of segments) {
    const [start, end] = [weld(from), weld(to)];
    if (start !== end) {
      forward.set(id, halves.length);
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
  return { corners, halves, leaving, forward };
};

/**
 * What a half-edge runs round with its inside on its left: the edges in order with the spurs that run into it and back
 * left out, and whether they join end to end as one ring, which a face's outline must (a line bridging two rings
 * leaves both once the bridge is left out).
 */
type Walk = { loop: string[]; ring: boolean };

/**
 * The loop each half-edge runs round, walked once a loop rather than once a half-edge: at each corner the walk takes
 * the next edge clockwise from the one it came by, which is the sharpest turn left. Undefined for a loop that bounds
 * nothing on its left (the outside of the whole figure, or a line that goes nowhere).
 */
const walksOf = ({ corners, halves, leaving }: Graph): (Walk | undefined)[] => {
  const walks: (Walk | undefined)[] = halves.map(() => undefined);
  const seen = new Set<number>();
  halves.forEach((_, start) => {
    if (seen.has(start)) {
      return;
    }
    const walked = [start];
    seen.add(start);
    for (let at = start; ;) {
      const around = leaving[halves[at].to];
      const back = around.indexOf(at ^ 1);
      at = around[(back - 1 + around.length) % around.length];
      if (at === start || seen.has(at)) {
        break;
      }
      walked.push(at);
      seen.add(at);
    }
    const area = walked.reduce((sum, index) => {
      const [from, to] = [corners[halves[index].from], corners[halves[index].to]];
      return sum + from.x * to.y - to.x * from.y;
    }, 0);
    // A spur is walked out and back, so its edges come twice; the loop is what is left.
    const uses = new Map<string, number>();
    walked.forEach((index) => uses.set(halves[index].edge, (uses.get(halves[index].edge) ?? 0) + 1));
    const kept = walked.filter((index) => uses.get(halves[index].edge) === 1);
    const loop = kept.map((index) => halves[index].edge);
    const ring = kept.every((index, at) => halves[index].to === halves[kept[(at + 1) % kept.length]].from);
    const walk = area > NEAR * NEAR && loop.length >= 3 ? { loop, ring } : undefined;
    walked.forEach((index) => (walks[index] = walk));
  });
  return walks;
};

const keyOf = (edges: readonly string[]): string => [...edges].sort().join(' ');

/** The rings among the loops the half-edges along `through` run round, each once. */
const ringsThrough = (graph: Graph, walks: readonly (Walk | undefined)[], through: readonly string[]): string[][] => {
  const found = new Map<string, string[]>();
  graph.halves.forEach((half, index) => {
    const walk = through.includes(half.edge) ? walks[index] : undefined;
    walk?.ring && !found.has(keyOf(walk.loop)) && found.set(keyOf(walk.loop), walk.loop);
  });
  return [...found.values()];
};

/**
 * The smallest closed loops that pass through each of the edges `through`, among `segments` on the plane `normal`
 * faces: the faces those edges bound, at most two an edge. Each loop is its edges in order, and each comes once.
 */
export const loopsThrough = (segments: readonly Segment[], through: readonly string[], normal: Vec3): string[][] => {
  const graph = graphOf(segments, normal);
  return graph ? ringsThrough(graph, walksOf(graph), through) : [];
};

/** What drawing a line changes: the edges it makes and the ones it cuts, and the faces it makes, changes and ends. */
export type Drawn = {
  created: Segment[];
  /** Edges that were there, now shorter: cut where the line met them, the rest of each among `created`. */
  changed: Segment[];
  faces: { created: Loop[]; changed: Loop[]; deleted: string[] };
};

/** An edge of a solid, in the layout's coordinates: a side a loop may run along, with no element until one does. */
export type Side = { from: Vec3; to: Vec3 };

const cross = (left: Vec3, right: Vec3): Vec3 => ({
  x: left.y * right.z - left.z * right.y,
  y: left.z * right.x - left.x * right.z,
  z: left.x * right.y - left.y * right.x,
});

/** Whether `point` is on the segment, its ends included. */
const onSegment = (point: Vec3, { from, to }: Side): boolean =>
  same(point, from) || same(point, to) || insideAt(point, { from, to }) !== undefined;

/** Where two segments that are not parallel cross between the ends of both; undefined where they pass or only touch. */
const crossing = (line: Side, other: Side): Vec3 | undefined => {
  const [along, across, apart] = [
    subtract(line.to, line.from),
    subtract(other.to, other.from),
    subtract(line.from, other.from),
  ];
  const turn = cross(along, across);
  // Only two that lie along one line meet at their ends alone; a shallow crossing still has its ends off the line.
  if (length(turn) <= NEAR * length(along) * length(across)) {
    const offLine = (point: Vec3): number => length(cross(subtract(point, line.from), along)) / length(along);
    if (offLine(other.from) <= NEAR && offLine(other.to) <= NEAR) {
      return undefined;
    }
  }
  const [both, others] = [dot(along, across), dot(across, across)];
  // The squared turn, rather than the difference of products it equals, which cancels to noise for shallow crossings.
  const skew = dot(turn, turn);
  if (!(skew > 0)) {
    return undefined;
  }
  const share = (both * dot(across, apart) - others * dot(along, apart)) / skew;
  const point = lerp(line.from, line.to, share);
  return insideAt(point, line) !== undefined && insideAt(point, other) !== undefined ? point : undefined;
};

/** A plane's unit normal with its first component that is not zero made positive, so a plane has one name. */
const facing = (normal: Vec3): Vec3 | undefined => {
  const size = length(normal);
  if (!(size > 0)) {
    return undefined;
  }
  const lead = [normal.x, normal.y, normal.z].find((value) => Math.abs(value) > NEAR * size) ?? 1;
  const sign = lead < 0 ? -1 : 1;
  return { x: (normal.x / size) * sign, y: (normal.y / size) * sign, z: (normal.z / size) * sign };
};

/**
 * Draws the line from `from` to `to` among the `segments` and `faces` already there and the `sides` of the solids
 * standing by.
 * - The line is cut at every edge end it runs over and wherever it crosses an edge; a piece that lies along an edge
 *   already there is not drawn again.
 * - An edge is cut where an end of the line lands on its inside and where the line crosses it; every face that named
 *   it names its pieces.
 * - A loop is looked for in each plane that holds the line and another edge or side at a point of it, and in the
 *   plane `normal` faces where the line lies in that. Each smallest loop through a piece of the line, drawn or
 *   already there, is a face, unless a face has those edges. A face made only for a loop through the line is why a
 *   face that was deleted is not made again by a line drawn elsewhere, and is by one drawn along its edge.
 * - A side a face runs along is written as an edge with it, once, so the face names elements; a loop that runs along
 *   sides alone is a face of a solid already, and makes none.
 * - A face that was a smallest loop and no longer is, since the line runs across it, ends; the loops either side of
 *   the line are among those made. A loop that is not one ring (a line bridging two rings) is no face, so a face it
 *   would replace stays.
 * `nextId` names a new edge or face.
 */
export const drawLine = ({
  segments,
  sides = [],
  faces,
  from,
  to,
  normal,
  nextId,
}: {
  segments: readonly Segment[];
  sides?: readonly Side[];
  faces: readonly Loop[];
  from: Vec3;
  to: Vec3;
  normal?: Vec3;
  nextId: (kind: 'edge' | 'face') => string;
}): Drawn => {
  const nothing: Drawn = { created: [], changed: [], faces: { created: [], changed: [], deleted: [] } };
  if (same(from, to)) {
    return nothing;
  }
  const line = { from, to };
  const joins = (segment: Side, first: Vec3, second: Vec3): boolean =>
    (same(segment.from, first) && same(segment.to, second)) || (same(segment.to, first) && same(segment.from, second));

  // A side stands among the edges under a name no element has, in pieces between the edge ends that lie on it, less
  // any piece an edge is drawn along.
  const bare = new Set<string>();
  const all: Segment[] = [...segments];
  sides.forEach((side, index) => {
    const stops = segments
      .flatMap((segment) => [segment.from, segment.to])
      .flatMap((point) => {
        const share = insideAt(point, side);
        return share === undefined ? [] : [{ point, share }];
      })
      .sort((left, right) => left.share - right.share)
      .map(({ point }) => point);
    const marks = [side.from, ...stops, side.to].filter((point, at, all) => at === 0 || !same(point, all[at - 1]));
    marks.slice(1).forEach((end, piece) => {
      const start = marks[piece];
      if (!segments.some((segment) => joins(segment, start, end))) {
        const id = `side:${index}.${piece}`;
        bare.add(id);
        all.push({ id, from: start, to: end });
      }
    });
  });

  // Where the line crosses each edge, between the ends of both.
  const crossings = new Map<string, Vec3[]>();
  const cuts: Vec3[] = [];
  for (const segment of all) {
    const point = crossing(line, segment);
    if (point) {
      cuts.push(point);
      crossings.set(segment.id, [...(crossings.get(segment.id) ?? []), point]);
    }
  }

  // Each edge cut where the line's ends land on it and where the line crosses it: the first piece keeps its name.
  const pieces = new Map<string, string[]>();
  const changed: Segment[] = [];
  const created: Segment[] = [];
  let standing: Segment[] = [];
  for (const segment of all) {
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
    if (bare.has(segment.id)) {
      // A side has no element to cut: its pieces are sides still.
      ends.slice(1).forEach((end, index) => {
        const id = `${segment.id}.${index}`;
        bare.add(id);
        standing.push({ id, from: ends[index], to: end });
      });
      continue;
    }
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
  const drawn: Segment[] = [];
  ends.slice(1).forEach((point, index) => {
    const before = ends[index];
    const along = standing.find((segment) => joins(segment, before, point));
    if (along && !bare.has(along.id)) {
      through.push(along.id);
      return;
    }
    // A piece drawn along a side is an edge there from now on, in the side's place.
    standing = standing.filter((segment) => segment !== along);
    const piece = { id: nextId('edge'), from: before, to: point };
    drawn.push(piece);
    through.push(piece.id);
  });

  // Every face names the pieces of an edge that was cut, where it named the edge.
  const renamed = faces.map((face) => ({
    ...face,
    edges: face.edges.flatMap((edge) => pieces.get(edge) ?? [edge]),
    cut: face.edges.some((edge) => pieces.has(edge)),
  }));

  // The planes a loop through the line may lie in: one for each way an edge leaves a point of the line.
  const direction = subtract(to, from);
  const planes: Vec3[] = [];
  const consider = (candidate: Vec3 | undefined): void => {
    const plane = candidate && facing(candidate);
    const holds = plane && Math.abs(dot(plane, direction)) <= NEAR * length(direction);
    if (plane && holds && !planes.some((known) => Math.abs(dot(known, plane)) >= 1 - 1e-9)) {
      planes.push(plane);
    }
  };
  consider(normal);
  for (const segment of standing) {
    if (ends.some((point) => same(point, segment.from) || same(point, segment.to))) {
      consider(cross(direction, subtract(segment.to, segment.from)));
    }
  }

  const alongSide = (segment: Segment): boolean =>
    bare.has(segment.id) || sides.some((side) => onSegment(segment.from, side) && onSegment(segment.to, side));
  const ended = new Set<(typeof renamed)[number]>();
  const found = new Map<string, string[]>();
  for (const plane of planes) {
    const onPlane = (point: Vec3): boolean => Math.abs(dot(plane, subtract(point, from))) <= NEAR;
    const before = standing.filter((segment) => onPlane(segment.from) && onPlane(segment.to));
    const after = [...before, ...drawn];
    const [beforeGraph, afterGraph] = [graphOf(before, plane), graphOf(after, plane)];
    if (!beforeGraph || !afterGraph) {
      continue;
    }
    const [beforeWalks, afterWalks] = [walksOf(beforeGraph), walksOf(afterGraph)];
    for (const face of renamed) {
      // The face's side of its first edge: the half-edge whose loop it was, which the line may have cut across.
      const [first] = face.edges;
      const key = keyOf(face.edges);
      const [start, again] = [beforeGraph.forward.get(first), afterGraph.forward.get(first)];
      const side =
        start === undefined
          ? undefined
          : [0, 1].find((turn) => {
              const walk = beforeWalks[start + turn];
              return walk?.ring === true && keyOf(walk.loop) === key;
            });
      const now = side === undefined || again === undefined ? undefined : afterWalks[again + side];
      // A face ends only for a smaller ring on its side, which it can be redrawn as; a line that leaves no ring there
      // (one bridging two rings) keeps it.
      if (side !== undefined && now?.ring && keyOf(now.loop) !== key) {
        ended.add(face);
      }
    }
    const named = new Map(after.map((segment) => [segment.id, segment]));
    for (const loop of ringsThrough(afterGraph, afterWalks, through)) {
      const members = loop.flatMap((id) => named.get(id) ?? []);
      // A loop along sides alone bounds a face its solid already has.
      if (!members.every(alongSide)) {
        found.set(keyOf(loop), loop);
      }
    }
  }
  const kept = renamed.filter((face) => !ended.has(face));
  const made = [...found.values()].filter((loop) => !kept.some(({ edges }) => keyOf(edges) === keyOf(loop)));

  // A side a new face runs along is written as an edge, under one name however many faces run along it.
  const written = new Map<string, string>();
  const sideEdges: Segment[] = [];
  const nameOf = (id: string): string => {
    if (!bare.has(id)) {
      return id;
    }
    const known = written.get(id);
    if (known !== undefined) {
      return known;
    }
    const side = standing.find((segment) => segment.id === id);
    const name = nextId('edge');
    written.set(id, name);
    side && sideEdges.push({ id: name, from: side.from, to: side.to });
    return name;
  };
  const loops = made.map((loop) => loop.map(nameOf));
  return {
    created: [...created, ...drawn, ...sideEdges],
    changed,
    faces: {
      created: loops.map((edges) => ({ id: nextId('face'), edges })),
      changed: kept.filter(({ cut }) => cut).map(({ id, edges }) => ({ id, edges })),
      deleted: [...ended].map(({ id }) => id),
    },
  };
};
