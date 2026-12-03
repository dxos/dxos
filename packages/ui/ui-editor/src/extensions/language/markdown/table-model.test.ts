//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  type MarkdownTable,
  getTableCell,
  insertTableColumn,
  insertTableRow,
  makeTable,
  moveTableColumn,
  moveTableRow,
  parseTable,
  removeTableColumn,
  removeTableRow,
  serializeTable,
  setTableCell,
  setTableColumnAlign,
  tableRowCount,
} from './table-model.ts';

const SOURCE = ['| Name | Qty | Note |', '| :--- | --: | :-: |', '| Apple | 3 | a \\| b |', '| Fig | 12 |'].join('\n');

const TABLE: MarkdownTable = {
  header: ['Name', 'Qty', 'Note'],
  align: ['left', 'right', 'center'],
  rows: [
    ['Apple', '3', 'a | b'],
    ['Fig', '12', ''],
  ],
};

describe('markdown table model', () => {
  test('parses cells, alignment and escaped pipes, and fills a short row out', ({ expect }) => {
    expect(parseTable(SOURCE)).toEqual(TABLE);
  });

  test('reads a table with no outer pipes and no stated alignment', ({ expect }) => {
    expect(parseTable('a | b\n--- | ---\n1 | 2')).toEqual({
      header: ['a', 'b'],
      align: [undefined, undefined],
      rows: [['1', '2']],
    });
  });

  test('is no table without a delimiter row', ({ expect }) => {
    expect(parseTable('| a | b |')).toBeUndefined();
    expect(parseTable('| a | b |\n| 1 | 2 |')).toBeUndefined();
  });

  test('writes columns of equal width with the delimiter row carrying alignment', ({ expect }) => {
    expect(serializeTable(TABLE)).toBe(
      [
        '| Name  | Qty |  Note  |',
        '| :---- | --: | :----: |',
        '| Apple |   3 | a \\| b |',
        '| Fig   |  12 |        |',
      ].join('\n'),
    );
  });

  test('round-trips cell text through its markdown', ({ expect }) => {
    const table: MarkdownTable = {
      header: ['a|b', '', '`code`'],
      align: [undefined, 'center', 'right'],
      rows: [['**bold** text', 'x', 'trailing \\ slash']],
    };
    expect(parseTable(serializeTable(table))).toEqual(table);
    expect(serializeTable(parseTable(serializeTable(table)) ?? table)).toBe(serializeTable(table));
  });

  test('keeps a cell on one line', ({ expect }) => {
    const table = setTableCell(makeTable(1, 0), 0, 0, 'one\ntwo');
    expect(parseTable(serializeTable(table))?.header).toEqual(['one two']);
  });

  test('sets one cell and leaves the rest as they were', ({ expect }) => {
    const edited = setTableCell(TABLE, 2, 2, 'ripe');
    expect(getTableCell(edited, 2, 2)).toBe('ripe');
    expect(edited.rows[0]).toBe(TABLE.rows[0]);
    expect(setTableCell(TABLE, 0, 1, 'Count').header).toEqual(['Name', 'Count', 'Note']);
    expect(setTableCell(TABLE, 9, 0, 'x')).toBe(TABLE);
    expect(setTableCell(TABLE, 1, 0, 'Apple')).toBe(TABLE);
  });

  test('inserts, removes and moves rows, the first of which is the header', ({ expect }) => {
    expect(tableRowCount(TABLE)).toBe(3);
    expect(insertTableRow(TABLE, 2).rows).toEqual([TABLE.rows[0], ['', '', ''], TABLE.rows[1]]);
    expect(insertTableRow(TABLE, 3).rows[2]).toEqual(['', '', '']);
    expect(insertTableRow(TABLE, 0)).toMatchObject({ header: ['', '', ''], rows: [TABLE.header, ...TABLE.rows] });
    expect(removeTableRow(TABLE, 1).rows).toEqual([TABLE.rows[1]]);
    expect(removeTableRow(TABLE, 0)).toMatchObject({ header: TABLE.rows[0], rows: [TABLE.rows[1]] });
    expect(removeTableRow(makeTable(2, 0), 0)).toEqual(makeTable(2, 0));
    expect(moveTableRow(TABLE, 2, 1).rows).toEqual([TABLE.rows[1], TABLE.rows[0]]);
    expect(moveTableRow(TABLE, 1, 0)).toMatchObject({ header: TABLE.rows[0], rows: [TABLE.header, TABLE.rows[1]] });
    expect(moveTableRow(TABLE, 1, 5)).toBe(TABLE);
  });

  test('inserts, removes and moves columns with their alignment', ({ expect }) => {
    const inserted = insertTableColumn(TABLE, 1);
    expect(inserted.header).toEqual(['Name', '', 'Qty', 'Note']);
    expect(inserted.align).toEqual(['left', undefined, 'right', 'center']);
    expect(inserted.rows[0]).toEqual(['Apple', '', '3', 'a | b']);
    expect(removeTableColumn(TABLE, 0)).toEqual({
      header: ['Qty', 'Note'],
      align: ['right', 'center'],
      rows: [
        ['3', 'a | b'],
        ['12', ''],
      ],
    });
    expect(removeTableColumn(makeTable(1, 1), 0)).toEqual(makeTable(1, 1));
    const reordered = moveTableColumn(TABLE, 0, 2);
    expect(reordered.header).toEqual(['Qty', 'Note', 'Name']);
    expect(reordered.align).toEqual(['right', 'center', 'left']);
    expect(reordered.rows[1]).toEqual(['12', '', 'Fig']);
  });

  test('sets and clears a column alignment', ({ expect }) => {
    expect(setTableColumnAlign(TABLE, 0, 'right').align).toEqual(['right', 'right', 'center']);
    expect(serializeTable(setTableColumnAlign(TABLE, 1, undefined)).split('\n')[1]).toBe('| :---- | --- | :----: |');
    expect(setTableColumnAlign(TABLE, 1, 'right')).toBe(TABLE);
  });
});
