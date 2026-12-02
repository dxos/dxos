//
// Copyright 2026 DXOS.org
//

//
// A move of an opened element's selected parts: the `reshape` intent a drag of their handle makes, whether the solid it
// writes can be built, and where the parts are once that solid is drawn.
//

import { type Part } from '@dxos/react-ui-canvas';
import { type GeometrySource } from '@dxos/react-ui-canvas/3d';
import { type LayoutIntent, type Scene, applyIntent, reshapedId, resolveLayout3D } from '@dxos/scene';

import { type FrameTransform, toLayout } from './frame.ts';
import { placedParts } from './parts.ts';

/** A move finer than this, in the layout's units, moves nothing: the solid it would write is its target again. */
const STILL = 1e-6;

type ReshapeIntent = Extract<LayoutIntent, { kind: 'reshape' }>;

/**
 * The intent that moves `corners` (in the world) of `target` by `delta` (in the world) as a new solid `id`, in the
 * layout the frame `transform` draws; undefined for a move that goes nowhere or names no corner.
 */
export const reshapeIntent = ({
  id,
  target,
  corners,
  delta,
  transform,
}: {
  id: string;
  target: string;
  corners: readonly Scene.Vec3[];
  delta: Scene.Vec3;
  transform: FrameTransform;
}): ReshapeIntent | undefined => {
  // A frame scales and offsets, so a move is the same wherever it starts: only the scale reaches it.
  const by = { x: delta.x / transform.scale, y: delta.y / transform.scale, z: delta.z / transform.scale };
  if (corners.length === 0 || Math.hypot(by.x, by.y, by.z) <= STILL) {
    return undefined;
  }
  return { kind: 'reshape', id, target, vertices: corners.map((corner) => toLayout(transform, corner)), by };
};

/**
 * Why the solid that `intent` writes into `layout` cannot be built, as `problem` builds it: its corners pushed through
 * the solid, say. Undefined when it can be built, or when nothing here builds solids to ask.
 */
export const reshapeProblem = (
  doc: Scene.SceneDocument,
  layout: Scene.LayoutRecord,
  intent: ReshapeIntent,
  problem: GeometrySource['problem'],
): string | undefined => {
  const written = applyIntent(layout, intent);
  if (!problem || written.dim !== '3d') {
    return undefined;
  }
  const drawn = { ...doc, layouts: doc.layouts.map((record) => (record.id === layout.id ? written : record)) };
  return problem(resolveLayout3D(drawn, written), reshapedId(layout, intent));
};

/**
 * The parts a move leaves selected, in the coordinates of the solid it wrote: `parts` are in the world as they stood,
 * and the solid is drawn in its layout's coordinates, since it has no place of its own.
 */
export const reshapedParts = (parts: readonly Part[], delta: Scene.Vec3, transform: FrameTransform): Part[] =>
  placedParts(parts, (point) =>
    toLayout(transform, { x: point.x + delta.x, y: point.y + delta.y, z: point.z + delta.z }),
  );
