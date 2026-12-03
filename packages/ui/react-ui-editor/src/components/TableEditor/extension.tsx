//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import React, { type FocusEvent, type PointerEvent, useCallback, useRef } from 'react';

import { GridEditor } from '@dxos/react-ui-grid-layout';
import type * as Theme from '@dxos/react-ui/Theme';
import {
  type MarkdownTable,
  type TableCrossing,
  type TableEditorWidgetProps,
  leaveTable,
  showTableSource,
  tableEditorWidgets,
  writeTable,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import * as TableEditor from './TableEditor.tsx';

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

/** A menu a toolbar opens is drawn outside the table, and the focus in it has not left the table. */
const inMenu = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[role="menu"]') !== null;

type TableEditorFrameProps = {
  /** Whether the table starts the document, where nothing can be drawn above it. */
  first: boolean;
  /** The host's own toolbar actions. */
  actions: GridEditor.MenuExtension;
};

/** The table, which is all that takes space in the document: its toolbar and its handles lie over what is around it. */
const TableEditorFrame = ({ first, actions }: TableEditorFrameProps) => {
  const { onSelect } = GridEditor.useGridEditor('TableEditorFrame');
  const { select, forget } = TableEditor.usePointedCell();
  const frame = useRef<HTMLDivElement>(null);
  /** Whether the table is in use though the pointer is off its toolbar: it has the focus, or a menu of it is open. */
  const held = (target: EventTarget | null): boolean => {
    const element = frame.current;
    if (!element) {
      return false;
    }
    const { activeElement } = element.ownerDocument;
    return (
      element.contains(activeElement) ||
      inMenu(activeElement) ||
      inMenu(target) ||
      element.querySelector('[aria-expanded="true"]') !== null
    );
  };
  // A selection is what the toolbar acts on, so it goes when the focus leaves the table for the text around it.
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const { currentTarget, relatedTarget } = event;
    if (!currentTarget.contains(relatedTarget) && !inMenu(relatedTarget)) {
      onSelect(GridEditor.NO_SELECTION);
    }
  };
  // The cell selected for a pointer that came to the toolbar goes with the pointer, unless the table is in use.
  const handleBarLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (!held(event.relatedTarget)) {
      onSelect(GridEditor.NO_SELECTION);
    }
  };
  return (
    <div
      ref={frame}
      className='group relative w-fit max-w-full'
      data-testid='table-editor'
      onBlur={handleBlur}
      onPointerLeave={forget}
    >
      {/* Over the toolbar, whose padding lies under the columns' handles: a press there is the handle's. */}
      <TableEditor.Content classNames='relative z-20' />
      <div
        data-testid='table-editor.bar'
        className={mx(
          // Shown while the pointer or the focus is in the table. Its padding reaches the table under the columns'
          // handles, so the pointer on its way to the toolbar never leaves the table.
          'absolute start-0 z-10 w-max invisible',
          'group-hover:visible group-focus-within:visible has-[[aria-expanded=true]]:visible',
          // Nothing can be drawn above the start of the document, where it would be cut off.
          first ? 'top-full pt-1' : 'bottom-full pb-6',
        )}
        onPointerEnter={select}
        onPointerLeave={handleBarLeave}
      >
        <TableEditor.Toolbar classNames='border border-separator rounded-md bg-base-surface' actions={actions} />
      </div>
    </div>
  );
};

/** A table of the document as its editor, which writes each edit back over the table's own markdown. */
const TableEditorWidget = ({ view, index, table, range }: TableEditorWidgetProps) => {
  const handleChange = useCallback(
    (next: MarkdownTable) => {
      if (view) {
        writeTable(view, index, next);
      }
    },
    [view, index],
  );
  const handleLeave = useCallback<TableEditor.Leave>(
    (crossing?: TableCrossing) => (view ? leaveTable(view, index, crossing) : false),
    [view, index],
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
            showTableSource(view, index);
          }
        },
      ),
    [view, index],
  );

  return (
    <TableEditor.Root value={table} onChange={handleChange} onLeave={handleLeave}>
      <TableEditorFrame first={range.from === 0} actions={sourceAction} />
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
