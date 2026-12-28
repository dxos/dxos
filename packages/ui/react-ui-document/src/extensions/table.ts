//
// Copyright 2026 DXOS.org
//

import { Plot } from 'wordgard/doc';
import { type Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';
import { BlockCell, BlockHeaderCell, Cell, HeaderCell, Paragraph, Table, TableRow } from 'wordgard/types';

const COLUMNS = 3;

const ROWS = 3;

/** An empty table with a header row, of the cells the schema takes: they hold either text or blocks. */
export const createEmptyTable = ({ schema }: GardState): Plot => {
  const createCell = (header: boolean) =>
    schema.has(BlockCell)
      ? (header ? BlockHeaderCell : BlockCell).create([Paragraph.create([])])
      : (header ? HeaderCell : Cell).create([]);
  return Table.create(
    Array.from({ length: ROWS }, (_, row) =>
      TableRow.create(Array.from({ length: COLUMNS }, () => createCell(row === 0))),
    ),
  );
};

const created = new WeakSet<Plot>();

/** Whether this user just inserted the table, so the grid that draws it takes the focus. */
export const isCreatedTable = (table: Plot): boolean => created.has(table);

/** Forgets that a table was just inserted, so one drawn again (e.g., by a redo) leaves the focus alone. */
export const clearCreatedTable = (table: Plot) => {
  created.delete(table);
};

/**
 * Where a new table goes: after the block the selection ends in, at the top level (a whole list, not one of its
 * items), or in place of that block when it is an empty paragraph. The same rule as a markdown document's.
 */
export const tablePlacement = (state: GardState): { from: number; to: number } => {
  const { head } = state.sel;
  let from = 0;
  for (const node of state.doc.content) {
    const to = from + node.length;
    if (head.pos < to || to === state.doc.length) {
      const empty = node instanceof Plot && node.isTextblock && node.content.length === 0;
      return { from: empty ? from : to, to };
    }
    from = to;
  }
  return { from, to: from };
};

/** Inserts an empty table of three columns by three rows, the header among them. */
export const insertTable = (editor: Wordgard) => {
  const { state } = editor;
  if (state.readOnly || !state.schema.has(Table)) {
    return false;
  }
  const table = createEmptyTable(state);
  created.add(table);
  editor.focus();
  editor.dispatch({ changes: { ...tablePlacement(state), insert: [table] }, userEvent: 'insert.table' });
  return true;
};
