//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Grid, type SizedGrid, addGridCell, normalizeGrid, sameGrid, setGridMainCount } from './grid.ts';
import { gridToHtml, gridToTailwind } from './tailwind.ts';
import {
  DEFAULT_NESTED_GRID,
  gridAt,
  gridIssues,
  gridKeysOutside,
  gridPlacementRect,
  gridRectAt,
  nestGridCell,
  setGridAt,
  uniqueGridKeys,
  unnestGridCell,
} from './tree.ts';

const CARDS: Grid = {
  cols: [
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 2, role: 'gutter' },
    { unit: 'fr', value: 1 },
  ],
  rows: [{ unit: 'fr', value: 1 }],
  cells: [
    { id: 'a1', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
    { id: 'b1', col: 2, row: 0, colSpan: 1, rowSpan: 1 },
  ],
};

/** A title over a cell that holds two cards: tracks `10rem 1fr 10rem` by `8rem 1fr 4rem` on a 1600 by 900 page. */
const page = (): SizedGrid => ({
  width: 1600,
  height: 900,
  cols: [
    { unit: 'rem', value: 10, role: 'gutter' },
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 10, role: 'gutter' },
  ],
  rows: [
    { unit: 'rem', value: 8, role: 'header' },
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 4, role: 'gutter' },
  ],
  cells: [
    { id: 'title', name: 'default', col: 1, row: 0, colSpan: 1, rowSpan: 1 },
    { id: 'cards', col: 1, row: 1, colSpan: 1, rowSpan: 1, grid: CARDS },
  ],
});

describe('nested grid', () => {
  test('a cell holds a grid, which decodes as a grid does', ({ expect }) => {
    expect(Schema.is(Grid)(page())).toBe(true);
    expect(Schema.is(Grid)({ ...page(), cells: [{ ...page().cells[1], grid: { cols: [] } }] })).toBe(false);
  });

  test('the grid in a cell is a page the size of the cell', ({ expect }) => {
    const inner = gridAt(page(), ['cards']);
    expect(inner).toMatchObject({ width: 1280, height: 708, cols: CARDS.cols, cells: CARDS.cells });
    expect(gridAt(page(), [])).toEqual(page());
    expect(gridAt(page(), ['title'])).toBeUndefined();
    expect(gridAt(page(), ['nowhere'])).toBeUndefined();
    expect(gridRectAt(page(), ['cards'])).toEqual({ left: 160, top: 128, width: 1280, height: 708 });
    // The second card stands after the first and the gutter, measured on the page.
    expect(gridPlacementRect(page(), ['cards'], CARDS.cells[1])).toEqual({
      left: 160 + 624 + 32,
      top: 128,
      width: 624,
      height: 708,
    });
  });

  test('an edit of the grid in a cell is written back where it was read', ({ expect }) => {
    const inner = gridAt(page(), ['cards']);
    expect(inner).toBeDefined();
    if (!inner) {
      return;
    }
    const edited = setGridAt(page(), ['cards'], setGridMainCount(inner, 'rows', 2));
    expect(gridAt(edited, ['cards'])?.rows).toHaveLength(2);
    expect(edited.cells[0]).toEqual(page().cells[0]);
    expect(edited.width).toBe(1600);
    // A path that leads to no grid changes nothing.
    const unchanged = page();
    expect(setGridAt(unchanged, ['title'], CARDS)).toBe(unchanged);
  });

  test('the cards keep their cells when the grid in the cell is given as many columns as it has', ({ expect }) => {
    const inner = gridAt(page(), ['cards']);
    expect(inner).toBeDefined();
    if (!inner) {
      return;
    }
    // Two cards either side of a gutter are two columns, so two is no change and the second card stays.
    expect(setGridMainCount(inner, 'cols', 2)).toBe(inner);
    const wider = setGridMainCount(inner, 'cols', 3);
    expect(wider.cols).toEqual([CARDS.cols[0], CARDS.cols[1], CARDS.cols[2], CARDS.cols[1], CARDS.cols[0]]);
    expect(wider.cells).toEqual(CARDS.cells);
    // A third card's column goes with the gutter before it, and the two cards are as they were.
    const back = setGridMainCount(wider, 'cols', 2);
    expect(back.cols).toEqual(CARDS.cols);
    expect(gridAt(setGridAt(page(), ['cards'], back), ['cards'])?.cells).toEqual(CARDS.cells);
    expect(setGridMainCount(inner, 'cols', 1).cells).toEqual([CARDS.cells[0]]);
  });

  test('a cell is given a grid and gives it up', ({ expect }) => {
    const nested = nestGridCell(page(), 'title');
    expect(nested.cells[0].grid).toEqual(DEFAULT_NESTED_GRID);
    const again = nestGridCell(nested, 'title');
    expect(again).toBe(nested);
    expect(unnestGridCell(nested, 'title')).toEqual(page());
    expect(unnestGridCell(page(), 'cards').cells[1]).toEqual({ id: 'cards', col: 1, row: 1, colSpan: 1, rowSpan: 1 });
  });

  test('a key two cells of the tree go by is reported, and told apart when a grid is edited', ({ expect }) => {
    expect(gridIssues(page())).toEqual([]);
    const clash: SizedGrid = {
      ...page(),
      cells: [...page().cells, { id: 'a1', name: 'default', col: 1, row: 2, colSpan: 1, rowSpan: 1 }],
    };
    // The cell added to the page takes a name the title has, and the card after it an id the added cell has.
    expect(gridIssues(clash).map(({ id, path }) => [id, path])).toEqual([
      ['a1', []],
      ['a1', ['cards']],
    ]);

    expect([...gridKeysOutside(page(), ['cards'])].toSorted()).toEqual(['cards', 'default', 'title']);
    const inner = gridAt(page(), ['cards']);
    expect(inner).toBeDefined();
    if (!inner) {
      return;
    }
    const taken = new Set(['a1', 'cell-1']);
    const { grid, renamed } = uniqueGridKeys(inner, taken);
    expect(grid.cells.map((cell) => cell.id)).toEqual(['cell-2', 'b1']);
    expect([...renamed]).toEqual([['a1', 'cell-2']]);
    expect(uniqueGridKeys(inner, new Set()).grid).toBe(inner);
    // A cell drawn in a grid is told apart from the cells of the rest of the tree.
    const drawn = addGridCell(inner, { col: 1, row: 0, colSpan: 1, rowSpan: 1 }, 'default');
    const told = uniqueGridKeys(drawn.grid, new Set(['cell-1', 'default']));
    expect(told.grid.cells[2]).toEqual({ id: 'cell-2', col: 1, row: 0, colSpan: 1, rowSpan: 1 });
  });

  test('a nested grid is read as a page is, and of two cells with one key the first keeps it', ({ expect }) => {
    expect(normalizeGrid(page())).toEqual(page());
    const broken: SizedGrid = {
      ...page(),
      cells: [
        page().cells[0],
        {
          id: 'cards',
          col: 1,
          row: 1,
          colSpan: 1,
          rowSpan: 1,
          grid: {
            ...CARDS,
            cells: [
              { id: 'title', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
              { id: 'a1', name: 'default', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
              { id: 'b1', col: 2, row: 0, colSpan: 4, rowSpan: 1 },
            ],
          },
        },
        { id: 'empty', col: 1, row: 2, colSpan: 1, rowSpan: 1, grid: { cols: [], rows: [], cells: [] } },
      ],
    };
    const read = normalizeGrid(broken);
    expect(read?.cells[1].grid?.cells).toEqual([{ id: 'a1', col: 0, row: 0, colSpan: 1, rowSpan: 1 }]);
    expect(read?.cells[2]).toEqual({ id: 'empty', col: 1, row: 2, colSpan: 1, rowSpan: 1 });
  });

  test('a nested grid is written as nested Tailwind classes', ({ expect }) => {
    const classes = gridToTailwind(page(), { aspect: page() });
    expect(classes.cells[1].grid?.container).toBe(
      'grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] grid-rows-1 size-full',
    );
    expect(gridToHtml(page(), { aspect: page(), attribute: 'data-region' }).split('\n')).toEqual([
      '<div class="grid grid-cols-[10rem_minmax(0,1fr)_10rem] grid-rows-[8rem_minmax(0,1fr)_4rem] aspect-[1600/900]">',
      '  <div data-region="default" class="col-start-2 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '  <div class="col-start-2 row-start-2 flex flex-col min-w-0 min-h-0">',
      '    <div class="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] grid-rows-1 size-full">',
      '      <div data-region="a1" class="col-start-1 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '      <div data-region="b1" class="col-start-3 row-start-1 flex flex-col min-w-0 min-h-0"></div>',
      '    </div>',
      '  </div>',
      '</div>',
    ]);
  });

  test('a grid that was copied says the same, and one edited in a cell does not', ({ expect }) => {
    const grid = page();
    // As a store hands it back: other objects, their fields in another order.
    const copy: Grid = {
      cells: grid.cells.map(({ id, grid: inner, ...cell }) => ({
        ...cell,
        ...(inner && { grid: { cells: [...inner.cells], rows: [...inner.rows], cols: [...inner.cols] } }),
        id,
      })),
      rows: grid.rows.map((track) => ({ ...track })),
      cols: grid.cols.map((track) => ({ ...track })),
    };
    expect(sameGrid(grid, copy)).toBe(true);
    const edited = setGridAt(grid, ['cards'], { ...CARDS, cells: CARDS.cells.slice(0, 1) });
    expect(sameGrid(grid, edited)).toBe(false);
    expect(sameGrid(grid, { ...grid, cols: grid.cols.slice(1) })).toBe(false);
  });
});
