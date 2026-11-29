//
// Copyright 2026 DXOS.org
//

//
// The parts of an opened element as the 3D editor selects them: how a face, an edge and a point are told apart, which
// of them an element offers as it is drawn, and which a marquee or a click picks.
//

import { type Part, type PartSelection, marqueeSelection } from '@dxos/react-ui-canvas';
import { type MeshParts } from '@dxos/react-ui-canvas/3d';
import { type Bounds, type Point, type Scene } from '@dxos/scene';

/** A face of an element as the editor picks it: the element, the face's outward normal and, where it is not a whole side, its outline. */
export type ElementFace = { element: string; normal: Scene.Vec3; region?: readonly Scene.Vec3[] };

/** How finely a part's coordinates are told apart: a ten-thousandth of a unit, well under any corner's distance from the next. */
const GRAIN = 1e4;

const named = ({ x, y, z }: Scene.Vec3): string => [x, y, z].map((value) => Math.round(value * GRAIN) + 0).join(',');

/**
 * A part's name: two parts with one name are the same part. A point is named by where it is, an edge by its two ends in
 * either order, and a face by its outline from any start, or by its normal where it is a whole side.
 */
export const partKey = (part: Part): string => {
  switch (part.part) {
    case 'point':
      return `point:${named(part.at)}`;
    case 'edge':
      return `edge:${part.ends.map(named).sort().join('|')}`;
    case 'face': {
      if (!part.region) {
        return `face:${named(part.normal)}`;
      }
      const corners = part.region.map(named);
      const start = corners.indexOf([...corners].sort()[0]);
      return `face:${[...corners.slice(start), ...corners.slice(0, start)].join('|')}`;
    }
  }
};

/** Whether two parts are the same part. */
export const samePart = (first: Part, second: Part): boolean => partKey(first) === partKey(second);

/** `parts` with `part` taken out where it was selected and added where it was not, as a Shift click toggles an element. */
export const toggleParts = (parts: readonly Part[], part: Part): Part[] =>
  marqueeSelection(parts, [part], 'toggle', partKey);

/** A face as a part. */
export const facePart = ({ normal, region }: ElementFace): Part => ({
  part: 'face',
  normal,
  ...(region ? { region } : {}),
});

/** An element opened to its parts with `face` selected, as a double-click on it leaves it. */
export const openedTo = (face: ElementFace): PartSelection => ({ element: face.element, parts: [facePart(face)] });

/** The one selected face, which Extrude acts on: none while several parts, or an edge or a point, are selected. */
export const selectedFace = (selection: PartSelection | undefined): ElementFace | undefined => {
  const [only, ...rest] = selection?.parts ?? [];
  return selection && only?.part === 'face' && rest.length === 0
    ? { element: selection.element, normal: only.normal, ...(only.region ? { region: only.region } : {}) }
    : undefined;
};

/** What is selected of an opened element, in words: `1 face, 2 edges, 3 points`; empty when nothing is. */
export const partsSummary = (parts: readonly Part[]): string =>
  (['face', 'edge', 'point'] as const)
    .flatMap((kind) => {
      const count = parts.filter((part) => part.part === kind).length;
      return count === 0 ? [] : [`${count} ${kind}${count === 1 ? '' : 's'}`];
    })
    .join(', ');

type ToScreen = (point: Scene.Vec3) => Point | undefined;

/**
 * A part an opened element offers, as it is drawn: the part (in the element's own coordinates), its corners in the
 * world, and whether it faces the camera.
 */
export type OfferedPart = { part: Part; corners: readonly Scene.Vec3[]; front: boolean };

/** A face an element offers, in the world: its normal, its outline, whether it is a whole side, and the plane it lies on. */
export type OfferedFace = { normal: Scene.Vec3; ring: readonly Scene.Vec3[]; plain: boolean; plane: number };

/**
 * Whether a face faces the camera. Its outline runs counter-clockwise about its normal by the right-hand rule, and the
 * view is left-handed, as Babylon's is, so seen from outside it turns clockwise: on screen, where y runs down, its
 * signed area is positive. A face with a corner behind the camera does not face it.
 */
export const facesCamera = (ring: readonly Scene.Vec3[], toScreen: ToScreen): boolean => {
  const flat = ring.flatMap((point) => toScreen(point) ?? []);
  if (flat.length !== ring.length || flat.length < 3) {
    return false;
  }
  const turn = flat.reduce((sum, point, index) => {
    const next = flat[(index + 1) % flat.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  return turn > 0;
};

/**
 * The parts an element offers: its `faces`, and the edges and points of `shape` (its mesh's, in the world). A face
 * faces the camera with its plane; an edge where a face it bounds does; a point where an edge it ends does. A part
 * whose corner `toOwn` cannot place (the element is not drawn) is left out.
 */
export const offeredParts = ({
  shape,
  faces,
  toScreen,
  toOwn,
}: {
  shape: MeshParts;
  faces: readonly OfferedFace[];
  toScreen: ToScreen;
  toOwn: (point: Scene.Vec3) => Scene.Vec3 | undefined;
}): OfferedPart[] => {
  const front = new Set(shape.faces.flatMap(({ ring, plane }) => (facesCamera(ring, toScreen) ? [plane] : [])));
  const edgeFront = shape.edges.map(({ planes }) => planes.some((plane) => front.has(plane)));
  return [
    ...faces.flatMap(({ normal, ring, plain, plane }): OfferedPart[] => {
      const region = ring.flatMap((point) => toOwn(point) ?? []);
      return region.length === ring.length
        ? [{ part: { part: 'face', normal, ...(plain ? {} : { region }) }, corners: ring, front: front.has(plane) }]
        : [];
    }),
    ...shape.edges.flatMap(({ ends }, index): OfferedPart[] => {
      const [from, to] = [toOwn(ends[0]), toOwn(ends[1])];
      return from && to ? [{ part: { part: 'edge', ends: [from, to] }, corners: ends, front: edgeFront[index] }] : [];
    }),
    ...shape.points.flatMap(({ at, edges }): OfferedPart[] => {
      const own = toOwn(at);
      return own
        ? [{ part: { part: 'point', at: own }, corners: [at], front: edges.some((edge) => edgeFront[edge]) }]
        : [];
    }),
  ];
};

/**
 * The parts under a marquee: those that face the camera and lie wholly inside the box swept on screen, so a point is
 * inside it, an edge has both ends inside it and a face every corner. A body is picked by a box that touches it; a
 * part is not, or a box round one corner would take the three edges and three faces that meet there with it.
 */
export const sweptParts = (offered: readonly OfferedPart[], marquee: Bounds, toScreen: ToScreen): Part[] =>
  offered.flatMap(({ part, corners, front }) => {
    const inside =
      front &&
      corners.length > 0 &&
      corners.every((corner) => {
        const at = toScreen(corner);
        return (
          at !== undefined &&
          at.x >= marquee.x &&
          at.x <= marquee.x + marquee.width &&
          at.y >= marquee.y &&
          at.y <= marquee.y + marquee.height
        );
      });
    return inside ? [part] : [];
  });

/** How far a pixel is from the segment between two others. */
const toSegment = (pixel: Point, from: Point, to: Point): number => {
  const [across, down] = [to.x - from.x, to.y - from.y];
  const span = across * across + down * down;
  const share =
    span === 0 ? 0 : Math.min(1, Math.max(0, ((pixel.x - from.x) * across + (pixel.y - from.y) * down) / span));
  return Math.hypot(pixel.x - from.x - across * share, pixel.y - from.y - down * share);
};

/**
 * The point or edge a click at `pointer` picks, of those that face the camera: the nearest point within `reach.point`
 * pixels, else the nearest edge within `reach.edge`; undefined where it is near neither, which leaves the face under it.
 */
export const partAt = (
  offered: readonly OfferedPart[],
  pointer: Point,
  toScreen: ToScreen,
  reach: { point: number; edge: number } = { point: 8, edge: 6 },
): Part | undefined => {
  const nearest = (kind: Part['part'], within: number): Part | undefined => {
    let best: { part: Part; distance: number } | undefined;
    for (const { part, corners, front } of offered) {
      const flat = corners.flatMap((corner) => toScreen(corner) ?? []);
      if (part.part !== kind || !front || flat.length !== corners.length || flat.length === 0) {
        continue;
      }
      const distance =
        flat.length === 1
          ? Math.hypot(pointer.x - flat[0].x, pointer.y - flat[0].y)
          : toSegment(pointer, flat[0], flat[1]);
      if (distance <= within && (!best || distance < best.distance)) {
        best = { part, distance };
      }
    }
    return best?.part;
  };
  return nearest('point', reach.point) ?? nearest('edge', reach.edge);
};
