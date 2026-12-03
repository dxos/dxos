//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Grid, normalizeGrid } from '@dxos/react-ui-grid-layout/model';
import { type MarkdownTable, insertTableColumn, setTableCell, setTableColumnAlign } from '@dxos/ui-editor';

import { tableCellId, tableCellPosition, tableShape, tableToGrid } from './table-grid.ts';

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
});
