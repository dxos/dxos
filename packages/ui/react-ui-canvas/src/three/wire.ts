//
// Copyright 2026 DXOS.org
//

//
// Wires: lines drawn point to point, free of any other element, stored as elements of kind `wire`. A wire that is
// closed and flat bounds a surface, which is drawn filled; any other wire is drawn as its line alone.
//

import { type Scene } from '@dxos/scene';

import { triangulate } from './regions.ts';
import { type RenderItem } from './render-list.ts';
import { type MeshData } from './renderer.ts';
import { formatPoints, parsePoints } from './score.ts';

/**
 * A line drawn through `points` in order, in its element's own coordinates (the layout's until the element is moved,
 * turned or resized, which carries the line with it). `closed` joins the last point back to the first.
 */
export type Wire = { points: Scene.Vec3[]; closed: boolean };

/** Half the width a wire is drawn at, in its own units: a line has no area to draw or to pick, so it is a thin bar. */
export const WIRE_RADIUS = 0.015;

/** The sides of the bar a wire's segment is drawn as. */
const SIDES = 6;

/** How far off a plane, as a share of the wire's extent (of 1 at the least), a point may be and the wire still flat. */
const FLAT = 1e-4;

const subtract = (left: Scene.Vec3, right: Scene.Vec3): Scene.Vec3 => ({
  x: left.x - right.x,
  y: left.y - right.y,
  z: left.z - right.z,
});

const dot = (left: Scene.Vec3, right: Scene.Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;

const cross = (left: Scene.Vec3, right: Scene.Vec3): Scene.Vec3 => ({
  x: left.y * right.z - left.z * right.y,
  y: left.z * right.x - left.x * right.z,
  z: left.x * right.y - left.y * right.x,
});

const length = (vector: Scene.Vec3): number => Math.hypot(vector.x, vector.y, vector.z);

/** The wire an element stores; undefined for any other element, or one with fewer than two points. */
export const wireOf = (element: Pick<Scene.Element3D, 'kind' | 'props'>): Wire | undefined => {
  if (element.kind !== 'wire') {
    return undefined;
  }
  const points = parsePoints(element.props?.along);
  return points && points.length >= 2 ? { points, closed: element.props?.closed === true } : undefined;
};

/** The props that store a wire: its points as one string, as `.dx` text prints them, and `closed` only when it is. */
export const wireProps = ({ points, closed }: Wire): { along: string; closed?: true } => ({
  along: formatPoints(points),
  ...(closed ? { closed: true } : {}),
});

/** The element that stores a wire. */
export const wireElement = (id: string, wire: Wire): Scene.Element3D => ({ id, kind: 'wire', props: wireProps(wire) });

/**
 * The unit normal of the plane a ring of `points` lies on, by Newell's sum, about which the ring turns
 * counter-clockwise; undefined where the ring bounds no area or a point is off the plane.
 */
export const wirePlane = (points: readonly Scene.Vec3[]): Scene.Vec3 | undefined => {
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
  if (!(size > FLAT * extent * extent)) {
    return undefined;
  }
  const normal = { x: sum.x / size, y: sum.y / size, z: sum.z / size };
  const flat = points.every((point) => Math.abs(dot(normal, subtract(point, points[0]))) <= FLAT * extent);
  return flat ? normal : undefined;
};

/** Whether a wire bounds a surface: it is closed, and its points lie on one plane round some area. */
export const isSurface = (wire: Wire): boolean => wire.closed && wirePlane(wire.points) !== undefined;

/**
 * The triangles a wire is drawn with, in its own coordinates and Babylon's winding: a thin bar along each of its
 * segments, and, where it bounds a surface, the surface between them. Both sides of it are to be drawn.
 */
export const wireMesh = (wire: Wire): MeshData => {
  const positions: number[] = [];
  /** A triangle wound so that `outward` is on its front, which Babylon takes to be the side it runs clockwise from. */
  const triangle = (first: Scene.Vec3, second: Scene.Vec3, third: Scene.Vec3, outward: Scene.Vec3) => {
    const facing = dot(cross(subtract(third, first), subtract(second, first)), outward) >= 0;
    for (const { x, y, z } of facing ? [first, second, third] : [first, third, second]) {
      positions.push(x, y, z);
    }
  };
  const { points, closed } = wire;
  const ends = closed && points.length >= 3 ? [...points, points[0]] : points;
  ends.slice(1).forEach((to, index) => {
    const from = ends[index];
    const along = subtract(to, from);
    const span = length(along);
    if (!(span > 0)) {
      return;
    }
    // Two directions square to the segment and to each other: the bar's ring is drawn round them.
    const unit = { x: along.x / span, y: along.y / span, z: along.z / span };
    const helper = Math.abs(unit.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const side = cross(helper, unit);
    const across = { x: side.x / length(side), y: side.y / length(side), z: side.z / length(side) };
    const up = cross(unit, across);
    const out = (step: number): Scene.Vec3 => {
      const angle = (2 * Math.PI * step) / SIDES;
      return {
        x: Math.cos(angle) * across.x + Math.sin(angle) * up.x,
        y: Math.cos(angle) * across.y + Math.sin(angle) * up.y,
        z: Math.cos(angle) * across.z + Math.sin(angle) * up.z,
      };
    };
    const at = (end: Scene.Vec3, direction: Scene.Vec3): Scene.Vec3 => ({
      x: end.x + direction.x * WIRE_RADIUS,
      y: end.y + direction.y * WIRE_RADIUS,
      z: end.z + direction.z * WIRE_RADIUS,
    });
    for (let step = 0; step < SIDES; step++) {
      const [here, next, middle] = [out(step), out(step + 1), out(step + 0.5)];
      triangle(at(from, here), at(from, next), at(to, next), middle);
      triangle(at(from, here), at(to, next), at(to, here), middle);
    }
  });
  const normal = closed ? wirePlane(points) : undefined;
  if (normal) {
    const corners = triangulate(points, normal);
    for (let offset = 0; offset + 2 < corners.length; offset += 3) {
      triangle(points[corners[offset]], points[corners[offset + 1]], points[corners[offset + 2]], normal);
    }
  }
  return {
    positions: new Float32Array(positions),
    indices: Uint32Array.from({ length: positions.length / 3 }, (_, index) => index),
    twoSided: true,
  };
};

/** The most wires' triangles kept: each point drawn makes a wire anew, and only the ones on screen are asked for. */
const KEPT = 256;

const drawn = new Map<string, MeshData>();

/** A wire item's triangles for the renderer; one per line drawn, so an item that did not change is not rebuilt. */
export const wireData = (item: Pick<RenderItem, 'id' | 'type' | 'elements'>): MeshData | undefined => {
  const element = item.type === 'wire' ? item.elements[item.id] : undefined;
  const wire = element && wireOf(element);
  if (!wire) {
    return undefined;
  }
  const key = JSON.stringify(wireProps(wire));
  let data = drawn.get(key);
  if (!data) {
    drawn.size >= KEPT && drawn.clear();
    data = wireMesh(wire);
    drawn.set(key, data);
  }
  return data;
};
