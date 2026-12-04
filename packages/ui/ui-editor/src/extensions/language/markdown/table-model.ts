//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

/** Where a column's text stands, as the delimiter row of a GFM table states it. */
export const TableAlign = Schema.Literals(['left', 'center', 'right']);
export type TableAlign = Schema.Schema.Type<typeof TableAlign>;

/**
 * A GFM table: everything its markdown can hold. The header states the columns, `align` has one entry for each,
 * `undefined` where the delimiter row states no alignment, and every row has a cell for each. A row whose markdown
 * has more cells keeps them after those: GFM ignores them, so they are no column, and they are written back as read.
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

/** Any backslashes and the pipe they stand before, which is how a pipe is written inside a cell. */
const PIPE = /(\\*)\|/g;

/**
 * Cell text as it is read from a row. A backslash escapes the character after it, so of the backslashes before a
 * pipe the last escapes the pipe and each two before it are one backslash.
 */
const unescapeCell = (text: string): string =>
  text.replace(PIPE, (_, slashes: string) => `${'\\'.repeat((slashes.length - 1) / 2)}|`);

/**
 * A row's cells: the text between the pipes no backslash escapes, without the optional leading and trailing pipe.
 * A backslash escapes the one character after it, another backslash too, which is how the GFM parser reads a row.
 */
const splitRow = (text: string): string[] => {
  const line = text.trim();
  const cells: string[] = [];
  let [start, escaped] = [0, false];
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '|' && !escaped) {
      cells.push(line.slice(start, index));
      start = index + 1;
    }
    escaped = !escaped && char === '\\';
  }
  const opened = line.startsWith('|') ? 1 : 0;
  // A pipe that ends the line closes the row, unless it is the one that opens it.
  const closed = start === line.length && cells.length > opened;
  return [...cells, ...(closed ? [] : [line.slice(start)])].slice(opened).map((cell) => unescapeCell(cell.trim()));
};

const alignOf = (delimiter: string): TableAlign | undefined => {
  const [left, right] = [delimiter.startsWith(':'), delimiter.endsWith(':')];
  return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined;
};

/** The items filled out to `count` of them; more than that are kept. */
const pad = <T>(items: readonly T[], count: number, fill: T): T[] => [
  ...items,
  ...Array<T>(Math.max(0, count - items.length)).fill(fill),
];

/**
 * The table `text` is, or `undefined` where its second line is no delimiter row. The header states the columns: a
 * row with fewer cells is filled out with empty ones, and a row with more keeps them, as text that is no column.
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
  const columns = header.length;
  return {
    header,
    align: pad(delimiters.map(alignOf), columns, undefined).slice(0, columns),
    rows: rows.map((row) => pad(row, columns, '')),
  };
};

/**
 * Cell text as a row can hold it: on one line, with each pipe escaped. The backslashes before a pipe are each
 * written twice, since one alone would escape the pipe's own backslash and leave the pipe to end the cell.
 */
const escapeCell = (text: string): string =>
  text
    .replace(/\s*\n\s*/g, ' ')
    .trim()
    .replace(PIPE, (_, slashes: string) => `${slashes}${slashes}\\|`);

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
 * carrying each column's alignment. The cells a row has past the columns follow them as they are, so they stay text
 * GFM ignores and are never a column. `parseTable` reads back the same table.
 */
export const serializeTable = ({ header, align, rows }: MarkdownTable): string => {
  const lines = [header, ...rows].map((row) => row.map(escapeCell));
  const widths = header.map((_, col) => Math.max(MIN_COLUMN_WIDTH, ...lines.map((row) => (row[col] ?? '').length)));
  const write = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  const [first, ...rest] = lines.map((row) =>
    write([...widths.map((width, col) => padCell(row[col] ?? '', width, align[col])), ...row.slice(widths.length)]),
  );
  return [first, write(widths.map((width, col) => delimiterOf(align[col], width))), ...rest].join('\n');
};

/** A table of empty cells: a header and `rows` rows under it. */
export const makeTable = (columns: number, rows: number): MarkdownTable => ({
  header: Array<string>(Math.max(1, columns)).fill(''),
  align: Array<undefined>(Math.max(1, columns)).fill(undefined),
  rows: Array.from({ length: Math.max(0, rows) }, () => Array<string>(Math.max(1, columns)).fill('')),
});

/** What an edit makes of the table as it stands when the edit is made. */
export type TableEdit = (table: MarkdownTable) => MarkdownTable;

/** How many rows the table has, the header being the first. */
export const tableRowCount = (table: MarkdownTable): number => table.rows.length + 1;

/** Every row from the top, the header being the first: the numbering each row edit goes by. */
const allRows = ({ header, rows }: MarkdownTable): (readonly string[])[] => [header, ...rows];

/** The row that ends first is the header, which has a cell for each column and no more: more would be columns. */
const withRows = (table: MarkdownTable, [header, ...rows]: (readonly string[])[]): MarkdownTable => ({
  ...table,
  header: header.slice(0, table.header.length),
  rows,
});

const inRange = (index: number, count: number): boolean => Number.isInteger(index) && index >= 0 && index < count;

const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
  const rest = items.filter((_, index) => index !== from);
  return [...rest.slice(0, to), items[from], ...rest.slice(to)];
};

/** The text of the cell at `row`, the header being row 0; none outside the table's rows and columns. */
export const getTableCell = (table: MarkdownTable, row: number, col: number): string | undefined =>
  inRange(col, table.header.length) ? allRows(table)[row]?.[col] : undefined;

const sameCells = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((cell, index) => cell === second[index]);

/** How many of the first `limit` indices `holds` is true of, counted from 0 up to the first it is not. */
const countWhile = (limit: number, holds: (index: number) => boolean): number => {
  const stop = Array.from({ length: limit }, (_, index) => index).find((index) => !holds(index));
  return stop ?? limit;
};

/**
 * Where the line at `index` of `before` stands in `after`, each a list of the cells of a table's rows or of its
 * columns. The lines the two start alike with and end alike with are the same lines, so one among them moves by the
 * lines that came or went ahead of it. Between those, a line that still reads as it did is the same line wherever it
 * was moved to, the first of several alike being the first; the lines left over were changed, and are each other's
 * in the order they stood in when there are as many after as before. A changed line among lines that came or went
 * cannot be told.
 */
const followLine = (
  before: readonly (readonly string[])[],
  after: readonly (readonly string[])[],
  index: number,
): number | undefined => {
  if (!inRange(index, before.length)) {
    return undefined;
  }
  const shared = Math.min(before.length, after.length);
  const head = countWhile(shared, (at) => sameCells(before[at], after[at]));
  const tail = countWhile(shared - head, (at) =>
    sameCells(before[before.length - 1 - at], after[after.length - 1 - at]),
  );
  if (index < head) {
    return index;
  }
  if (index >= before.length - tail) {
    return index + after.length - before.length;
  }
  const from = Array.from({ length: before.length - tail - head }, (_, at) => head + at);
  const to = Array.from({ length: after.length - tail - head }, (_, at) => head + at);
  const read = from.reduce<ReadonlyMap<number, number>>((pairs, line) => {
    const taken = new Set(pairs.values());
    const found = to.find((at) => !taken.has(at) && sameCells(before[line], after[at]));
    return found === undefined ? pairs : new Map([...pairs, [line, found]]);
  }, new Map());
  const found = read.get(index);
  if (found !== undefined) {
    return found;
  }
  // A line a peer both moved and changed is not at its old index, which a line that still reads the same may hold.
  const taken = new Set(read.values());
  const changed = from.filter((line) => !read.has(line));
  const rest = to.filter((at) => !taken.has(at));
  return changed.length === rest.length ? rest[changed.indexOf(index)] : undefined;
};

/** A table's columns, each the cells it has in every row; a row short of a column has an empty cell in it. */
const allColumns = (table: MarkdownTable): (readonly string[])[] =>
  table.header.map((_, col) => allRows(table).map((row) => row[col] ?? ''));

/**
 * Where the cell at `row` and `col` of `before` stands in `after`, the header being row 0: `before` is the table as
 * it read when an edit of the cell began, and `after` the table the edit is written to, which other edits may have
 * changed since. A row or a column put in or taken out ahead of the cell moves it, and a cell changed beside it
 * leaves it where it is. There is none where the cell's row or column is gone, or cannot be told from another.
 */
export const followTableCell = (
  before: MarkdownTable,
  after: MarkdownTable,
  row: number,
  col: number,
): { row: number; col: number } | undefined => {
  const [nextRow, nextCol] = [
    followLine(allRows(before), allRows(after), row),
    followLine(allColumns(before), allColumns(after), col),
  ];
  return nextRow === undefined || nextCol === undefined ? undefined : { row: nextRow, col: nextCol };
};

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
