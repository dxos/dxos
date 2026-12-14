//
// Copyright 2026 DXOS.org
//

import { GRID_MINOR } from './grid.ts';

/** What the gizmos snap to with snapping on: the ground grid's minor spacing, 15 degrees and a tenth of the size. */
export const SNAP = { move: GRID_MINOR, rotate: 15, scale: 0.1 } as const;
