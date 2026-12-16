//
// Copyright 2026 DXOS.org
//

//
// Drawn geometry, as SketchUp has it: an `edge` element is one segment from a point to another, and a `face` element
// is the surface a loop of edges bounds, which names those edges and stores no coordinates of its own. Nothing stores
// a vertex: two edges are joined where their ends are at one place.
//

import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';

import { type Scene } from '@dxos/scene';

import { type Loop, type Segment, ringNormal } from './loops.ts';
import { triangulate } from './regions.ts';
import { type RenderItem } from './render-list.ts';
import { type MeshData } from './renderer.ts';
import { formatPoints, parsePoints } from './score.ts';

type Placed = Pick<Scene.Element3D, 'kind' | 'props' | 'center' | 'rotation' | 'scale'>;

/** How near two points are and still one, in the layout's units: beyond the rounding of a point read back from text. */
export const WELD = 1e-4;

const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const apart = (first: Scene.Vec3, second: Scene.Vec3): number =>
  Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);

/** The two ends of the edge an element stores, in its own coordinates: about its centre, before its turn and scale. */
export const edgeOf = (element: Pick<Placed, 'kind' | 'props'>): [Scene.Vec3, Scene.Vec3] | undefined => {
  const points = element.kind === 'edge' ? parsePoints(element.props?.along) : undefined;
  return points?.length === 2 ? [points[0], points[1]] : undefined;
};

/**
 * The element that stores the edge from `from` to `to`, in its layout's coordinates. Its centre is the segment's
 * middle, on the layout's thousandths, which a move keeps it on, so edges moved together stay joined; its ends are
 * written about that centre, exactly.
 */
export const edgeElement = (id: string, from: Scene.Vec3, to: Scene.Vec3): Scene.Element3D => {
  const center = { x: round((from.x + to.x) / 2), y: round((from.y + to.y) / 2), z: round((from.z + to.z) / 2) };
  const about = (point: Scene.Vec3) => ({ x: point.x - center.x, y: point.y - center.y, z: point.z - center.z });
  return { id, kind: 'edge', center, props: { along: formatPoints([about(from), about(to)]) } };
};

/** The edges a face element names, in order round it; undefined for any other element, or one that names none. */
export const faceOf = (element: Pick<Placed, 'kind' | 'props'>): string[] | undefined => {
  const edges = element.kind === 'face' ? element.props?.edges : undefined;
  const ids = typeof edges === 'string' ? edges.split(/\s+/).filter(Boolean) : [];
  return ids.length > 0 ? ids : undefined;
};

/** The element that stores a face over `edges`. */
export const faceElement = (id: string, edges: readonly string[]): Scene.Element3D => ({
  id,
  kind: 'face',
  props: { edges: edges.join(' ') },
});

/**
 * An edge's two ends in its layout's coordinates, as its item draws it: resized, turned, then moved to its centre,
 * by the same matrix the renderer places the item with.
 */
export const placedEdge = (element: Placed): [Scene.Vec3, Scene.Vec3] | undefined => {
  const ends = edgeOf(element);
  if (!ends) {
    return undefined;
  }
  const { center, rotation, scale } = element;
  const matrix = Matrix.Compose(
    new Vector3(scale?.x ?? 1, scale?.y ?? 1, scale?.z ?? 1),
    Quaternion.FromEulerAngles(radians(rotation?.x ?? 0), radians(rotation?.y ?? 0), radians(rotation?.z ?? 0)),
    new Vector3(center?.x ?? 0, center?.y ?? 0, center?.z ?? 0),
  );
  const place = ({ x, y, z }: Scene.Vec3): Scene.Vec3 => {
    const point = Vector3.TransformCoordinates(new Vector3(x, y, z), matrix);
    return { x: point.x, y: point.y, z: point.z };
  };
  return [place(ends[0]), place(ends[1])];
};

/** What is drawn in a layout: every edge where it stands, and every face with the edges it names. */
export type Sketch = { segments: Segment[]; faces: Loop[] };

/** The edges and faces among `elements`, the edges placed in the layout's coordinates; hidden ones are left out. */
export const sketchOf = (elements: Readonly<Record<string, Placed & { id: string; hidden?: boolean }>>): Sketch => {
  const segments: Segment[] = [];
  const faces: Loop[] = [];
  for (const element of Object.values(elements)) {
    if (element.hidden) {
      continue;
    }
    const ends = placedEdge(element);
    const edges = faceOf(element);
    ends && segments.push({ id: element.id, from: ends[0], to: ends[1] });
    edges && faces.push({ id: element.id, edges });
  }
  return { segments, faces };
};

/**
 * The points round a loop of `edges`, each once, as the edges join end to end; undefined where an edge is missing,
 * where they do not join into one closed ring, or where an edge is left over.
 */
export const loopRing = (
  edges: readonly string[],
  segments: ReadonlyMap<string, Segment>,
): Scene.Vec3[] | undefined => {
  const left = edges.map((id) => segments.get(id));
  const [first, ...rest] = left;
  if (!first || rest.some((segment) => !segment) || edges.length < 3) {
    return undefined;
  }
  const ring = [first.from];
  let end = first.to;
  const unused = new Set(rest);
  while (unused.size > 0) {
    const next = [...unused].find(
      (segment) => segment && (apart(segment.from, end) <= WELD || apart(segment.to, end) <= WELD),
    );
    if (!next) {
      return undefined;
    }
    unused.delete(next);
    ring.push(end);
    end = apart(next.from, end) <= WELD ? next.to : next.from;
  }
  return apart(end, first.from) <= WELD ? ring : undefined;
};

/**
 * Where a face stands: the points round it, the unit normal they turn counter-clockwise about, and their middle,
 * which is where its item is placed. Its front is up, or along x or z where it stands upright: a face stores no
 * side, and whichever way its edges happen to run, faces that lie together must show the same one. Undefined where
 * its edges no longer close a flat loop (one was moved away), and then it is not drawn.
 */
export const facePlace = (
  elements: Readonly<Record<string, Placed & { id: string; hidden?: boolean }>>,
  id: string,
): { ring: Scene.Vec3[]; normal: Scene.Vec3; center: Scene.Vec3 } | undefined => {
  const edges = elements[id] && faceOf(elements[id]);
  if (!edges) {
    return undefined;
  }
  const segments = new Map(
    edges.flatMap((edge): [string, Segment][] => {
      const ends = elements[edge] && !elements[edge].hidden ? placedEdge(elements[edge]) : undefined;
      return ends ? [[edge, { id: edge, from: ends[0], to: ends[1] }]] : [];
    }),
  );
  const joined = loopRing(edges, segments);
  const turned = joined && ringNormal(joined);
  if (!joined || !turned) {
    return undefined;
  }
  // The first of up, x and z that the normal has any of says which way is the front.
  const lead = [turned.y, turned.x, turned.z].find((part) => Math.abs(part) > WELD) ?? 1;
  const [ring, normal] =
    lead > 0 ? [joined, turned] : [[...joined].reverse(), { x: -turned.x + 0, y: -turned.y + 0, z: -turned.z + 0 }];
  const sum = ring.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y, z: total.z + point.z }));
  return { ring, normal, center: { x: sum.x / ring.length, y: sum.y / ring.length, z: sum.z / ring.length } };
};

/** The most items' triangles kept: only the ones on screen are asked for, and a face redrawn is a face anew. */
const KEPT = 256;

const drawn = new Map<string, MeshData>();

/**
 * A sketch item's geometry for the renderer, in the item's own coordinates and Babylon's winding: a face's triangles
 * about its middle, wound so its normal is its front; an edge's two ends as one degenerate triangle, which gives the
 * item its extent and is not what draws it. Kept by what it was made from, so an item that did not change is not
 * rebuilt.
 */
export const sketchData = (item: Pick<RenderItem, 'id' | 'type' | 'elements'>): MeshData | undefined => {
  const element = item.elements[item.id];
  if (!element || (item.type !== 'edge' && item.type !== 'face')) {
    return undefined;
  }
  const place = item.type === 'face' ? facePlace(item.elements, item.id) : undefined;
  const ends = item.type === 'edge' ? edgeOf(element) : undefined;
  const key = JSON.stringify(place ? [place.ring, place.normal] : ends);
  if (!place && !ends) {
    return undefined;
  }
  let data = drawn.get(key);
  if (!data) {
    drawn.size >= KEPT && drawn.clear();
    const positions: number[] = [];
    if (place) {
      const { ring, normal, center } = place;
      const corners = triangulate(ring, normal);
      for (let offset = 0; offset + 2 < corners.length; offset += 3) {
        // Counter-clockwise about the normal as traced; Babylon's front runs clockwise, so the last two swap.
        for (const corner of [corners[offset], corners[offset + 2], corners[offset + 1]]) {
          positions.push(ring[corner].x - center.x, ring[corner].y - center.y, ring[corner].z - center.z);
        }
      }
    } else if (ends) {
      for (const { x, y, z } of [ends[0], ends[1], ends[1]]) {
        positions.push(x, y, z);
      }
    }
    data = {
      positions: new Float32Array(positions),
      indices: Uint32Array.from({ length: positions.length / 3 }, (_, index) => index),
    };
    drawn.set(key, data);
  }
  return data;
};
