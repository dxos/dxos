//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

/** Where a column's text stands, as the delimiter row of a GFM table states it. */
export const TableAlign = Schema.Literals(['left', 'center', 'right']);
export type TableAlign = Schema.Schema.Type<typeof TableAlign>;

/**
 * A GFM table: everything its markdown can hold. Every row has as many cells as the header, and `align` has one
 * entry for each column, `undefined` where the delimiter row states no alignment.
 * https://github.github.com/gfm/#tables-extension
 */
export const MarkdownTable = Schema.Struct({
  header: Schema.Array(Schema.String),
  align: Schema.Array(Schema.Union([TableAlign, Schema.Undefined])),
  rows: Schema.Array(Schema.Array(Schema.String)),
});
export type MarkdownTable = Schema.Schema.Type<typeof MarkdownTable>;

/** The narrowest a column is written, which is the shortest delimiter GFM reads as one. */
const MIN_COLUMN_WIDTH = 3;

const DELIMITER = /^:?-+:?$/;

/** A row's cells: the text between unescaped pipes, without the optional leading and trailing pipe. */
const splitRow = (text: string): string[] => {
  const trimmed = text
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
};

const alignOf = (delimiter: string): TableAlign | undefined => {
  const [left, right] = [delimiter.startsWith(':'), delimiter.endsWith(':')];
  return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined;
};

const pad = <T>(items: readonly T[], count: number, fill: T): T[] => [
  ...items.slice(0, count),
  ...Array<T>(Math.max(0, count - items.length)).fill(fill),
];

/**
 * The table `text` is, or `undefined` where its second line is no delimiter row. A row shorter than the widest is
 * filled out with empty cells, so every column lines up.
 */
export const parseTable = (text: string): MarkdownTable | undefined => {
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    return undefined;
  }
  const [header, delimiters, ...rows] = lines.map(splitRow);
  if (!delimiters.every((cell) => DELIMITER.test(cell))) {
    return undefined;
  }
  const columns = Math.max(header.length, ...rows.map((row) => row.length));
  return {
    header: pad(header, columns, ''),
    align: pad(delimiters.map(alignOf), columns, undefined),
    rows: rows.map((row) => pad(row, columns, '')),
  };
};

/** Cell text as a row can hold it: on one line, with each pipe escaped. */
const escapeCell = (text: string): string =>
  text
    .replace(/\s*\n\s*/g, ' ')
    .trim()
    .replace(/\|/g, '\\|');

const delimiterOf = (align: TableAlign | undefined, width: number): string => {
  switch (align) {
    case 'left':
      return `:${'-'.repeat(width - 1)}`;
    case 'center':
      return `:${'-'.repeat(width - 2)}:`;
    case 'right':
      return `${'-'.repeat(width - 1)}:`;
    case undefined:
      return '-'.repeat(width);
  }
};

/** Text set in a column `width` wide the way the column is aligned, so the source reads as the table is drawn. */
const padCell = (text: string, width: number, align: TableAlign | undefined): string => {
  const spare = Math.max(0, width - text.length);
  switch (align) {
    case 'right':
      return ' '.repeat(spare) + text;
    case 'center':
      return ' '.repeat(Math.floor(spare / 2)) + text + ' '.repeat(Math.ceil(spare / 2));
    case 'left':
    case undefined:
      return text + ' '.repeat(spare);
  }
};

/**
 * The table as markdown, with every column as wide as its widest cell so the pipes line up, and the delimiter row
 * carrying each column's alignment. `parseTable` reads back the same table.
 */
export const serializeTable = ({ header, align, rows }: MarkdownTable): string => {
  const lines = [header, ...rows].map((row) => row.map(escapeCell));
  const widths = header.map((_, col) => Math.max(MIN_COLUMN_WIDTH, ...lines.map((row) => (row[col] ?? '').length)));
  const write = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  const [first, ...rest] = lines.map((row) =>
    write(widths.map((width, col) => padCell(row[col] ?? '', width, align[col]))),
  );
  return [first, write(widths.map((width, col) => delimiterOf(align[col], width))), ...rest].join('\n');
};

/** A table of empty cells: a header and `rows` rows under it. */
export const makeTable = (columns: number, rows: number): MarkdownTable => ({
  header: Array<string>(Math.max(1, columns)).fill(''),
  align: Array<undefined>(Math.max(1, columns)).fill(undefined),
  rows: Array.from({ length: Math.max(0, rows) }, () => Array<string>(Math.max(1, columns)).fill('')),
});

/** How many rows the table has, the header being the first. */
export const tableRowCount = (table: MarkdownTable): number => table.rows.length + 1;

/** Every row from the top, the header being the first: the numbering each row edit goes by. */
const allRows = ({ header, rows }: MarkdownTable): (readonly string[])[] => [header, ...rows];

const withRows = (table: MarkdownTable, [header, ...rows]: (readonly string[])[]): MarkdownTable => ({
  ...table,
  header,
  rows,
});

const inRange = (index: number, count: number): boolean => Number.isInteger(index) && index >= 0 && index < count;

const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
  const rest = items.filter((_, index) => index !== from);
  return [...rest.slice(0, to), items[from], ...rest.slice(to)];
};

/** The text of the cell at `row`, the header being row 0; none outside the table. */
export const getTableCell = (table: MarkdownTable, row: number, col: number): string | undefined =>
  allRows(table)[row]?.[col];

/** The table with `text` in the cell at `row`, the header being row 0; unchanged outside the table. */
export const setTableCell = (table: MarkdownTable, row: number, col: number, text: string): MarkdownTable => {
  const rows = allRows(table);
  if (!inRange(row, rows.length) || !inRange(col, table.header.length) || rows[row][col] === text) {
    return table;
  }
  return withRows(
    table,
    rows.map((cells, index) => (index === row ? cells.map((cell, at) => (at === col ? text : cell)) : cells)),
  );
};

/** The table with an empty row at `index`; put first, it is the header and the old header the row under it. */
export const insertTableRow = (table: MarkdownTable, index: number): MarkdownTable => {
  const rows = allRows(table);
  if (!inRange(index, rows.length + 1)) {
    return table;
  }
  return withRows(table, [...rows.slice(0, index), table.header.map(() => ''), ...rows.slice(index)]);
};

/** The table without the row at `index`; the row under a removed header takes its place, and the last row stays. */
export const removeTableRow = (table: MarkdownTable, index: number): MarkdownTable => {
  const rows = allRows(table);
  if (!inRange(index, rows.length) || rows.length === 1) {
    return table;
  }
  return withRows(
    table,
    rows.filter((_, at) => at !== index),
  );
};

/** The table with the row at `from` moved to stand at `to`; the row that ends first is the header. */
export const moveTableRow = (table: MarkdownTable, from: number, to: number): MarkdownTable => {
  const rows = allRows(table);
  if (!inRange(from, rows.length) || !inRange(to, rows.length) || from === to) {
    return table;
  }
  return withRows(table, moved(rows, from, to));
};

/** The table with an empty column, of no stated alignment, at `index`. */
export const insertTableColumn = (table: MarkdownTable, index: number): MarkdownTable => {
  if (!inRange(index, table.header.length + 1)) {
    return table;
  }
  const insert = <T>(items: readonly T[], item: T): T[] => [...items.slice(0, index), item, ...items.slice(index)];
  return {
    header: insert(table.header, ''),
    align: insert(table.align, undefined),
    rows: table.rows.map((row) => insert(row, '')),
  };
};

/** The table without the column at `index`; its last column stays. */
export const removeTableColumn = (table: MarkdownTable, index: number): MarkdownTable => {
  if (!inRange(index, table.header.length) || table.header.length === 1) {
    return table;
  }
  const remove = <T>(items: readonly T[]): T[] => items.filter((_, at) => at !== index);
  return { header: remove(table.header), align: remove(table.align), rows: table.rows.map(remove) };
};

/** The table with the column at `from` moved to stand at `to`, its alignment with it. */
export const moveTableColumn = (table: MarkdownTable, from: number, to: number): MarkdownTable => {
  const count = table.header.length;
  if (!inRange(from, count) || !inRange(to, count) || from === to) {
    return table;
  }
  return {
    header: moved(table.header, from, to),
    align: moved(table.align, from, to),
    rows: table.rows.map((row) => moved(row, from, to)),
  };
};

/** The table with the column at `index` aligned as given; `undefined` states no alignment. */
export const setTableColumnAlign = (
  table: MarkdownTable,
  index: number,
  align: TableAlign | undefined,
): MarkdownTable => {
  if (!inRange(index, table.header.length) || table.align[index] === align) {
    return table;
  }
  return { ...table, align: table.align.map((current, at) => (at === index ? align : current)) };
};
