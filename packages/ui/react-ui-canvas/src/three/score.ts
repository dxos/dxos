//
// Copyright 2026 DXOS.org
//

//
// Scores: lines drawn across a face of another element, stored as elements of kind `score` beside it. A score cuts
// nothing by itself: it splits the face it lies on into regions, each of which can be pushed or pulled on its own.
//

import { type Scene } from '@dxos/scene';

/**
 * A line across a face of `target`, in the target's own coordinates (those its surface is drawn in: a unit shape's for
 * a primitive, its built geometry's for a solid), so it keeps its place on the face as the target is moved, turned or
 * resized.
 */
export type Score = {
  target: string;
  /** The face's outward normal. */
  face: Scene.Vec3;
  /** The line's points in order; each consecutive pair is a cut. */
  points: Scene.Vec3[];
};

const precise = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

/** Points as props hold them, `x,y,z x,y,z ...`, which `.dx` text prints as one string. */
export const formatPoints = (points: readonly Scene.Vec3[]): string =>
  points.map(({ x, y, z }) => [x, y, z].map(precise).join(',')).join(' ');

/** The points written `x,y,z x,y,z ...`; undefined unless every entry is a point. */
export const parsePoints = (text: unknown): Scene.Vec3[] | undefined => {
  if (typeof text !== 'string') {
    return undefined;
  }
  const entries = text.split(/\s+/).filter(Boolean);
  const points = entries.flatMap((entry): Scene.Vec3[] => {
    const parts = entry.split(',');
    // `Number('')` is 0, which would read a missing coordinate as the origin's.
    const [x, y, z] = parts.map((part) => (part === '' ? Number.NaN : Number(part)));
    return parts.length === 3 && [x, y, z].every(Number.isFinite) ? [{ x, y, z }] : [];
  });
  return points.length === entries.length ? points : undefined;
};

const isVec3 = (value: unknown): value is Scene.Vec3 =>
  typeof value === 'object' &&
  value !== null &&
  'x' in value &&
  'y' in value &&
  'z' in value &&
  typeof value.x === 'number' &&
  typeof value.y === 'number' &&
  typeof value.z === 'number';

/** The score an element stores; undefined for any other element, or one whose target, face or line is malformed. */
export const scoreOf = (element: Pick<Scene.Element3D, 'kind' | 'props'>): Score | undefined => {
  if (element.kind !== 'score') {
    return undefined;
  }
  const { target, face, along } = element.props ?? {};
  const points = parsePoints(along);
  return typeof target === 'string' && isVec3(face) && points && points.length >= 2
    ? { target, face: { x: face.x, y: face.y, z: face.z }, points }
    : undefined;
};

/** The element that stores a score. */
export const scoreElement = (id: string, { target, face, points }: Score): Scene.Element3D => ({
  id,
  kind: 'score',
  props: { target, face: { x: precise(face.x), y: precise(face.y), z: precise(face.z) }, along: formatPoints(points) },
});
