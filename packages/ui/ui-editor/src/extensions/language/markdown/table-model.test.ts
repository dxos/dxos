//
// Copyright 2026 DXOS.org
//

import { markdownLanguage } from '@codemirror/lang-markdown';
import { describe, test } from 'vitest';

import {
  type MarkdownTable,
  followTableCell,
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

/** How many cells the editor's own markdown parser reads in each line of `source`; none where it reads no table. */
const parsedCells = (source: string): number[] | undefined => {
  const counts: number[] = [];
  let tables = 0;
  markdownLanguage.parser.parse(source).iterate({
    enter: (node) => {
      if (node.name === 'Table') {
        tables++;
      } else if (node.name === 'TableHeader' || node.name === 'TableRow') {
        counts.push(node.node.getChildren('TableCell').length);
        return false;
      }
    },
  });
  return tables === 1 ? counts : undefined;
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

  test('the header states the columns: a longer row is no new column, and its cells are written back', ({ expect }) => {
    const source = ['| A | B |', '| --- | --- |', '| 1 | 2 | extra |', '| 3 |'].join('\n');
    const table = parseTable(source);
    expect(table).toEqual({
      header: ['A', 'B'],
      align: [undefined, undefined],
      rows: [
        ['1', '2', 'extra'],
        ['3', ''],
      ],
    });
    const edited = setTableCell(table ?? makeTable(1, 0), 2, 1, 'four');
    expect(getTableCell(edited, 1, 2)).toBeUndefined();
    expect(serializeTable(edited)).toBe(
      ['| A   | B    |', '| --- | ---- |', '| 1   | 2    | extra |', '| 3   | four |'].join('\n'),
    );
    // A column put last stands before what the row has past the columns, which stays no column.
    expect(serializeTable(insertTableColumn(edited, 2)).split('\n')[2]).toBe('| 1   | 2    |     | extra |');
    // The row that takes a removed header's place states the columns, so it keeps one cell for each and no more.
    expect(removeTableRow(edited, 0).header).toEqual(['1', '2']);
  });

  test('writes a pipe after backslashes as the markdown parser reads one cell', ({ expect }) => {
    const texts = ['a|b', '|', '||', '\\|', 'a\\|b', '\\\\|', 'a\\\\\\|b|c', 'ends \\', '\\\\', '\\|\\'];
    for (const text of texts) {
      const table: MarkdownTable = { header: [text], align: [undefined], rows: [[text]] };
      const source = serializeTable(table);
      expect(parsedCells(source), source).toEqual([1, 1]);
      expect(parseTable(source), source).toEqual(table);
    }
    // One backslash before a pipe escapes the pipe; two are a backslash, and the pipe after them ends the cell.
    expect(serializeTable({ header: ['\\|'], align: [undefined], rows: [] }).split('\n')[0]).toBe('| \\\\\\| |');
    expect(parseTable('| a \\\\| b |\n| --- | --- |')?.header).toEqual(['a \\\\', 'b']);
    expect(parsedCells('| a \\\\| b |\n| --- | --- |')).toEqual([2]);
  });

  test('a cell is followed from the table an edit began on to the table it is written to', ({ expect }) => {
    const table: MarkdownTable = {
      header: ['A', 'B'],
      align: [undefined, undefined],
      rows: [
        ['x', '1'],
        ['y', '2'],
        ['z', '3'],
      ],
    };
    // Unchanged, and changed beside the cell: in its own row, in its own column, and in both at once.
    expect(followTableCell(table, table, 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, setTableCell(table, 2, 0, 'why'), 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, setTableCell(table, 1, 1, 'one'), 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, setTableCell(table, 2, 1, 'two'), 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, setTableCell(setTableCell(table, 2, 0, 'why'), 1, 0, 'ex'), 2, 1)).toEqual({
      row: 2,
      col: 1,
    });
    // A row or a column put in ahead of it moves it, and one put in after it does not.
    expect(followTableCell(table, insertTableRow(table, 1), 2, 1)).toEqual({ row: 3, col: 1 });
    expect(followTableCell(table, insertTableRow(table, 3), 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, insertTableColumn(table, 0), 2, 1)).toEqual({ row: 2, col: 2 });
    expect(followTableCell(table, insertTableColumn(table, 2), 2, 1)).toEqual({ row: 2, col: 1 });
    expect(followTableCell(table, removeTableRow(table, 1), 2, 1)).toEqual({ row: 1, col: 1 });
    // Moved, it is found by what it reads, and so is the column it is in.
    expect(followTableCell(table, moveTableRow(table, 2, 3), 2, 1)).toEqual({ row: 3, col: 1 });
    expect(followTableCell(table, moveTableColumn(table, 1, 0), 2, 1)).toEqual({ row: 2, col: 0 });
    // Moved and changed at once, it is the one column that reads as none did, and no column that kept its text.
    const turned = setTableCell(moveTableColumn(table, 1, 0), 1, 0, 'one');
    expect(followTableCell(table, turned, 3, 1)).toEqual({ row: 3, col: 0 });
    expect(followTableCell(table, turned, 3, 0)).toEqual({ row: 3, col: 1 });
    // Its row or its column taken out leaves it nowhere, as does a place outside the table it began on.
    expect(followTableCell(table, removeTableRow(table, 2), 2, 1)).toBeUndefined();
    expect(followTableCell(table, removeTableColumn(table, 1), 2, 1)).toBeUndefined();
    expect(followTableCell(table, table, 9, 1)).toBeUndefined();
    expect(followTableCell(table, table, 2, 9)).toBeUndefined();
    // A row put in beside one that reads the same cannot be told from it, and either of the two takes the edit.
    const twin = setTableCell(setTableCell(insertTableRow(table, 2), 2, 0, 'y'), 2, 1, '2');
    expect(followTableCell(table, twin, 2, 1)).toEqual({ row: 2, col: 1 });
    // A changed row among rows that came or went cannot be told from them.
    expect(followTableCell(table, setTableCell(insertTableRow(table, 1), 3, 0, 'why'), 2, 0)).toBeUndefined();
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
