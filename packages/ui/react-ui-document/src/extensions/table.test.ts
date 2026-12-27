//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';
import { Leaf, Plot } from 'wordgard/doc';
import { GardState } from 'wordgard/state';
import { Alignment, BlockCell, BlockHeaderCell, Paragraph, Strong, Table, TableRow } from 'wordgard/types';

import {
  MAX_GRID_COLUMNS,
  MAX_GRID_ROWS,
  fitsGrid,
  fromMarkdownTable,
  hasSpans,
  tableCells,
  toMarkdownTable,
} from '../model/index.ts';
import { createBasicExtensions } from './basic.ts';
import { createEmptyTable, tablePlacement } from './table.ts';

const firstTable = (html: string): Plot => {
  const state = GardState.create({ doc: html, config: createBasicExtensions({ tables: true }) });
  const table = state.doc.content.find((node) => node.name === 'Table');
  if (!(table instanceof Plot)) {
    throw new Error('No table.');
  }
  return table;
};

/** Rows enough that a 1000-column span or row passes the layout's bounds; parsing a longer table costs more than linearly. */
const LONG_TABLE_ROWS = 500;

/** The cell at a row and column. */
const cellAt = (table: Plot, row: number, col: number) => {
  const node = table.content[row];
  return node instanceof Plot ? node.content[col] : undefined;
};

/** The first cell of a row. */
const firstCell = (table: Plot, row: number) => {
  const node = table.content[row];
  return node instanceof Plot ? node.content[0] : undefined;
};

const html = [
  '<table><tr><th>Crop</th><th style="text-align: center">Season</th></tr>',
  '<tr><td><strong>Tomatoes</strong></td><td>Summer</td></tr></table>',
].join('');

describe('table', () => {
  test('a new table goes after the top-level block of the caret, or in place of an empty paragraph', ({ expect }) => {
    const place = (doc: string, anchor: number) => {
      const state = GardState.create({
        doc,
        selection: { anchor },
        config: createBasicExtensions({ tables: true }),
      });
      const starts = state.doc.content.reduce<number[]>(
        (starts, node, index) => {
          return [...starts, starts[index] + node.length];
        },
        [0],
      );
      const { from, to } = tablePlacement(state);
      const inserted = state.update({ changes: { from, to, insert: [createEmptyTable(state)] } }).state.doc;
      return [starts.indexOf(from), starts.indexOf(to), ...inserted.content.map((node) => node.name)];
    };
    const doc = '<h1>Title</h1><ul><li><p>One</p></li><li><p>Two</p></li></ul><p>Last</p>';
    expect(place(doc, 1)).toEqual([1, 1, 'Heading', 'Table', 'BulletList', 'Paragraph']);
    // In the first item of the list.
    expect(place(doc, 11)).toEqual([2, 2, 'Heading', 'BulletList', 'Table', 'Paragraph']);
    expect(place('<p>Only</p>', 2)).toEqual([1, 1, 'Paragraph', 'Table']);
    expect(place('<p></p>', 1)).toEqual([0, 1, 'Table']);
  });

  test('table as markdown', ({ expect }) => {
    expect(toMarkdownTable(firstTable(html))).toEqual({
      header: ['Crop', 'Season'],
      align: [undefined, 'center'],
      rows: [['Tomatoes', 'Summer']],
    });
  });

  test('round trip keeps unchanged cells', ({ expect }) => {
    const table = firstTable(html);
    const next = fromMarkdownTable(toMarkdownTable(table), table);
    expect(next.eq(table)).toBe(true);
  });

  test('edited cell, added row', ({ expect }) => {
    const table = firstTable(html);
    const markdown = toMarkdownTable(table);
    const next = fromMarkdownTable(
      {
        ...markdown,
        rows: [
          ['Tomatoes', 'Autumn'],
          ['Kale', ''],
        ],
      },
      table,
    );
    expect(toMarkdownTable(next)).toEqual({
      ...markdown,
      rows: [
        ['Tomatoes', 'Autumn'],
        ['Kale', ''],
      ],
    });
    // The bold cell is kept as it was.
    expect(next.content[1].eq(table.content[1])).toBe(false);
    expect(firstCell(next, 1)).toBe(firstCell(table, 1));
  });

  test('an unchanged cell keeps its place when another cell has its text', ({ expect }) => {
    const table = firstTable(
      '<table><tr><th>X</th><th>Y</th></tr><tr><td>A</td><td><strong>A</strong></td></tr></table>',
    );
    const markdown = toMarkdownTable(table);
    const next = fromMarkdownTable({ ...markdown, rows: [['B', 'A']] }, table);
    const row = next.content[1];
    const second = row instanceof Plot ? row.content[1] : undefined;
    expect(second).toBe(cellAt(table, 1, 1));
    expect(toMarkdownTable(next).rows).toEqual([['B', 'A']]);
  });

  test('aligning a column keeps its cells formatting', ({ expect }) => {
    const table = firstTable(html);
    const markdown = toMarkdownTable(table);
    const next = fromMarkdownTable({ ...markdown, align: ['center', 'center'] }, table);
    expect(toMarkdownTable(next).align).toEqual(['center', 'center']);
    const cell = firstCell(next, 1);
    let bold = false;
    if (cell instanceof Plot) {
      cell.iterate((node) => {
        bold ||= node.isText && Strong.isInSet(node.marks) !== null;
      });
    }
    expect(bold).toBe(true);
    const block = cell instanceof Plot ? cell.content[0] : undefined;
    expect(cell?.mark(Alignment) ?? block?.mark(Alignment)).toBe('center');
  });

  test('merged cells are laid out on the grid they cover', ({ expect }) => {
    const table = firstTable('<table><tr><th colspan="2">H</th></tr><tr><td>A</td><td>B</td></tr></table>');
    expect(hasSpans(table)).toBe(true);
    expect(toMarkdownTable(table)).toEqual({ header: ['H', ''], align: [undefined, undefined], rows: [['A', 'B']] });
    expect(hasSpans(firstTable(html))).toBe(false);
  });

  test('a block cell aligned as a whole is realigned as a whole', ({ expect }) => {
    // A schema may put the alignment on a block cell itself rather than on its first block.
    const centered = (tag: Plot.Tag<null>) => tag.withMarks(Alignment.of('center').addToSet(tag.marks));
    const table = Table.create([
      TableRow.create([centered(BlockHeaderCell).create([Paragraph.create([Leaf.text('A')])])]),
      TableRow.create([centered(BlockCell).create([Paragraph.create([Leaf.text('1')])])]),
    ]);
    expect(toMarkdownTable(table).align).toEqual(['center']);
    const next = fromMarkdownTable({ header: ['A'], align: ['right'], rows: [['1']] }, table);
    expect(toMarkdownTable(next).align).toEqual(['right']);
  });

  test('spans beyond the table are bounded', ({ expect }) => {
    const table = firstTable(
      '<table><tr><th>A</th><th>B</th></tr><tr><td rowspan="100000" colspan="100000">x</td></tr></table>',
    );
    const markdown = toMarkdownTable(table);
    expect(markdown.rows).toHaveLength(1);
    expect(markdown.header.length).toBeLessThanOrEqual(1000);
  });

  test('a block cell aligned on itself and its first block is reset on both', ({ expect }) => {
    const centered = <Tag extends Plot.Tag<null>>(tag: Tag) =>
      tag.withMarks(Alignment.of('center').addToSet(tag.marks));
    const cell = (tag: Plot.Tag<null>, text: string) =>
      centered(tag).create([centered(Paragraph).create([Leaf.text(text)])]);
    const table = Table.create([
      TableRow.create([cell(BlockHeaderCell, 'A')]),
      TableRow.create([cell(BlockCell, '1')]),
    ]);
    const next = fromMarkdownTable({ header: ['A'], align: [undefined], rows: [['1']] }, table);
    expect(toMarkdownTable(next).align).toEqual([undefined]);
  });

  test('spans that would cover too much of a long table are ignored', ({ expect }) => {
    const rows = Array.from({ length: LONG_TABLE_ROWS }, (_, index) => `<tr><td>${index}</td></tr>`).join('');
    const table = firstTable(
      `<table><tr><th>A</th></tr><tr><td rowspan="${LONG_TABLE_ROWS}" colspan="1000">x</td></tr>${rows}</table>`,
    );
    const markdown = toMarkdownTable(table);
    expect(hasSpans(table)).toBe(true);
    expect(markdown.header).toHaveLength(1);
    expect(markdown.rows).toHaveLength(LONG_TABLE_ROWS + 1);
  });

  test('a wide span over a long table is ignored', ({ expect }) => {
    const rows = Array.from({ length: LONG_TABLE_ROWS }, (_, index) => `<tr><td>${index}</td></tr>`).join('');
    const table = firstTable(`<table><tr><th colspan="1000">A</th></tr>${rows}</table>`);
    const markdown = toMarkdownTable(table);
    expect(markdown.header).toHaveLength(1);
    expect(markdown.rows).toHaveLength(LONG_TABLE_ROWS);
  });

  test('a table too wide to pad does not fit the grid, and keeps its own cells', ({ expect }) => {
    const header = Array.from({ length: 1000 }, (_, index) => `<th>${index}</th>`).join('');
    const rows = Array.from({ length: LONG_TABLE_ROWS }, (_, index) => `<tr><td>${index}</td></tr>`).join('');
    const table = firstTable(`<table><tr>${header}</tr>${rows}</table>`);
    expect(fitsGrid(table)).toBe(false);
    const texts = tableCells(table).map((row) => row.map(({ text }) => text));
    expect(texts).toHaveLength(LONG_TABLE_ROWS + 1);
    expect(texts[0]).toHaveLength(1000);
    expect(texts[1]).toEqual(['0']);
    expect(fitsGrid(firstTable(html))).toBe(true);
  });

  test('the cells of a table keep their spans, bounded as the grid bounds them', ({ expect }) => {
    const table = firstTable(
      '<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td colspan="2">x</td><td rowspan="9">y</td></tr></table>',
    );
    expect(tableCells(table)).toEqual([
      [
        { text: 'A', header: true, colSpan: 1, rowSpan: 1 },
        { text: 'B', header: true, colSpan: 1, rowSpan: 1 },
        { text: 'C', header: true, colSpan: 1, rowSpan: 1 },
      ],
      [
        { text: 'x', header: false, colSpan: 2, rowSpan: 1 },
        { text: 'y', header: false, colSpan: 1, rowSpan: 1 },
      ],
    ]);
  });

  test('a table fits the grid up to its columns and rows under the header', ({ expect }) => {
    const table = (columns: number, rows: number, colspan = 1) =>
      firstTable(
        [
          '<table><tr>',
          Array.from({ length: columns }, (_, index) => `<th>${index}</th>`).join(''),
          '</tr>',
          Array.from({ length: rows }, (_, index) => `<tr><td colspan="${colspan}">${index}</td></tr>`).join(''),
          '</table>',
        ].join(''),
      );
    expect(fitsGrid(table(MAX_GRID_COLUMNS, MAX_GRID_ROWS))).toBe(true);
    expect(fitsGrid(table(MAX_GRID_COLUMNS + 1, MAX_GRID_ROWS))).toBe(false);
    expect(fitsGrid(table(MAX_GRID_COLUMNS, MAX_GRID_ROWS + 1))).toBe(false);
    // A span counts with the columns it covers.
    expect(fitsGrid(table(1, 1, MAX_GRID_COLUMNS + 1))).toBe(false);
    // Spans too large to lay out are not dropped to fit a table: as many crossings as `MAX_CROSSINGS` allows, then as
    // large a padded grid.
    expect(fitsGrid(table(1, MAX_GRID_ROWS, 1000))).toBe(false);
    expect(
      fitsGrid(
        firstTable(`<table><tr><th colspan="1000">A</th></tr>${'<tr><td>x</td></tr>'.repeat(MAX_GRID_ROWS)}</table>`),
      ),
    ).toBe(false);
  });
});
