//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import React, { useCallback, useEffect, useState } from 'react';

import { GridEditor } from '@dxos/react-ui-grid-layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import type * as Theme from '@dxos/react-ui/Theme';
import {
  type TableCrossing,
  type TableEdit,
  type TableEditorWidgetProps,
  editTable,
  isTableCreated,
  leaveTable,
  showTableSource,
  tableEditorWidgets,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import * as TableEditor from './TableEditor.tsx';

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

/**
 * Whether `target` is in a menu opened from inside `owner`. A menu is drawn outside what opened it and names it, so
 * the focus in a menu of the table has not left the table; a menu of anything else is no part of the table.
 */
const inMenuOf = (owner: Element, target: EventTarget | null): boolean => {
  const menu = target instanceof Element ? target.closest('[role="menu"]') : null;
  const opener = menu && owner.ownerDocument.getElementById(menu.getAttribute('aria-labelledby') ?? '');
  // A menu opened from an item of a menu is the table's where that menu is.
  return !!opener && (owner.contains(opener) || inMenuOf(owner, opener));
};

export type TableEditorFrameProps = {
  /** Whether the table starts the document, where nothing can be drawn above it. */
  first?: boolean;
  /** The host's own toolbar actions. */
  actions?: GridEditor.MenuExtension;
  /** Whether the table takes the focus as it is first drawn, in its first cell: one the user has just made. */
  enter?: boolean;
};

/**
 * Whether the table drawn in `frame` is in use: the focus is in it, or in a menu opened from it. The pointer over it
 * is no use of it. A selection is what the toolbar acts on, so it goes when the use ends.
 */
const useTableInUse = (frame: HTMLElement | null): boolean => {
  const { onSelect } = GridEditor.useGridEditor('TableEditorFrame');
  const [used, setUsed] = useState(false);
  useEffect(() => {
    if (!frame) {
      return;
    }
    const { ownerDocument } = frame;
    const window = ownerDocument.defaultView;
    const update = () => {
      const active = ownerDocument.activeElement;
      // A menu on its way open has taken the focus from its button and not yet given it to itself.
      const opening = active === ownerDocument.body && !!frame.querySelector('[aria-expanded="true"]');
      const next = frame.contains(active) || inMenuOf(frame, active) || opening;
      setUsed(next);
      if (!next) {
        onSelect(GridEditor.NO_SELECTION);
      }
    };
    let pending = 0;
    const handleFocus = (event: FocusEvent) => {
      window?.cancelAnimationFrame(pending);
      if (event.type === 'focusin') {
        update();
      } else {
        // A frame later: a closing menu gives the focus back by way of the body, and its button must still be there.
        pending = window?.requestAnimationFrame(update) ?? 0;
      }
    };
    ownerDocument.addEventListener('focusin', handleFocus);
    ownerDocument.addEventListener('focusout', handleFocus);
    return () => {
      window?.cancelAnimationFrame(pending);
      ownerDocument.removeEventListener('focusin', handleFocus);
      ownerDocument.removeEventListener('focusout', handleFocus);
    };
  }, [frame, onSelect]);
  return used;
};

/**
 * The table, which scrolls in its own box when it is larger than the document allows, with a band above and beside it
 * for its handles; its toolbar lies over what is around it.
 * Used inside a `TableEditor.Root` by any host that draws a table in a document.
 */
export const TableEditorFrame = ({ first = false, actions, enter = false }: TableEditorFrameProps) => {
  const toolbarKeys = TableEditor.useToolbarKeys();
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const used = useTableInUse(frame);
  useEffect(() => {
    if (frame && enter) {
      TableEditor.focusEdge(frame, { edge: 'start', x: 0 });
    }
  }, [frame, enter]);
  return (
    <div ref={setFrame} className='relative w-fit max-w-full' data-testid='table-editor'>
      {/*
        Over the toolbar, and its own scroller, so a table larger than the document scrolls in place; its padding is
        the band the tracks' handles are drawn in, which a scroller would otherwise cut off.
      */}
      <ScrollArea.Root
        orientation='all'
        // As wide as the table, which a query container cannot be.
        classNames='z-20 max-w-full max-h-[32rem] [container-type:normal]'
      >
        {/* The document's own scroll position is not this one, and the wheel goes on to it at the table's edge. */}
        <ScrollArea.Viewport asChild follow={false} classNames='max-w-full overscroll-auto pt-6 pe-6'>
          <TableEditor.Content />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
      <div
        data-testid='table-editor.bar'
        className={mx(
          // Shown only while the table is in use, and never for the pointer alone: it lies over the text around the
          // table, which may be what is being typed in.
          'absolute start-0 z-10 w-max',
          used ? 'visible' : 'invisible',
          // Nothing can be drawn above the start of the document, where it would be cut off.
          first ? 'top-full pt-1' : 'bottom-full pb-1',
        )}
        {...toolbarKeys}
      >
        {/* The same inset on every side, as the controls bring their own. */}
        <TableEditor.Toolbar classNames='p-1 border border-separator rounded-sm bg-base-surface' actions={actions} />
      </div>
    </div>
  );
};

/**
 * A table of the document as its editor. Each edit is made of the table as the document holds it when the edit is
 * written, and of this table by its name: never of the table drawn here, which a peer may have changed since.
 */
const TableEditorWidget = ({ view, tableId, table, range }: TableEditorWidgetProps) => {
  const handleEdit = useCallback(
    (edit: TableEdit) => {
      if (view) {
        editTable(view, tableId, edit);
      }
    },
    [view, tableId],
  );
  const handleLeave = useCallback<TableEditor.Leave>(
    (crossing?: TableCrossing) => (view ? leaveTable(view, tableId, crossing) : false),
    [view, tableId],
  );
  const sourceAction = useCallback<GridEditor.MenuExtension>(
    (menu) =>
      menu.separator('line').action(
        'source',
        {
          label: label('table.source.label'),
          icon: 'ph--code--regular',
          testId: 'table-editor.source',
        },
        () => {
          if (view) {
            showTableSource(view, tableId);
          }
        },
      ),
    [view, tableId],
  );

  // Read as the editor is first drawn: the caret that made the table is in markdown this editor hides.
  const [created] = useState(() => !!view && isTableCreated(view.state, tableId));

  return (
    <TableEditor.Root value={table} formatted onEdit={handleEdit} onLeave={handleLeave}>
      <TableEditorFrame first={range.from === 0} actions={sourceAction} enter={created} />
    </TableEditor.Root>
  );
};

/**
 * Draws each GFM table of a writable markdown document as a table editor, in place: cells to type in, a toolbar to
 * add, remove and move rows and columns and to align a column, and a way back to the table's markdown. Each edit is
 * one change of the document, over the table alone. The arrow keys carry the caret from the text into the table and
 * out again as they would across lines of text. A read-only document keeps the drawn table.
 * Needs `decorateMarkdown` (for its `table`) and a `widgetHost`, which mounts the editor.
 */
export const tableEditor = (): Extension => tableEditorWidgets(TableEditorWidget, { onEnter: TableEditor.focusEdge });
