//
// Copyright 2026 DXOS.org
//

import { Leaf, type Mark, type Node, Plot } from 'wordgard/doc';
import {
  Alignment,
  BlockCell,
  BlockHeaderCell,
  Cell,
  ColSpan,
  HeaderCell,
  Paragraph,
  RowSpan,
  Table,
  TableRow,
} from 'wordgard/types';

import { type MarkdownTable, type TableAlign } from '@dxos/ui-editor';

const isHeaderCell = (node: Node): boolean => node.type === HeaderCell.type || node.type === BlockHeaderCell.type;

const isBlockCell = (node: Node): boolean => node.type === BlockCell.type || node.type === BlockHeaderCell.type;

const cellText = (cell: Node): string => (cell instanceof Plot ? cell.textContent({ blockSeparator: ' ' }) : '');

/** A cell's alignment, on the cell (inline cells) or on its first block (block cells). */
const cellAlign = (cell: Node): TableAlign | undefined => {
  const first = cell instanceof Plot ? cell.content[0] : undefined;
  switch (cell.mark(Alignment) ?? first?.mark(Alignment)) {
    case 'center':
      return 'center';
    case 'end':
      return 'right';
    default:
      return undefined;
  }
};

const toAlignment = (align: TableAlign | undefined): 'center' | 'end' | undefined =>
  align === 'center' ? 'center' : align === 'right' ? 'end' : undefined;

/** The rows of a table plot, as plots. */
const rowsOf = (table: Plot): Plot[] => table.content.filter((row): row is Plot => row instanceof Plot);

/** The most columns a cell may span, as HTML caps `colspan`: an imported span is not trusted to be small. */
const MAX_COLSPAN = 1000;

/**
 * The most crossings the spans of a table may cover, and the most its padded grid (rows × widest row) may hold;
 * past either the spans are ignored, so the grid stays the size of the table's own cells.
 */
const MAX_CROSSINGS = 100_000;

const spanOf = (cell: Node, type: typeof ColSpan | typeof RowSpan): number => Math.max(1, cell.mark(type) ?? 1);

/** Whether any cell of the table spans more than one row or column. */
export const hasSpans = (table: Plot): boolean =>
  rowsOf(table).some((row) => row.content.some((cell) => spanOf(cell, ColSpan) > 1 || spanOf(cell, RowSpan) > 1));

/** The widest row of a grid (a reduction: a long table's rows are too many to spread as arguments). */
const widthOf = (grid: readonly (readonly unknown[])[]): number =>
  grid.reduce((width, row) => Math.max(width, row.length), 0);

type Layout = { grid: (Node | null | undefined)[][]; spanned: boolean };

/**
 * The cells of a table on the grid they cover: a cell sits at its top-left crossing, the other crossings it spans
 * hold `null`, and a crossing no cell reaches is `undefined`. `spanned` is false where the spans were too large to lay
 * out and each cell holds one crossing.
 */
const place = (table: Plot, withSpans = true): Layout => {
  const grid: (Node | null | undefined)[][] = [];
  const tableRows = rowsOf(table);
  const rowsAt = (cell: Node, top: number) => Math.min(spanOf(cell, RowSpan), tableRows.length - top);
  const colsOf = (cell: Node) => Math.min(spanOf(cell, ColSpan), MAX_COLSPAN);
  const crossings = tableRows.reduce(
    (total, row, top) => row.content.reduce((total, cell) => total + rowsAt(cell, top) * colsOf(cell), total),
    0,
  );
  const spanned = withSpans && crossings <= MAX_CROSSINGS;
  tableRows.forEach((row, top) => {
    grid[top] ??= [];
    let col = 0;
    for (const cell of row.content) {
      while (grid[top][col] !== undefined) {
        col++;
      }
      // A span ends at the table's last row, as in HTML, and at most `MAX_COLSPAN` columns.
      const [rows, cols] = spanned ? [rowsAt(cell, top), colsOf(cell)] : [1, 1];
      for (let dr = 0; dr < rows; dr++) {
        grid[top + dr] ??= [];
        for (let dc = 0; dc < cols; dc++) {
          grid[top + dr][col + dc] = dr === 0 && dc === 0 ? cell : null;
        }
      }
      col += cols;
    }
  });
  // Every row is padded to the widest, so a wide span over many rows is too large even when it covers few crossings.
  const width = widthOf(grid);
  return spanned && grid.length * width > MAX_CROSSINGS ? place(table, false) : { grid, spanned };
};

const layout = (table: Plot): (Node | null | undefined)[][] => place(table).grid;

/** The most columns a table edited as a grid may have: a larger table belongs in a sheet, not a document. */
export const MAX_GRID_COLUMNS = 50;

/** The most rows under its header a table edited as a grid may have. */
export const MAX_GRID_ROWS = 100;

/**
 * Whether the table can be edited as a grid: laid out with its spans, it has at most `MAX_GRID_COLUMNS` columns and
 * `MAX_GRID_ROWS` rows under its header. A larger table is shown but not edited in the document.
 */
export const fitsGrid = (table: Plot): boolean => {
  if (rowsOf(table).length > MAX_GRID_ROWS + 1) {
    return false;
  }
  // A table whose spans could not be laid out is larger than its own cells, however few they are.
  const { grid, spanned } = place(table);
  return spanned && grid.length <= MAX_GRID_ROWS + 1 && widthOf(grid) <= MAX_GRID_COLUMNS;
};

/** A cell of a table as HTML draws it: its text, whether it is a header cell, and the rows and columns it spans. */
export type TableCellText = { text: string; header: boolean; colSpan: number; rowSpan: number };

/**
 * The cells of each row as the table holds them, for HTML to lay out: no row is padded, and each span is bounded as
 * the grid bounds it (to the table's rows, and `MAX_COLSPAN` columns).
 */
export const tableCells = (table: Plot): TableCellText[][] => {
  const rows = rowsOf(table);
  return rows.map((row, top) =>
    row.content.map((cell) => ({
      text: cellText(cell),
      header: isHeaderCell(cell),
      colSpan: Math.min(spanOf(cell, ColSpan), MAX_COLSPAN),
      rowSpan: Math.min(spanOf(cell, RowSpan), rows.length - top),
    })),
  );
};

/**
 * A table plot as a markdown table: the first row is its header, a column's alignment is its header cell's, and
 * every cell is plain text. A merged cell's text is at its top-left crossing; rows are padded to the widest, so a
 * caller checks `fitsGrid` first.
 */
export const toMarkdownTable = (table: Plot): MarkdownTable => {
  const grid = layout(table);
  const width = widthOf(grid);
  const texts = (row: readonly (Node | null | undefined)[] = []) =>
    Array.from({ length: width }, (_, col) => {
      const cell = row[col];
      return cell ? cellText(cell) : '';
    });
  const [first = [], ...rest] = grid;
  return {
    header: texts(first),
    align: Array.from({ length: width }, (_, col) => {
      const cell = first[col];
      return cell ? cellAlign(cell) : undefined;
    }),
    rows: rest.map((row) => texts(row)),
  };
};

/** The cell with its alignment set (on the cell, or on the first block of a block cell), its content kept. */
const withAlign = (cell: Node, align: TableAlign | undefined): Node => {
  const alignment = toAlignment(align);
  const realign = (marks: Mark.Set): Mark.Set => {
    const cleared = Alignment.removeFromSet(marks);
    return alignment ? Alignment.of(alignment).addToSet(cleared) : cleared;
  };
  if (!(cell instanceof Plot) || cellAlign(cell) === align) {
    return cell;
  }
  const [first, ...rest] = cell.content;
  // A block cell's alignment is on its first block, or on the cell itself if its schema allows; both are changed
  // where both are set, since `cellAlign` reads either.
  if (isBlockCell(cell) && first instanceof Plot) {
    const onCell = cell.mark(Alignment) !== undefined;
    const onBlock = first.mark(Alignment) !== undefined || !onCell;
    const block = onBlock ? first.tag.withMarks(realign(first.tag.marks)).create(first.content) : first;
    return (onCell ? cell.tag.withMarks(realign(cell.tag.marks)) : cell.tag).create([block, ...rest]);
  }
  return cell.tag.withMarks(realign(cell.tag.marks)).create(cell.content);
};

/**
 * A markdown table as a table plot, keeping what the previous plot had that the markdown cannot hold where the text
 * is unchanged. A cell whose text is unchanged in its place is kept there; one whose text is found elsewhere in
 * `previous` (a row or column moved) is reused from there, with its formatting. A realigned column's cells are
 * kept with their alignment changed.
 */
export const fromMarkdownTable = (table: MarkdownTable, previous?: Plot): Plot => {
  const previousRows = previous ? rowsOf(previous) : [];
  const previousGrid = previous ? layout(previous) : [];
  const sample = previousRows[1]?.content[0] ?? previousRows[0]?.content[0];
  const blocks = sample ? isBlockCell(sample) : true;
  const headerRow = previousRows[0]?.content.some(isHeaderCell) ?? true;
  const lines = [table.header, ...table.rows];
  const isHeader = (row: number) => row === 0 && headerRow;

  // Cells whose text is unchanged in their place are kept there first, so no other cell can take them.
  const kept = lines.map((cells, row) =>
    table.header.map((_, col) => {
      const cell = previousGrid[row]?.[col];
      return cell && cellText(cell) === (cells[col] ?? '') && isHeaderCell(cell) === isHeader(row) ? cell : undefined;
    }),
  );
  const reserved = new Set(kept.flat().filter((cell): cell is Node => cell !== undefined));

  // The other cells of the previous table by their text, taken in order as they are reused.
  const unused = new Map<string, Node[]>();
  for (const row of previousRows) {
    for (const cell of row.content) {
      if (!reserved.has(cell)) {
        const text = cellText(cell);
        unused.set(text, [...(unused.get(text) ?? []), cell]);
      }
    }
  }

  // A column's alignment is its header cell's; a cell keeps its own unless the column's was changed.
  const previousAlign = previous ? toMarkdownTable(previous).align : [];

  const makeCell = (text: string, row: number, col: number): Node => {
    const header = isHeader(row);
    const align = table.align[col];
    const found = kept[row][col] ?? unused.get(text)?.find((cell) => isHeaderCell(cell) === header);
    if (found) {
      unused.set(
        text,
        (unused.get(text) ?? []).filter((cell) => cell !== found),
      );
      return align !== previousAlign[col] ? withAlign(found, align) : found;
    }

    const alignment = toAlignment(align);
    const content = text.length > 0 ? [Leaf.text(text)] : [];
    const aligned = (tag: Plot.Tag<null>): Plot.Tag<null> =>
      alignment ? tag.withMarks(Alignment.of(alignment).addToSet(tag.marks)) : tag;
    if (blocks) {
      const tag = header ? BlockHeaderCell : BlockCell;
      return tag.create([aligned(Paragraph).create(content)]);
    }
    const tag = header ? HeaderCell : Cell;
    return aligned(tag).create(content);
  };

  const rows = lines.map((cells, row) =>
    TableRow.create(table.header.map((_, col) => makeCell(cells[col] ?? '', row, col))),
  );
  return (previous?.tag ?? Table).create(rows);
};
