//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import React, { type FocusEvent, type PropsWithChildren, useCallback } from 'react';

import { GridEditor } from '@dxos/react-ui-grid-layout';
import type * as Theme from '@dxos/react-ui/Theme';
import {
  type MarkdownTable,
  type TableEditorWidgetProps,
  leaveTable,
  showTableSource,
  tableEditorWidgets,
  writeTable,
} from '@dxos/ui-editor';

import { translationKey } from '#translations';

import * as TableEditor from './TableEditor.tsx';

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

/** A menu a toolbar opens is drawn outside the table, and the focus in it has not left the table. */
const inMenu = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[role="menu"]') !== null;

/** The table and its toolbar, which is shown while the pointer or the focus is in the table. */
const TableEditorFrame = ({ children }: PropsWithChildren) => {
  const { onSelect } = GridEditor.useGridEditor('TableEditorFrame');
  // A selection is what the toolbar acts on, so it goes when the focus leaves the table for the text around it.
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const { currentTarget, relatedTarget } = event;
    if (!currentTarget.contains(relatedTarget) && !inMenu(relatedTarget)) {
      onSelect(GridEditor.NO_SELECTION);
    }
  };
  return (
    <div className='group flex flex-col w-fit max-w-full' data-testid='table-editor' onBlur={handleBlur}>
      {children}
    </div>
  );
};

/** A table of the document as its editor, which writes each edit back over the table's own markdown. */
const TableEditorWidget = ({ view, index, table }: TableEditorWidgetProps) => {
  const handleChange = useCallback(
    (next: MarkdownTable) => {
      if (view) {
        writeTable(view, index, next);
      }
    },
    [view, index],
  );
  const handleLeave = useCallback(() => {
    if (view) {
      leaveTable(view, index);
    }
  }, [view, index]);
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
      <TableEditorFrame>
        <TableEditor.Toolbar
          classNames='invisible group-hover:visible group-focus-within:visible has-[[aria-expanded=true]]:visible'
          actions={sourceAction}
        />
        <TableEditor.Content />
      </TableEditorFrame>
    </TableEditor.Root>
  );
};

/**
 * Draws each GFM table of a writable markdown document as a table editor, in place: cells to type in, a toolbar to
 * add, remove and move rows and columns and to align a column, and a way back to the table's markdown. Each edit is
 * one change of the document, over the table alone. A read-only document keeps the drawn table.
 * Needs `decorateMarkdown` (for its `table`) and a `widgetHost`, which mounts the editor.
 */
export const tableEditor = (): Extension => tableEditorWidgets(TableEditorWidget);
