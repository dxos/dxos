//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Grid, normalizeGrid } from '@dxos/react-ui-grid-layout/model';
import {
  type MarkdownTable,
  insertTableColumn,
  insertTableRow,
  setTableCell,
  setTableColumnAlign,
  tableRowCount,
} from '@dxos/ui-editor';

import {
  limitTableEdit,
  tableCellId,
  tableCellPosition,
  tableRange,
  tableRangeCells,
  tableRangeHead,
  tableRangeOf,
  tableRangePositions,
  tableShape,
  tableToGrid,
} from './table-grid.ts';

const TABLE: MarkdownTable = {
  header: ['Name', 'Qty', 'Note'],
  align: ['left', 'right', undefined],
  rows: [
    ['Apple', '3', 'ripe'],
    ['Fig', '12', ''],
  ],
};

describe('table grid', () => {
  test('lays one track down for each column and each row, the header first', ({ expect }) => {
    const grid = tableToGrid(TABLE);
    expect(grid.cols).toEqual([1, 2, 3].map(() => ({ unit: 'auto', value: 1 })));
    expect(grid.rows).toEqual([1, 2, 3].map(() => ({ unit: 'auto', value: 1 })));
  });

  test('puts one cell of one track on every crossing', ({ expect }) => {
    const { cells } = tableToGrid(TABLE);
    expect(cells).toHaveLength(9);
    expect(cells.every(({ colSpan, rowSpan, grid }) => colSpan === 1 && rowSpan === 1 && grid === undefined)).toBe(
      true,
    );
    expect(cells.map(({ id }) => id).slice(0, 4)).toEqual(['r0c0', 'r0c1', 'r0c2', 'r1c0']);
    expect(cells.filter(({ role }) => role === 'header').map(({ id }) => id)).toEqual(['r0c0', 'r0c1', 'r0c2']);
  });

  test('sets each cell across its column as the column is aligned', ({ expect }) => {
    const { cells } = tableToGrid(TABLE);
    expect(cells.filter(({ row }) => row === 1).map(({ justify }) => justify)).toEqual(['start', 'end', undefined]);
    const centred = tableToGrid(setTableColumnAlign(TABLE, 2, 'center'));
    expect(centred.cells.filter(({ col }) => col === 2).map(({ justify }) => justify)).toEqual([
      'center',
      'center',
      'center',
    ]);
  });

  test('is a grid the editor draws as given', ({ expect }) => {
    const grid = tableToGrid(TABLE);
    expect(Schema.is(Grid)(grid)).toBe(true);
    expect(normalizeGrid(grid)).toEqual(grid);
  });

  test('names a cell by its place', ({ expect }) => {
    expect(tableCellPosition(tableCellId({ row: 2, col: 1 }))).toEqual({ row: 2, col: 1 });
    expect(tableCellPosition('heading')).toBeUndefined();
  });

  test('has the same shape until a row, a column or an alignment changes', ({ expect }) => {
    expect(tableShape(setTableCell(TABLE, 1, 0, 'Pear'))).toBe(tableShape(TABLE));
    expect(tableShape(insertTableColumn(TABLE, 0))).not.toBe(tableShape(TABLE));
    expect(tableShape(setTableColumnAlign(TABLE, 0, 'right'))).not.toBe(tableShape(TABLE));
  });

  test('a block grows from its first cell in any direction and is read back from its cells', ({ expect }) => {
    const anchor = { row: 2, col: 1 };
    const range = tableRange(anchor, { row: 0, col: 2 });
    expect(range).toEqual({ anchor, top: 0, bottom: 2, left: 1, right: 2 });
    expect(tableRangeHead(range)).toEqual({ row: 0, col: 2 });
    expect(tableRangePositions(range)).toHaveLength(6);
    const cells = tableRangeCells(range);
    expect(cells).toEqual(['r2c1', 'r0c1', 'r0c2', 'r1c1', 'r1c2', 'r2c2']);
    expect(tableRangeOf(cells)).toEqual(range);
  });

  test('a block of one cell is that cell, and ids that are no table cell cover nothing', ({ expect }) => {
    const anchor = { row: 1, col: 1 };
    expect(tableRangeCells(tableRange(anchor))).toEqual(['r1c1']);
    expect(tableRangeHead(tableRange(anchor))).toEqual(anchor);
    expect(tableRangeOf([])).toBeUndefined();
    expect(tableRangeOf(['body'])).toBeUndefined();
  });

  test('an edit adds no row or column past the limits of the table it is made of', ({ expect }) => {
    // TABLE has 3 rows (the header included) and 3 columns.
    const limits = { maxRows: 4, maxColumns: 4 };
    const addRow = limitTableEdit((table) => insertTableRow(table, tableRowCount(table)), limits);
    const addColumn = limitTableEdit((table) => insertTableColumn(table, table.header.length), limits);
    expect(tableRowCount(addRow(TABLE))).toBe(4);
    expect(addColumn(TABLE).header).toHaveLength(4);
    // A peer grew the table to the limits after it was drawn: the same edits now leave it as it is.
    const grown = addColumn(addRow(TABLE));
    expect(addRow(grown)).toBe(grown);
    expect(addColumn(grown)).toBe(grown);
    // Edits that add neither still apply.
    expect(limitTableEdit((table) => setTableCell(table, 1, 0, 'Pear'), limits)(grown).rows[0][0]).toBe('Pear');
  });
});
