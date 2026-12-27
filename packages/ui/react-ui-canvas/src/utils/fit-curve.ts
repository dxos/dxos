//
// Copyright 2026 DXOS.org
//

//
// Least-squares Bézier fitting of a sampled stroke (Schneider, "An Algorithm for Automatically Fitting Digitized
// Curves", Graphics Gems, 1990): a few cubics that stay within a tolerance of every sample, where a spline through
// simplified samples would keep a vertex for every wobble of the hand.
//

import { type Point, type PolylineBend } from '@dxos/scene';

/** A fitted stroke: the cubics' end points, and a bend for each segment holding its two handles. */
export type FittedCurve = { points: Point[]; bends: PolylineBend[] };

type Cubic = readonly [Point, Point, Point, Point];

/** Newton-Raphson passes that may tighten a nearly fitting cubic before it is split. */
const MAX_ITERATIONS = 8;

/** How far past the tolerance a cubic may lie and still be refined rather than split. */
const REFINE_FACTOR = 4;

const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (a: Point, factor: number): Point => ({ x: a.x * factor, y: a.y * factor });
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const length = (a: Point): number => Math.hypot(a.x, a.y);
const distance = (a: Point, b: Point): number => length(sub(a, b));
const normalize = (a: Point): Point => {
  const size = length(a);
  return size > 0 ? scale(a, 1 / size) : { x: 0, y: 0 };
};

const bezier = ([p0, p1, p2, p3]: Cubic, t: number): Point => {
  const s = 1 - t;
  return {
    x: s * s * s * p0.x + 3 * s * s * t * p1.x + 3 * s * t * t * p2.x + t * t * t * p3.x,
    y: s * s * s * p0.y + 3 * s * s * t * p1.y + 3 * s * t * t * p2.y + t * t * t * p3.y,
  };
};

const derivative = ([p0, p1, p2, p3]: Cubic, t: number): Point => {
  const s = 1 - t;
  return add(add(scale(sub(p1, p0), 3 * s * s), scale(sub(p2, p1), 6 * s * t)), scale(sub(p3, p2), 3 * t * t));
};

const second = ([p0, p1, p2, p3]: Cubic, t: number): Point =>
  add(scale(add(sub(p2, scale(p1, 2)), p0), 6 * (1 - t)), scale(add(sub(p3, scale(p2, 2)), p1), 6 * t));

/** Each sample's share of the way along the polyline through them, by chord length. */
const chordParameters = (points: readonly Point[]): number[] => {
  const lengths: number[] = [];
  points.forEach((point, index) =>
    lengths.push(index === 0 ? 0 : lengths[index - 1] + distance(points[index - 1], point)),
  );
  const total = lengths[lengths.length - 1];
  return lengths.map((value) => (total > 0 ? value / total : 0));
};

/** The cubic from the first sample to the last, leaving and arriving along the given tangents, nearest the samples. */
const generate = (points: readonly Point[], params: readonly number[], left: Point, right: Point): Cubic => {
  const first = points[0];
  const last = points[points.length - 1];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  params.forEach((t, index) => {
    const s = 1 - t;
    const a0 = scale(left, 3 * s * s * t);
    const a1 = scale(right, 3 * s * t * t);
    c00 += dot(a0, a0);
    c01 += dot(a0, a1);
    c11 += dot(a1, a1);
    const rest = sub(points[index], bezier([first, first, last, last], t));
    x0 += dot(a0, rest);
    x1 += dot(a1, rest);
  });
  const determinant = c00 * c11 - c01 * c01;
  let alphaLeft = determinant === 0 ? 0 : (x0 * c11 - x1 * c01) / determinant;
  let alphaRight = determinant === 0 ? 0 : (c00 * x1 - c01 * x0) / determinant;
  // A degenerate or backwards solution falls back to handles a third of the chord long, which never loop.
  const chord = distance(first, last);
  const epsilon = 1e-6 * chord;
  if (alphaLeft < epsilon || alphaRight < epsilon) {
    alphaLeft = chord / 3;
    alphaRight = chord / 3;
  }
  return [first, add(first, scale(left, alphaLeft)), add(last, scale(right, alphaRight)), last];
};

/** Moves each sample's parameter toward the nearest point of the cubic (one Newton-Raphson step). */
const reparameterize = (cubic: Cubic, points: readonly Point[], params: readonly number[]): number[] =>
  params.map((t, index) => {
    const delta = sub(bezier(cubic, t), points[index]);
    const d1 = derivative(cubic, t);
    const d2 = second(cubic, t);
    const denominator = dot(d1, d1) + dot(delta, d2);
    return denominator === 0 ? t : Math.min(1, Math.max(0, t - dot(delta, d1) / denominator));
  });

/** The sample furthest from the cubic, by squared distance, and its index. */
const maxError = (cubic: Cubic, points: readonly Point[], params: readonly number[]) =>
  params.reduce(
    (worst, t, index) => {
      const offset = sub(bezier(cubic, t), points[index]);
      const error = dot(offset, offset);
      return error > worst.error ? { error, index } : worst;
    },
    { error: 0, index: Math.floor(points.length / 2) },
  );

const fitCubic = (points: readonly Point[], left: Point, right: Point, tolerance: number): Cubic[] => {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 2) {
    const reach = distance(first, last) / 3;
    return [[first, add(first, scale(left, reach)), add(last, scale(right, reach)), last]];
  }
  const limit = tolerance * tolerance;
  let params = chordParameters(points);
  let cubic = generate(points, params, left, right);
  let worst = maxError(cubic, points, params);
  if (worst.error < limit) {
    return [cubic];
  }
  if (worst.error < limit * REFINE_FACTOR) {
    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      params = reparameterize(cubic, points, params);
      cubic = generate(points, params, left, right);
      worst = maxError(cubic, points, params);
      if (worst.error < limit) {
        return [cubic];
      }
    }
  }
  // Split at the worst sample, which both halves share, with one tangent there so the curve stays smooth.
  const split = Math.min(Math.max(worst.index, 1), points.length - 2);
  const center = normalize(sub(points[split - 1], points[split + 1]));
  return [
    ...fitCubic(points.slice(0, split + 1), left, center, tolerance),
    ...fitCubic(points.slice(split), scale(center, -1), right, tolerance),
  ];
};

/** Samples either side of an end that its tangent is taken across. */
const TANGENT_SAMPLES = 3;

/** A closed stroke's samples without the last ones that came back within `tolerance` of its start. */
const trimClosing = (points: readonly Point[], tolerance: number): Point[] => {
  let end = points.length;
  while (end > 3 && distance(points[end - 1], points[0]) < tolerance) {
    end--;
  }
  return points.slice(0, end);
};

/**
 * Cubics within `tolerance` of every sample of a stroke. A `closed` stroke is fitted from its first sample round to
 * itself, leaving and arriving along one tangent, so the loop has no corner where it shuts.
 */
export const fitCurve = (samples: readonly Point[], tolerance: number, closed = false): FittedCurve => {
  const points = samples.filter(
    (point, index) => index === 0 || point.x !== samples[index - 1].x || point.y !== samples[index - 1].y,
  );
  if (points.length < 2) {
    return { points: [...points], bends: [] };
  }
  // The hand ends a closed stroke on or just short of its start: those last samples would make a closing segment of
  // almost no length, with no direction of its own.
  const open = closed ? trimClosing(points, tolerance) : points;
  const loop = closed && open.length > 2;
  const path = loop ? [...open, open[0]] : open;
  const count = path.length;
  // An end's direction is taken a few samples in, so one jittery sample does not set it.
  const reach = Math.max(1, Math.min(TANGENT_SAMPLES, Math.floor((open.length - 1) / 2)));
  const left = loop ? normalize(sub(open[reach], open[open.length - reach])) : normalize(sub(path[reach], path[0]));
  const right = loop ? scale(left, -1) : normalize(sub(path[count - 1 - reach], path[count - 1]));
  const cubics = fitCubic(path, left, right, tolerance);
  // A closed polyline's last segment runs back to its first point, so the end the loop returns to is not repeated.
  const ends = cubics.map(([start]) => start);
  return {
    points: loop ? ends : [...ends, cubics[cubics.length - 1][3]],
    bends: cubics.map(([, control, handle], segment) => ({ segment, control, second: handle })),
  };
};
