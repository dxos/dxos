//
// Copyright 2026 DXOS.org
//

import { type Grid, type GridCellAlign } from '@dxos/react-ui-grid-layout/model';
import { type MarkdownTable, type TableAlign, type TableEdit, tableRowCount } from '@dxos/ui-editor';

/** A place in a table: the row, the header being row 0, and the column. */
export type TablePosition = { row: number; col: number };

const CELL_ID = /^r(\d+)c(\d+)$/;

/** The id of the grid cell that draws a table cell: its place, so the same place keeps the same id across edits. */
export const tableCellId = ({ row, col }: TablePosition): string => `r${row}c${col}`;

/** The place a grid cell's id names; none for an id that is no table cell's. */
export const tableCellPosition = (id: string): TablePosition | undefined => {
  const match = CELL_ID.exec(id);
  return match ? { row: Number(match[1]), col: Number(match[2]) } : undefined;
};

/** A block of cells: the cell it grew from, and the rows and the columns it covers, both ends included. */
export type TableRange = { anchor: TablePosition; top: number; bottom: number; left: number; right: number };

/** The block two cells span, growing from `anchor`. */
export const tableRange = (anchor: TablePosition, head: TablePosition = anchor): TableRange => ({
  anchor,
  top: Math.min(anchor.row, head.row),
  bottom: Math.max(anchor.row, head.row),
  left: Math.min(anchor.col, head.col),
  right: Math.max(anchor.col, head.col),
});

/** The corner of a block across from the cell it grew from: the one that moves as the block grows. */
export const tableRangeHead = ({ anchor, top, bottom, left, right }: TableRange): TablePosition => ({
  row: anchor.row === top ? bottom : top,
  col: anchor.col === left ? right : left,
});

/** Every place in a block, row by row. */
export const tableRangePositions = ({ top, bottom, left, right }: TableRange): TablePosition[] =>
  Array.from({ length: bottom - top + 1 }, (_, row) =>
    Array.from({ length: right - left + 1 }, (_, col) => ({ row: top + row, col: left + col })),
  ).flat();

/** The ids of a block's cells, with the cell it grew from first, which is how the block is read back from them. */
export const tableRangeCells = (range: TableRange): string[] => {
  const anchor = tableCellId(range.anchor);
  return [
    anchor,
    ...tableRangePositions(range)
      .map(tableCellId)
      .filter((id) => id !== anchor),
  ];
};

/** The block the cells with these ids cover, growing from the first; none where no id is a table cell's. */
export const tableRangeOf = (ids: readonly string[]): TableRange | undefined => {
  const positions = ids.map(tableCellPosition).filter((position) => position !== undefined);
  if (positions.length === 0) {
    return undefined;
  }
  const [rows, cols] = [positions.map(({ row }) => row), positions.map(({ col }) => col)];
  return {
    anchor: positions[0],
    top: Math.min(...rows),
    bottom: Math.max(...rows),
    left: Math.min(...cols),
    right: Math.max(...cols),
  };
};

const JUSTIFY: Record<TableAlign, GridCellAlign> = { left: 'start', center: 'center', right: 'end' };

/** The role of the grid cells that draw a table's header. */
export const TABLE_HEADER_ROLE = 'header';

/**
 * The grid that draws a table: a column as wide as what it holds for each column, a row for the header and for each
 * row under it, and one cell on every crossing, set across its column as the column is aligned. The grid holds the
 * table's shape and never its text, so a grid cannot say anything a table's markdown cannot.
 */
export const tableToGrid = ({ header, align, rows }: MarkdownTable): Grid => ({
  cols: header.map(() => ({ unit: 'auto', value: 1 })),
  rows: [header, ...rows].map(() => ({ unit: 'auto', value: 1 })),
  cells: [header, ...rows].flatMap((_, row) =>
    header.map((_, col) => {
      const justify = align[col];
      return {
        id: tableCellId({ row, col }),
        col,
        row,
        colSpan: 1,
        rowSpan: 1,
        ...(row === 0 ? { role: TABLE_HEADER_ROLE } : {}),
        ...(justify ? { justify: JUSTIFY[justify] } : {}),
      };
    }),
  ),
});

/** What of a table its grid depends on, so the grid is the same one for as long as only text changes. */
export const tableShape = ({ header, align, rows }: MarkdownTable): string =>
  [header.length, rows.length, ...align.map((value) => value ?? '')].join(' ');

/**
 * The edit, kept within the limits as the table it is made of has it: an edit that would add a row past `maxRows`
 * (the header included) or a column past `maxColumns` leaves the table as it was. A table already past a limit may
 * still be edited in every other way.
 */
export const limitTableEdit =
  (edit: TableEdit, { maxRows, maxColumns }: { maxRows: number; maxColumns: number }): TableEdit =>
  (table) => {
    const next = edit(table);
    const addsRow = tableRowCount(next) > tableRowCount(table) && tableRowCount(next) > maxRows;
    const addsColumn = next.header.length > table.header.length && next.header.length > maxColumns;
    return addsRow || addsColumn ? table : next;
  };
