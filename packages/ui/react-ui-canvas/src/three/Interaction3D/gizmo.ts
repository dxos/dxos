//
// Copyright 2026 DXOS.org
//

import { type LayoutIntent, type Resolved3D, type Scene } from '@dxos/scene';

import { DETENT_PX, magnetTo, nearestStop, snapTo } from '../../utils/index.ts';
import { type Viewport, axisPoint, project } from '../camera.ts';
import { type Box, faceStops } from '../faces.ts';
import { type GizmoMode } from '../renderer.ts';
import { SNAP } from '../snap.ts';
import { faceAxis, faceNormal } from './face.ts';

/** An element's transform in its layout's coordinates, as a gizmo leaves it. */
export type Transform3D = { center: Scene.Vec3; rotation: Scene.Vec3; scale: Scene.Vec3 };

const ZERO: Scene.Vec3 = { x: 0, y: 0, z: 0 };
const UNIT: Scene.Vec3 = { x: 1, y: 1, z: 1 };

const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;

const changed = ({ x, y, z }: Scene.Vec3, unchanged: number) =>
  [x, y, z].some((value) => Math.abs(value - unchanged) > 1e-6);

/** The intent a finished gizmo drag makes of an element; undefined when the drag left it where it was. */
export const gizmoIntent = (
  mode: GizmoMode,
  id: string,
  before: Resolved3D,
  after: Transform3D,
): LayoutIntent | undefined => {
  switch (mode) {
    case 'move': {
      const from = before.center ?? ZERO;
      const delta = {
        x: round(after.center.x - from.x),
        y: round(after.center.y - from.y),
        z: round(after.center.z - from.z),
      };
      return changed(delta, 0) ? { kind: 'move', ids: [id], delta } : undefined;
    }
    case 'rotate': {
      const from = before.rotation ?? ZERO;
      const delta = {
        x: round(after.rotation.x - from.x),
        y: round(after.rotation.y - from.y),
        z: round(after.rotation.z - from.z),
      };
      return changed(delta, 0) ? { kind: 'rotate', ids: [id], delta } : undefined;
    }
    case 'scale': {
      // The scale it ends at, not a factor: the reducer sees only the stored element, whose scale may be its object's.
      const from = before.scale ?? UNIT;
      const value = { x: round(after.scale.x), y: round(after.scale.y), z: round(after.scale.z) };
      const moved = { x: value.x - from.x, y: value.y - from.y, z: value.z - from.z };
      return changed(moved, 0) ? { kind: 'update', id, path: ['scale'], value } : undefined;
    }
  }
};

/** How far a face drag must travel, in pixels, to extrude. */
const EXTRUDE_SLOP = 4;

/** How far, in camera distances, a face goes once the pointer is past the point its axis vanishes at. */
const EXTRUDE_REACH = 10;

/** The axis a face normal points along, with its sign: a box's faces, which extrusion moves, are axis-aligned. */
export const axisOf = ({ x, y, z }: Scene.Vec3): Scene.Vec3 => {
  const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  if (ax >= ay && ax >= az) {
    return { x: Math.sign(x) || 1, y: 0, z: 0 };
  }
  return ay >= az ? { x: 0, y: Math.sign(y) || 1, z: 0 } : { x: 0, y: 0, z: Math.sign(z) || 1 };
};

/** The pixels one world unit along `direction` spans on screen at `point`; undefined behind the camera. */
export const screenLength = (
  camera: Scene.Camera3D,
  viewport: Viewport,
  point: Scene.Vec3,
  direction: Scene.Vec3,
): number | undefined => {
  const from = project(camera, viewport, point);
  const to = project(camera, viewport, {
    x: point.x + direction.x,
    y: point.y + direction.y,
    z: point.z + direction.z,
  });
  return from && to ? Math.hypot(to.x - from.x, to.y - from.y) : undefined;
};

export type ExtrudeDrag = {
  /** The new solid's id. */
  id: string;
  /** The element whose face was dragged. */
  target: string;
  /** The picked face's world normal: the axis it is all but along, else its own, as a face a cut left has. */
  normal: Scene.Vec3;
  /** The drag's length along the normal as the screen shows it, positive outwards. */
  dragPixels: number;
  camera: Scene.Camera3D;
  viewport: Viewport;
  /** Where the face was picked, in world coordinates. */
  point: Scene.Vec3;
  /** The world length the distance snaps to whole multiples of; zero or none leaves it free. */
  step?: number;
  /** The drag is ending: the distance lands on a whole step rather than following the pointer to one. */
  landing?: boolean;
  /** The solid's world extent along the normal, of which a push into it leaves a minor grid unit; none leaves it free. */
  thickness?: number;
  /** The face is a region of its side, so a push may go the whole thickness: the rest of the solid is left. */
  through?: boolean;
  /** Other bodies, whose sides the pulled face is held flush against; with `side`, where the face is along its axis. */
  boxes?: Readonly<Record<string, Box>>;
  side?: number;
  /** How far along the normal a point the pointer is near puts the picked point, ahead of the sides and the grid. */
  inferred?: number;
};

/**
 * The `extrude` a face drag makes: its distance puts the picked point under the pointer, as far along the face's
 * normal on screen as the drag is long, so the face keeps to the pointer at any depth a perspective view shows it at.
 * With a `step` it is held flush on a side of another of `boxes` it passes within the detent, else on a
 * step, as a 2D move is, and lands so; a push into the solid stops a minor grid unit short of its far side, snapping or
 * not, so it never thins away, unless the face is a region of its side (`through`), which may be pushed right through;
 * a landing short of half a step, a drag shorter than a click's slop, or a normal seen end-on makes none. A distance
 * `inferred` from a point the pointer is near is taken as it is, ahead of the sides and the grid.
 */
export const extrudeIntent = ({
  id,
  target,
  normal,
  dragPixels,
  camera,
  viewport,
  point,
  step = 0,
  landing = false,
  thickness,
  through = false,
  boxes,
  side,
  inferred,
}: ExtrudeDrag): LayoutIntent | undefined => {
  if (Math.abs(dragPixels) < EXTRUDE_SLOP) {
    return undefined;
  }
  const face = faceNormal(normal);
  const from = project(camera, viewport, point);
  const to = project(camera, viewport, { x: point.x + face.x, y: point.y + face.y, z: point.z + face.z });
  const pixels = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
  if (!from || !to || pixels < 1e-3) {
    return undefined;
  }
  const under = axisPoint(
    camera,
    viewport,
    { x: from.x + ((to.x - from.x) / pixels) * dragPixels, y: from.y + ((to.y - from.y) / pixels) * dragPixels },
    point,
    face,
  );
  const along = under
    ? (under.x - point.x) * face.x + (under.y - point.y) * face.y + (under.z - point.z) * face.z
    : undefined;
  // Only a perspective view has a vanishing point; an orthographic one shows every place on the axis, however far.
  const furthest = camera.projection === 'orthographic' ? Infinity : EXTRUDE_REACH * camera.distance;
  // On a whole step, so a distance that snaps never lands past it.
  const reach = step > 0 ? Math.floor(furthest / step) * step : furthest;
  const ahead = along !== undefined && Math.sign(along) === Math.sign(dragPixels);
  if (!ahead && !Number.isFinite(reach)) {
    return undefined;
  }
  // Past its axis's vanishing point no place on the axis is under the pointer, and the nearest is behind the camera.
  const free = ahead ? Math.sign(along) * Math.min(Math.abs(along), reach) : Math.sign(dragPixels) * reach;
  // A face lined up with another body's side is what a person pulling it wants most, so that holds ahead of the grid.
  // Only a face along a world axis has sides of other bodies' bounds to lie on.
  const axis = faceAxis(face);
  const sign = axis ? face[axis] : 1;
  const stop =
    step > 0 && boxes && side !== undefined && axis
      ? nearestStop(0, faceStops([side + free * sign], boxes, axis), DETENT_PX / pixels)
      : undefined;
  // A side past the reach is not one the face goes to.
  const flush = stop && Math.abs(free + stop.delta * sign) <= reach ? stop : undefined;
  const held =
    inferred !== undefined
      ? inferred
      : flush
        ? free + flush.delta * sign
        : landing
          ? snapTo(free, step)
          : magnetTo(free, step, DETENT_PX / pixels);
  const deepest = thickness === undefined ? -Infinity : through ? -thickness : Math.min(0, SNAP.move - thickness);
  const distance = round(Math.max(deepest, held));
  return distance === 0 ? undefined : { kind: 'extrude', id, target, face, distance };
};
