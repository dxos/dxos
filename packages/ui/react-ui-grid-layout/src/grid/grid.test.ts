//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type GridTrack,
  type SizedGrid,
  fillGridTrack,
  formatGridTracks,
  gridMainRun,
  moveGridTrack,
  setGridMainCount,
} from './grid.ts';

const share: GridTrack = { unit: 'fr', value: 1 };
const gutter = (value: number): GridTrack => ({ unit: 'rem', value, role: 'gutter' });

const cols = (grid: SizedGrid) => formatGridTracks(grid.cols);
const placed = (grid: SizedGrid) => grid.cells.map(({ id, col, colSpan }) => [id, col, colSpan]);

/** A page of two columns with a gap between them and a margin each side, under a title across both. */
const twoColumns = (): SizedGrid => ({
  width: 1600,
  height: 900,
  cols: [gutter(4), share, gutter(2), share, gutter(4)],
  rows: [share, share],
  cells: [
    { id: 'title', col: 1, row: 0, colSpan: 3, rowSpan: 1 },
    { id: 'left', col: 1, row: 1, colSpan: 1, rowSpan: 1 },
    { id: 'right', col: 3, row: 1, colSpan: 1, rowSpan: 1 },
  ],
});

/** The same page with a third column, and a cell in the margin after the columns. */
const threeColumns = (): SizedGrid => ({
  ...twoColumns(),
  cols: [gutter(4), share, gutter(2), share, gutter(2), share, gutter(4)],
  cells: [
    { id: 'title', col: 1, row: 0, colSpan: 5, rowSpan: 1 },
    { id: 'left', col: 1, row: 1, colSpan: 1, rowSpan: 1 },
    { id: 'middle', col: 3, row: 1, colSpan: 1, rowSpan: 1 },
    { id: 'right', col: 5, row: 1, colSpan: 1, rowSpan: 1 },
    { id: 'margin', col: 6, row: 1, colSpan: 1, rowSpan: 1 },
  ],
});

describe('main grid count', () => {
  test('a gutter between two columns is not counted as a column', ({ expect }) => {
    const page = twoColumns();
    // The run reaches from the first column to the last, the gap between them included.
    expect(gridMainRun(page, 'cols')).toEqual({ from: 1, count: 3 });
    // The page has two columns, so asking for two changes nothing: both column cells are where they were.
    expect(setGridMainCount(page, 'cols', 2)).toBe(page);
    expect(setGridMainCount(threeColumns(), 'cols', 3).cells).toEqual(threeColumns().cells);
  });

  test('a column is added after the last with a gutter like the last before it', ({ expect }) => {
    const wider = setGridMainCount(twoColumns(), 'cols', 4);
    expect(cols(wider)).toBe('4rem 1fr 2rem 1fr 2rem 1fr 2rem 1fr 4rem');
    expect(wider.cols[4]).toEqual(gutter(2));
    // The title is still across every column, and the cells of the columns there were have not moved.
    expect(placed(wider)).toEqual([
      ['title', 1, 7],
      ['left', 1, 1],
      ['right', 3, 1],
    ]);
    // With no gutter between its columns the main grid is given none.
    const plain: SizedGrid = { ...twoColumns(), cols: [gutter(4), share, share, gutter(4)], cells: [] };
    expect(cols(setGridMainCount(plain, 'cols', 3))).toBe('4rem 1fr 1fr 1fr 4rem');
  });

  test('a column is taken from the end with the gutter before it', ({ expect }) => {
    const page = threeColumns();
    const narrower = setGridMainCount(page, 'cols', 2);
    expect(cols(narrower)).toBe('4rem 1fr 2rem 1fr 4rem');
    // The cells of the two columns that stay are kept as they were; the third column's goes with it.
    expect(narrower.cells.slice(1, 3)).toEqual(page.cells.slice(1, 3));
    expect(placed(narrower)).toEqual([
      ['title', 1, 3],
      ['left', 1, 1],
      ['middle', 3, 1],
      ['margin', 4, 1],
    ]);
    // Put back, the third column is there again behind its gutter, and the cells that stayed have not moved.
    const restored = setGridMainCount(narrower, 'cols', 3);
    expect(cols(restored)).toBe(cols(page));
    expect(placed(restored)).toEqual([
      ['title', 1, 5],
      ['left', 1, 1],
      ['middle', 3, 1],
      ['margin', 6, 1],
    ]);
  });

  test('a cell that starts in a column that goes keeps the margin it reaches into', ({ expect }) => {
    const page = threeColumns();
    const reaching: SizedGrid = {
      ...page,
      cells: page.cells.map((cell) => (cell.id === 'right' ? { ...cell, colSpan: 2 } : cell)).slice(0, 4),
    };
    expect(placed(reaching).at(-1)).toEqual(['right', 5, 2]);
    // The third column goes, and the cell is left with the margin after the columns.
    expect(placed(setGridMainCount(reaching, 'cols', 2))).toEqual([
      ['title', 1, 3],
      ['left', 1, 1],
      ['middle', 3, 1],
      ['right', 4, 1],
    ]);
  });

  test('down to one column no gutter is left, so none is put back', ({ expect }) => {
    const one = setGridMainCount(twoColumns(), 'cols', 1);
    expect(cols(one)).toBe('4rem 1fr 4rem');
    expect(placed(one)).toEqual([
      ['title', 1, 1],
      ['left', 1, 1],
    ]);
    const two = setGridMainCount(one, 'cols', 2);
    expect(cols(two)).toBe('4rem 1fr 1fr 4rem');
    // A cell in the only column is across the whole main grid, and stays across it.
    expect(placed(two)).toEqual([
      ['title', 1, 2],
      ['left', 1, 2],
    ]);
  });

  test('the columns that stay are made even, and a gutter keeps its size', ({ expect }) => {
    const uneven: SizedGrid = {
      ...twoColumns(),
      cols: [gutter(4), { unit: 'fr', value: 2 }, gutter(3), { unit: 'rem', value: 20 }, gutter(4)],
      cells: [],
    };
    expect(cols(setGridMainCount(uneven, 'cols', 3))).toBe('4rem 1fr 3rem 1fr 3rem 1fr 4rem');
    expect(setGridMainCount(uneven, 'cols', 2)).toBe(uneven);
  });
});

describe('fill track', () => {
  test('a column added to the page gets a cell where the title does not reach', ({ expect }) => {
    const wider = setGridMainCount(twoColumns(), 'cols', 3);
    const filled = fillGridTrack(wider, 'cols', 5);
    // The title already spans the new column, so only the row below it is filled.
    expect(filled.cells.slice(3)).toEqual([{ id: 'cell-1', col: 5, row: 1, colSpan: 1, rowSpan: 1 }]);
    // A column every row of which is covered gains nothing.
    expect(fillGridTrack(filled, 'cols', 5)).toBe(filled);
  });

  test('a row added to the page gets one cell across the columns, not the margins', ({ expect }) => {
    const taller = setGridMainCount(twoColumns(), 'rows', 3);
    const filled = fillGridTrack(taller, 'rows', 2);
    expect(filled.cells.slice(3)).toEqual([{ id: 'cell-1', col: 1, row: 2, colSpan: 3, rowSpan: 1 }]);
  });

  test('a new cell takes no id another cell goes by as its name', ({ expect }) => {
    const page = { ...twoColumns(), rows: [share, share, share] };
    const named = {
      ...page,
      cells: [...page.cells, { id: 'other', name: 'cell-1', col: 1, row: 2, colSpan: 1, rowSpan: 1 }],
    };
    expect(fillGridTrack(named, 'rows', 2).cells.at(-1)?.id).toBe('cell-2');
  });

  test('a gutter is not filled', ({ expect }) => {
    const page = twoColumns();
    expect(fillGridTrack(page, 'cols', 2)).toBe(page);
    expect(fillGridTrack(page, 'cols', 0)).toBe(page);
  });
});

describe('move track', () => {
  test('a column moves with the cell in it, and a cell across both tracks stays', ({ expect }) => {
    const page = twoColumns();
    // The second column moves before the gap: the gap is now after both columns.
    const moved = moveGridTrack(page, 'cols', 3, 2);
    expect(cols(moved)).toBe('4rem 1fr 1fr 2rem 4rem');
    expect(placed(moved)).toEqual([
      ['title', 1, 3],
      ['left', 1, 1],
      ['right', 2, 1],
    ]);
    // Moved back, the page is as it was.
    expect(moveGridTrack(moved, 'cols', 2, 3)).toEqual(page);
  });

  test('a cell at the edge of the track that moves covers what then lies between its tracks', ({ expect }) => {
    const page = twoColumns();
    // The first column moves before the margin: the title still reaches from it to the second column.
    const moved = moveGridTrack(page, 'cols', 1, 0);
    expect(cols(moved)).toBe('1fr 4rem 2rem 1fr 4rem');
    expect(placed(moved)).toEqual([
      ['title', 0, 4],
      ['left', 0, 1],
      ['right', 3, 1],
    ]);
  });

  test('a track moves more than one place, and rows move as columns do', ({ expect }) => {
    const page: SizedGrid = {
      ...twoColumns(),
      rows: [share, gutter(1), share],
      cells: [{ id: 'top', col: 0, row: 0, colSpan: 1, rowSpan: 1 }],
    };
    const moved = moveGridTrack(page, 'rows', 0, 2);
    expect(formatGridTracks(moved.rows)).toBe('1rem 1fr 1fr');
    expect(moved.cells).toEqual([{ id: 'top', col: 0, row: 2, colSpan: 1, rowSpan: 1 }]);
  });

  test('nothing moves where a cell would lie over another, or past either end', ({ expect }) => {
    const page: SizedGrid = {
      ...twoColumns(),
      cells: [
        { id: 'wide', col: 0, row: 0, colSpan: 2, rowSpan: 1 },
        { id: 'next', col: 2, row: 0, colSpan: 1, rowSpan: 1 },
      ],
    };
    // Moved past the gap, the wide cell would reach over the cell in it.
    expect(moveGridTrack(page, 'cols', 1, 2)).toBe(page);
    expect(moveGridTrack(page, 'cols', 0, -1)).toBe(page);
    expect(moveGridTrack(page, 'cols', 4, 5)).toBe(page);
    expect(moveGridTrack(page, 'cols', 2, 2)).toBe(page);
  });
});
