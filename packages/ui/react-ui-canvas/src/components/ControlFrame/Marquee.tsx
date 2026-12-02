//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Bounds } from '@dxos/scene';

export type MarqueeProps = {
  /** The box swept so far, in the coordinates of the `<svg>` it is drawn in. */
  bounds: Bounds;
  /** The outline's width in those coordinates: one screen pixel, whatever the zoom. */
  strokeWidth?: number;
};

/** The box a Select drag sweeps over empty space, drawn the same in 2D and 3D. */
export const Marquee = ({ bounds, strokeWidth = 1 }: MarqueeProps) => (
  <rect
    data-testid='scene.marquee'
    x={bounds.x}
    y={bounds.y}
    width={bounds.width}
    height={bounds.height}
    className='fill-focus/10 stroke-focus'
    strokeWidth={strokeWidth}
  />
);
