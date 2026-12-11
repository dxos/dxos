//
// Copyright 2026 DXOS.org
//

import { type GridPosition, type Layout } from '@dxos/react-ui-board';

const floorSixteenth = (value: number) => Math.floor(value * 16) / 16;

export const BOARD_BOUNDS = { columns: 12, rows: 32 };

/** Cell height, and the widest a cell grows to; tiles size in steps a quarter of a card wide. */
export const CELL_SIZE = { width: 6, height: 4 };

/** The board's gap between cells, in rem (Board's default). */
export const CELL_GAP = 1;

/** Below this cell width (rem) the 12-column board is too cramped to read, so tiles stack in one column. */
export const MIN_CELL_WIDTH = 3;

/**
 * The board's cell size and layout for a container `width` (rem): the 12 columns shrink to fit it, and once a
 * column would be narrower than {@link MIN_CELL_WIDTH} every tile stacks full width, in `order`.
 */
export const fitBoard = (
  layout: Layout,
  width: number | undefined,
  order: readonly string[],
): { stacked: boolean; layout: Layout; bounds: typeof BOARD_BOUNDS; cellSize: typeof CELL_SIZE } => {
  if (width === undefined) {
    return { stacked: false, layout, bounds: BOARD_BOUNDS, cellSize: CELL_SIZE };
  }
  // Rounded down to a sixteenth of a rem, so rem-to-px rounding cannot push the board a pixel past the container.
  const fitted = floorSixteenth((width - CELL_GAP * (BOARD_BOUNDS.columns + 1)) / BOARD_BOUNDS.columns);
  if (fitted >= MIN_CELL_WIDTH) {
    return {
      stacked: false,
      layout,
      bounds: BOARD_BOUNDS,
      cellSize: { width: Math.min(CELL_SIZE.width, fitted), height: CELL_SIZE.height },
    };
  }
  let y = 0;
  const items: Record<string, GridPosition> = {};
  for (const id of order) {
    const position = layout.items[id];
    if (position) {
      const h = position.h ?? 1;
      items[id] = { x: 0, y, w: 1, h };
      y += h;
    }
  }
  return {
    stacked: true,
    layout: { items },
    bounds: { columns: 1, rows: y },
    cellSize: { width: Math.max(0, floorSixteenth(width - 2 * CELL_GAP)), height: CELL_SIZE.height },
  };
};
