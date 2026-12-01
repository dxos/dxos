//
// Copyright 2026 DXOS.org
//

import { type RenderItem } from '@dxos/react-ui-canvas/3d';
import { type Resolved3D, type Scene } from '@dxos/scene';

/** How a layout's local coordinates map to the world: a uniform scale, then an offset (frames carry no rotation). */
export type FrameTransform = { offset: Scene.Vec3; scale: number };

const ORIGIN: Scene.Vec3 = { x: 0, y: 0, z: 0 };

export const IDENTITY: FrameTransform = { offset: ORIGIN, scale: 1 };

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;

/**
 * The transform read back from the first drawn element that can show it: one with a place and a usable scale. An edge
 * or a solid with no centre is drawn at the layout's origin, so it shows the frame too; a face, drawn at its edges'
 * middle, does not.
 */
export const frameTransform = (drawn: Iterable<readonly [RenderItem, Resolved3D]>): FrameTransform => {
  for (const [item, element] of drawn) {
    const ratio = item.scale.x / (element.scale?.x ?? 1);
    const center = element.center ?? (element.kind === 'edge' || element.kind === 'solid' ? ORIGIN : undefined);
    if (!center || !Number.isFinite(ratio) || ratio <= 0) {
      continue;
    }
    return {
      scale: ratio,
      offset: {
        x: item.center.x - center.x * ratio,
        y: item.center.y - center.y * ratio,
        z: item.center.z - center.z * ratio,
      },
    };
  }
  return IDENTITY;
};

/** A world point in the layout's coordinates. */
export const toLocal = ({ offset, scale }: FrameTransform, point: Scene.Vec3): Scene.Vec3 => ({
  x: round((point.x - offset.x) / scale),
  y: round((point.y - offset.y) / scale),
  z: round((point.z - offset.z) / scale),
});

/**
 * A world point in the layout's coordinates, unrounded: a corner a solid's move names is found by where the solid has
 * it, which a point rounded to the layout's thousandths may no longer be.
 */
export const toLayout = ({ offset, scale }: FrameTransform, point: Scene.Vec3): Scene.Vec3 => ({
  x: (point.x - offset.x) / scale,
  y: (point.y - offset.y) / scale,
  z: (point.z - offset.z) / scale,
});

/** A point in the layout's coordinates in the world: the frame's scale, then its offset. */
export const toWorld = ({ offset, scale }: FrameTransform, point: Scene.Vec3): Scene.Vec3 => ({
  x: offset.x + point.x * scale,
  y: offset.y + point.y * scale,
  z: offset.z + point.z * scale,
});

/** A world scale in the layout's coordinates. */
export const scaleToLocal = ({ scale }: FrameTransform, value: Scene.Vec3): Scene.Vec3 => ({
  x: round(value.x / scale),
  y: round(value.y / scale),
  z: round(value.z / scale),
});
