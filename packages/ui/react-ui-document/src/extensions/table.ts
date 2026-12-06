//
// Copyright 2026 DXOS.org
//

import { Leaf, type Node, Plot } from 'wordgard/doc';
import { Alignment, BlockCell, BlockHeaderCell, Cell, HeaderCell, Paragraph, Table, TableRow } from 'wordgard/types';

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

/**
 * A table plot as a markdown table: the first row is its header, a column's alignment is its header cell's, and
 * every cell is plain text. Rows are padded to the header's width.
 */
export const toMarkdownTable = (table: Plot): MarkdownTable => {
  const [first, ...rest] = rowsOf(table);
  const header = first ? first.content.map(cellText) : [];
  return {
    header,
    align: first ? first.content.map(cellAlign) : [],
    rows: rest.map((row) => header.map((_, col) => (row.content[col] ? cellText(row.content[col]) : ''))),
  };
};

/**
 * A markdown table as a table plot, keeping what the previous plot had that the markdown cannot hold where the text
 * is unchanged: a cell whose text is the same as one in `previous` is reused, with its formatting and alignment.
 */
export const fromMarkdownTable = (table: MarkdownTable, previous?: Plot): Plot => {
  const previousRows = previous ? rowsOf(previous) : [];
  const sample = previousRows[1]?.content[0] ?? previousRows[0]?.content[0];
  const blocks = sample ? isBlockCell(sample) : true;
  const headerRow = previousRows[0]?.content.some(isHeaderCell) ?? true;

  // Cells of the previous table by their text, taken in order as they are reused.
  const unused = new Map<string, Node[]>();
  for (const row of previousRows) {
    for (const cell of row.content) {
      const text = cellText(cell);
      unused.set(text, [...(unused.get(text) ?? []), cell]);
    }
  }

  // A column's alignment is its header cell's; a cell keeps its own unless the column's was changed.
  const previousAlign = previous ? toMarkdownTable(previous).align : [];

  const makeCell = (text: string, header: boolean, align: TableAlign | undefined, realign: boolean): Node => {
    const alignment = toAlignment(align);
    const reused = unused
      .get(text)
      ?.find((cell) => isHeaderCell(cell) === header && (!realign || cellAlign(cell) === align));
    if (reused) {
      unused.set(
        text,
        (unused.get(text) ?? []).filter((cell) => cell !== reused),
      );
      return reused;
    }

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

  const rows = [table.header, ...table.rows].map((cells, row) =>
    TableRow.create(
      table.header.map((_, col) =>
        makeCell(cells[col] ?? '', row === 0 && headerRow, table.align[col], table.align[col] !== previousAlign[col]),
      ),
    ),
  );
  return (previous?.tag ?? Table).create(rows);
};
