//
// Copyright 2026 DXOS.org
//

import { type Scene } from '@dxos/scene';

import { sameRing } from '../regions.ts';
import { type GizmoMode } from '../renderer.ts';
import { faceNormal } from './face.ts';
import { axisOf } from './gizmo.ts';
import { type ElementFace } from './parts.ts';

/** What a left-button press does in the editor. */
export type Tool3D =
  | 'select'
  | 'orbit'
  | GizmoMode
  | 'link'
  | 'line'
  | 'extrude'
  | { create: string }
  | { place: string };

/** The orbit tool takes the left button, so a trackpad can orbit; other tools leave it to themselves. */
export const orbitButtons = (tool: Tool3D): 'all' | 'secondary' => (tool === 'orbit' ? 'all' : 'secondary');

/** A click picks with every tool but orbit, whose drags only move the camera. */
export const clickSelects = (tool: Tool3D): boolean => tool !== 'orbit';

/** A drag over empty space sweeps a marquee with Select alone; every other tool's drag there is its own or nothing. */
export const dragSelects = (tool: Tool3D): boolean => tool === 'select';

/** Whether a click makes an element: a create or place tool on empty space; on an element it selects, as Select does. */
export const clickCreates = (tool: Tool3D, element: string | undefined): boolean =>
  typeof tool === 'object' && element === undefined;

/** Half a new shape's unit height: a created shape stands on the point clicked rather than sinking through the ground. */
const HALF_UNIT = 0.5;

/** Where a created shape's centre goes for a point on the ground, so its unit body rests on it. */
export const restingCenter = (point: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({
  ...point,
  y: point.y + HALF_UNIT,
});

/** The tool in use: a locked (read-only) scene keeps only select and orbit, which look without changing anything. */
export const editableTool = (tool: Tool3D, readonly: boolean): Tool3D =>
  readonly && tool !== 'select' && tool !== 'orbit' ? 'select' : tool;

/** A point on the ground moved to the nearest grid point `unit` apart (x and z); a zero unit leaves it where it is. */
export const groundSnap = (
  point: { x: number; y: number; z: number },
  unit: number,
): { x: number; y: number; z: number } =>
  unit > 0 ? { x: Math.round(point.x / unit) * unit, y: point.y, z: Math.round(point.z / unit) * unit } : point;

/** The selection a right-click acts on: an unselected element becomes the selection; otherwise it stays as it is. */
export const menuSelection = (selection: readonly string[], element: string | undefined): string[] =>
  element === undefined || selection.includes(element) ? [...selection] : [element];

/**
 * What a double-click does: on a composite (`parts`), drill into its parts; on a plain element, open it with the face
 * its picked normal points out of selected; elsewhere, nothing, unless a composite's parts are being edited (`drilled`), which a
 * double-click off them leaves, as one on the composite entered them.
 */
export const doubleClickTarget = (
  element: string | undefined,
  parts: string | undefined,
  normal: Scene.Vec3 | undefined,
  drilled = false,
): { drill: string } | { face: ElementFace } | { leave: true } | undefined =>
  element === undefined
    ? drilled
      ? { leave: true }
      : undefined
    : parts !== undefined
      ? { drill: parts }
      : normal
        ? { face: { element, normal: axisOf(normal) } }
        : undefined;

/**
 * Whether `over`, the face under the pointer, is one the extrude tool would drag: the selected face once one is
 * selected (a double-click picks it), else any face of an element.
 */
export const extrudesFace = (
  tool: Tool3D,
  over: ElementFace | undefined,
  face: ElementFace | undefined,
): over is ElementFace => tool === 'extrude' && over !== undefined && (!face || sameFace(over, face));

/** Whether two faces (or none) are the same: one element's face along one direction, and the same region of it. */
export const sameFace = (first: ElementFace | undefined, second: ElementFace | undefined): boolean =>
  first?.element === second?.element &&
  first?.normal.x === second?.normal.x &&
  first?.normal.y === second?.normal.y &&
  first?.normal.z === second?.normal.z &&
  sameRing(first?.region, second?.region);

/**
 * A face's name: the sign and axis its normal points along, e.g. `+Y` for the top; a face no axis is normal to is named
 * by every axis it leans along, e.g. `+X+Z` for a chamfer between those two sides.
 */
export const faceName = (normal: Scene.Vec3): string => {
  const unit = faceNormal(normal);
  return (['x', 'y', 'z'] as const)
    .flatMap((axis) => (Math.abs(unit[axis]) < 0.05 ? [] : [`${unit[axis] > 0 ? '+' : '−'}${axis.toUpperCase()}`]))
    .join('');
};
