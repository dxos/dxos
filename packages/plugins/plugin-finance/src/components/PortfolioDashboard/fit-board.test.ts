//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { BOARD_BOUNDS, CELL_GAP, CELL_SIZE, MIN_CELL_WIDTH, fitBoard } from './fit-board.ts';

const ORDER = ['kpis', 'chart', 'composition', 'returns'];

const LAYOUT = {
  items: {
    returns: { x: 6, y: 7, w: 3, h: 4 },
    kpis: { x: 0, y: 0, w: 12, h: 2 },
    chart: { x: 0, y: 2, w: 12, h: 5 },
    composition: { x: 0, y: 7, w: 6, h: 4 },
  },
};

/** The board's rendered width (rem) for a cell width, as Board lays it out: one gap before each column and after the last. */
const boardWidth = (cellWidth: number, columns: number) => columns * (cellWidth + CELL_GAP) + CELL_GAP;

describe('fitBoard', () => {
  test('keeps the full cell size and the saved layout before the container is measured', ({ expect }) => {
    const fit = fitBoard(LAYOUT, undefined, ORDER);
    expect(fit).toEqual({ stacked: false, layout: LAYOUT, bounds: BOARD_BOUNDS, cellSize: CELL_SIZE });
  });

  test('a container wider than the full board keeps the full cell size', ({ expect }) => {
    const fit = fitBoard(LAYOUT, 200, ORDER);
    expect(fit.stacked).toBe(false);
    expect(fit.cellSize).toEqual(CELL_SIZE);
  });

  test('a narrower container shrinks the columns so the board fits inside it', ({ expect }) => {
    const width = 60;
    const fit = fitBoard(LAYOUT, width, ORDER);
    expect(fit.stacked).toBe(false);
    expect(fit.layout).toBe(LAYOUT);
    expect(fit.cellSize.width).toBeLessThan(CELL_SIZE.width);
    expect(fit.cellSize.width).toBeGreaterThanOrEqual(MIN_CELL_WIDTH);
    expect(boardWidth(fit.cellSize.width, BOARD_BOUNDS.columns)).toBeLessThanOrEqual(width);
  });

  test('below the narrowest readable column, tiles stack full width in reading order', ({ expect }) => {
    const width = 24;
    const fit = fitBoard(LAYOUT, width, ORDER);
    expect(fit.stacked).toBe(true);
    expect(fit.bounds).toEqual({ columns: 1, rows: 15 });
    expect(fit.layout.items).toEqual({
      kpis: { x: 0, y: 0, w: 1, h: 2 },
      chart: { x: 0, y: 2, w: 1, h: 5 },
      composition: { x: 0, y: 7, w: 1, h: 4 },
      returns: { x: 0, y: 11, w: 1, h: 4 },
    });
    expect(boardWidth(fit.cellSize.width, 1)).toBeLessThanOrEqual(width);
  });

  test('a tile missing from the layout is left out of the stack', ({ expect }) => {
    const fit = fitBoard({ items: { chart: { x: 0, y: 0, w: 12, h: 5 } } }, 20, ORDER);
    expect(Object.keys(fit.layout.items)).toEqual(['chart']);
    expect(fit.bounds.rows).toBe(5);
  });
});
