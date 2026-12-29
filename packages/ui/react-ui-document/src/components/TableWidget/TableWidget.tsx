//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Plot } from 'wordgard/doc';
import { Decoration, type Wordgard } from 'wordgard/editor';
import { type GardState } from 'wordgard/state';
import { Table } from 'wordgard/types';

import { TableEditor, TableEditorFrame } from '@dxos/react-ui-editor';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { type TableCrossing, type TableEdit } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import {
  type WidgetComponentProps,
  clearCreatedTable,
  getWidgetHost,
  isCreatedTable,
  reactWidget,
} from '../../extensions/index.ts';
import {
  MAX_GRID_COLUMNS,
  MAX_GRID_ROWS,
  diffDocs,
  fitsGrid,
  fromMarkdownTable,
  hasSpans,
  tableCells,
  toMarkdownTable,
} from '../../model/index.ts';

/** The table plot the widget draws in `doc`: the widget keeps its element while the table changes. */
const locate = (editor: Wordgard, dom: HTMLElement, doc: Plot.Doc) => {
  const pos = editor.nodeFromDOM(dom)?.pos;
  const node = pos === undefined ? undefined : doc.nodeAt(pos);
  return pos !== undefined && node instanceof Plot ? { pos, node } : undefined;
};

/**
 * The table as the editor holds it now. The element's position is the one last drawn, and a change not drawn yet
 * (e.g., a peer's) may have moved the table, so pending changes are drawn first; a detached element is left alone,
 * since it is being removed by a draw already under way.
 */
const locateCurrent = (editor: Wordgard, dom: HTMLElement) => {
  if (dom.isConnected) {
    editor.flush();
  }
  return locate(editor, dom, editor.state.doc);
};

/**
 * A table larger than the grid edits (`fitsGrid`), which belongs in a sheet: drawn as its own cells, with their spans,
 * and not edited.
 */
const PlainTable = ({ table }: { table: Plot }) => {
  const rows = useMemo(() => tableCells(table), [table]);
  return (
    <ScrollArea.Root
      orientation='all'
      // As wide as the table, which a query container cannot be.
      classNames='max-h-[32rem] max-w-full w-fit [container-type:normal] border border-separator'
    >
      <ScrollArea.Viewport follow={false} classNames='overscroll-auto' data-testid='document.plain-table'>
        {/* Wordgard's theme fixes every table to its editor's width and clips it, which would squeeze the columns and pin the header to the table. */}
        <table className='border-collapse table-auto! w-max! overflow-visible!'>
          {/* One body: a span may cross from the first row into the next, which a separate head would cut off. */}
          <tbody>
            {rows.map((row, top) => (
              <tr key={top}>
                {row.map(({ text, header, colSpan, rowSpan }, index) => {
                  const Cell = header ? 'th' : 'td';
                  return (
                    <Cell
                      key={index}
                      colSpan={colSpan}
                      rowSpan={rowSpan}
                      className={mx(
                        'border border-separator px-2 py-1 text-start align-top whitespace-nowrap',
                        header && 'bg-group-surface font-semibold',
                        top === 0 && 'sticky top-0',
                      )}
                    >
                      {text}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

/**
 * A table of the document drawn by the grid-based `TableEditor` of `@dxos/react-ui-editor`. Each edit is made of the
 * table as the document holds it when the edit is written, and dispatched as the smallest change to the document.
 */
const TableWidget = ({ editor, dom }: WidgetComponentProps<null>) => {
  const host = getWidgetHost(editor);
  // The document is read from the snapshot, which React Compiler sees change; a counter it never reads it would drop.
  const { doc, readOnly } = useSyncExternalStore(host.subscribeUpdates, () => editor.state);
  const located = useMemo(() => locate(editor, dom, doc), [editor, dom, doc]);
  const node = located?.node;
  const [created] = useState(() => (node && isCreatedTable(node) ? node : undefined));
  useEffect(() => {
    if (created) {
      clearCreatedTable(created);
    }
  }, [created]);
  const fits = useMemo(() => !node || fitsGrid(node), [node]);
  const table = useMemo(() => (node && fits ? toMarkdownTable(node) : undefined), [node, fits]);
  // The grid cannot write merged cells back, so a table with any is shown but not edited here.
  const spanning = useMemo(() => !!node && hasSpans(node), [node]);

  const handleEdit = useCallback(
    (edit: TableEdit) => {
      // The grid may still hold a cell typed in before the document became read only.
      if (editor.state.readOnly) {
        return;
      }
      const current = locateCurrent(editor, dom);
      if (!current || hasSpans(current.node) || !fitsGrid(current.node)) {
        return;
      }
      const next = fromMarkdownTable(edit(toMarkdownTable(current.node)), current.node);
      // An edit that grows the table past the grid (e.g., a paste) would leave it no longer edited here.
      if (!fitsGrid(next)) {
        return;
      }
      const { state } = editor.state.update({
        changes: { from: current.pos, to: current.pos + current.node.length, insert: [next] },
      });
      const change = diffDocs(editor.state.doc, state.doc);
      if (change) {
        editor.dispatch({ changes: change, userEvent: 'input' });
      }
    },
    [editor, dom],
  );

  const handleLeave = useCallback(
    (crossing?: TableCrossing) => {
      // A read-only document's text takes no focus: the key then does what it does outside the table.
      const current = editor.state.readOnly ? undefined : locateCurrent(editor, dom);
      if (!current) {
        return false;
      }
      const before = crossing?.edge === 'top' || crossing?.edge === 'start';
      editor.focus();
      editor.dispatch({ selection: { anchor: before ? current.pos : current.pos + current.node.length } });
      return true;
    },
    [editor, dom],
  );

  if (node && !fits) {
    return <PlainTable table={node} />;
  }
  if (!table) {
    return null;
  }

  return (
    <TableEditor.Root
      value={table}
      readOnly={readOnly || spanning}
      maxRows={MAX_GRID_ROWS + 1}
      maxColumns={MAX_GRID_COLUMNS}
      onEdit={handleEdit}
      onLeave={handleLeave}
    >
      <TableEditorFrame first={located?.pos === 0} enter={!!created} />
    </TableEditor.Root>
  );
};

// One widget for every table: it keeps its element (and the grid's state) as the table changes.
const tableWidget = reactWidget<null>(TableWidget, { eq: () => true });

/**
 * Draws each table of the document with the grid table editor: cells to type in, and a toolbar to add, remove, move
 * and align rows and columns. Cells hold plain text; formatting survives in cells whose text is not changed.
 * Needs the table schema (`createBasicExtensions({ tables: true })`) and a `DocumentEditor.View`, which mounts it.
 */
export const tableEditor = (): GardState.Extension => Decoration.Tag.shape(Table, tableWidget.of(null), { atom: true });
