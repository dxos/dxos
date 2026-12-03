//
// Copyright 2026 DXOS.org
//

import React, {
  type KeyboardEvent,
  type PropsWithChildren,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { createContext } from '@dxos/react-hooks';
import { GridEditor } from '@dxos/react-ui-grid-layout';
import { type GridCell } from '@dxos/react-ui-grid-layout/model';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import type * as Theme from '@dxos/react-ui/Theme';
import type * as Util from '@dxos/react-ui/Util';
import {
  type MarkdownTable,
  type TableAlign,
  getTableCell,
  insertTableColumn,
  insertTableRow,
  moveTableColumn,
  moveTableRow,
  removeTableColumn,
  removeTableRow,
  setTableCell,
  setTableColumnAlign,
  tableRowCount,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { translationKey } from '#translations';

import {
  TABLE_HEADER_ROLE,
  type TablePosition,
  tableCellId,
  tableCellPosition,
  tableShape,
  tableToGrid,
} from './table-grid.ts';

/** Makes the table an edit leaves from the table as it stands. */
type TableEdit = (table: MarkdownTable) => MarkdownTable;

type TableEditorContextValue = {
  table: MarkdownTable;
  /** Writes back what `edit` makes of the table; nothing where it leaves the table as it is. */
  onEdit: (edit: TableEdit) => void;
  /** Leaves the table for whatever is around it. */
  onLeave?: () => void;
};

const [TableEditorProvider, useTableEditorContext] = createContext<TableEditorContextValue>('TableEditor');

/** A grid's own editing is all of it more than a table's markdown can hold: sizes, spans, nesting, a cell's own alignment. */
const OMITTED: readonly GridEditor.Part[] = ['tracks', 'cells', 'nesting', 'alignment', 'history'];

const label = (key: string): Theme.Label => [key, { ns: translationKey }];

const selectCell = (position: TablePosition): GridEditor.Selection => ({
  ...GridEditor.NO_SELECTION,
  cells: [tableCellId(position)],
});

/** The row and the column the selection names: those of a selected cell, else a selected track. */
const targetOf = ({ cells, cols, rows }: GridEditor.Selection): Partial<TablePosition> => {
  const cell = cells.length > 0 ? tableCellPosition(cells[cells.length - 1]) : undefined;
  return { row: cell?.row ?? rows[0], col: cell?.col ?? cols[0] };
};

//
// Root
//

type TableEditorRootProps = PropsWithChildren<{
  value: MarkdownTable;
  onChange: (table: MarkdownTable) => void;
  /** Called when Escape is pressed in a cell. */
  onLeave?: () => void;
}>;

/**
 * Edits a markdown table: the text of its cells, its rows and columns, and how each column is aligned. It is drawn
 * by the grid editor over a grid made from the table, with every part of that editor a table cannot hold left out,
 * so each edit is an edit of the table and the grid is only how it is shown.
 */
const TableEditorRoot = ({ children, value, onChange, onLeave }: TableEditorRootProps) => {
  const shape = tableShape(value);
  // The grid says nothing of the text, so it is the same grid while only text changes.
  const grid = useMemo(() => tableToGrid(value), [shape]);

  // Edits read through a ref so two in one tick, a cell's text and then a new row, build on each other.
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  const handleEdit = useCallback(
    (edit: TableEdit) => {
      const next = edit(latest.current);
      if (next !== latest.current) {
        latest.current = next;
        onChange(next);
      }
    },
    [onChange],
  );

  return (
    <TableEditorProvider table={value} onEdit={handleEdit} onLeave={onLeave}>
      <GridEditor.Root value={grid} omit={OMITTED} fitted>
        {children}
      </GridEditor.Root>
    </TableEditorProvider>
  );
};

//
// Toolbar
//

const ALIGNMENTS: readonly (TableAlign | undefined)[] = [undefined, 'left', 'center', 'right'];

type TableEditorToolbarProps = Util.ThemedClassName<{
  /** A host's own actions, after the table's. */
  actions?: GridEditor.MenuExtension;
}>;

/** The edits of the row and the column the selection names: a selected cell's, or those a ruler selected. */
const TableEditorToolbar = ({ classNames, actions }: TableEditorToolbarProps) => {
  const { table, onEdit } = useTableEditorContext('TableEditor.Toolbar');
  const { selection, onSelect } = GridEditor.useGridEditor('TableEditor.Toolbar');
  const { row, col } = targetOf(selection);
  const [rows, cols] = [tableRowCount(table), table.header.length];
  const align = col === undefined ? undefined : table.align[col];

  const tableActions = useCallback<GridEditor.MenuExtension>(
    (menu) => {
      /** Writes the edit, and has the selection follow the row or the column it moved. */
      const edit = (change: TableEdit, to: Partial<TablePosition>) => {
        onEdit(change);
        const [nextRow, nextCol] = [to.row ?? row, to.col ?? col];
        onSelect(
          nextRow !== undefined && nextCol !== undefined
            ? selectCell({ row: nextRow, col: nextCol })
            : nextCol !== undefined
              ? { ...GridEditor.NO_SELECTION, cols: [nextCol] }
              : nextRow !== undefined
                ? { ...GridEditor.NO_SELECTION, rows: [nextRow] }
                : GridEditor.NO_SELECTION,
        );
      };
      return menu
        .group(
          'column',
          {
            label: label('table.column.label'),
            icon: 'ph--columns--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: col === undefined,
            testId: 'table-editor.column',
          },
          (group) => {
            if (col === undefined) {
              return;
            }
            group
              .action(
                'column-insert-before',
                { label: label('table.column.insert-before.label'), testId: 'table-editor.column.insert-before' },
                () => edit((table) => insertTableColumn(table, col), { col }),
              )
              .action(
                'column-insert-after',
                { label: label('table.column.insert-after.label'), testId: 'table-editor.column.insert-after' },
                () => edit((table) => insertTableColumn(table, col + 1), { col: col + 1 }),
              )
              .action(
                'column-move-before',
                {
                  label: label('table.column.move-before.label'),
                  disabled: col === 0,
                  testId: 'table-editor.column.move-before',
                },
                () => edit((table) => moveTableColumn(table, col, col - 1), { col: col - 1 }),
              )
              .action(
                'column-move-after',
                {
                  label: label('table.column.move-after.label'),
                  disabled: col === cols - 1,
                  testId: 'table-editor.column.move-after',
                },
                () => edit((table) => moveTableColumn(table, col, col + 1), { col: col + 1 }),
              )
              .action(
                'column-remove',
                {
                  label: label('table.column.remove.label'),
                  disabled: cols === 1,
                  testId: 'table-editor.column.remove',
                },
                () => edit((table) => removeTableColumn(table, col), { col: Math.min(col, cols - 2) }),
              );
          },
        )
        .group(
          'row',
          {
            label: label('table.row.label'),
            icon: 'ph--rows--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: row === undefined,
            testId: 'table-editor.row',
          },
          (group) => {
            if (row === undefined) {
              return;
            }
            group
              .action(
                'row-insert-before',
                { label: label('table.row.insert-before.label'), testId: 'table-editor.row.insert-before' },
                () => edit((table) => insertTableRow(table, row), { row }),
              )
              .action(
                'row-insert-after',
                { label: label('table.row.insert-after.label'), testId: 'table-editor.row.insert-after' },
                () => edit((table) => insertTableRow(table, row + 1), { row: row + 1 }),
              )
              .action(
                'row-move-before',
                {
                  label: label('table.row.move-before.label'),
                  disabled: row === 0,
                  testId: 'table-editor.row.move-before',
                },
                () => edit((table) => moveTableRow(table, row, row - 1), { row: row - 1 }),
              )
              .action(
                'row-move-after',
                {
                  label: label('table.row.move-after.label'),
                  disabled: row === rows - 1,
                  testId: 'table-editor.row.move-after',
                },
                () => edit((table) => moveTableRow(table, row, row + 1), { row: row + 1 }),
              )
              .action(
                'row-remove',
                { label: label('table.row.remove.label'), disabled: rows === 1, testId: 'table-editor.row.remove' },
                () => edit((table) => removeTableRow(table, row), { row: Math.min(row, rows - 2) }),
              );
          },
        )
        .group(
          'align',
          {
            label: label('table.align.label'),
            icon: 'ph--text-align-left--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: col === undefined,
            testId: 'table-editor.align',
          },
          (group) => {
            if (col === undefined) {
              return;
            }
            for (const value of ALIGNMENTS) {
              const name = value ?? 'none';
              group.action(
                `align-${name}`,
                {
                  label: label(`table.align.${name}.label`),
                  checked: align === value,
                  testId: `table-editor.align.${name}`,
                },
                () => edit((table) => setTableColumnAlign(table, col, value), {}),
              );
            }
          },
        );
    },
    [row, col, rows, cols, align, onEdit, onSelect],
  );

  return <GridEditor.Toolbar classNames={classNames} gridActions={tableActions} cellActions={actions} />;
};

//
// Content
//

const TEXT_ALIGN: Record<TableAlign, string> = { left: 'text-start', center: 'text-center', right: 'text-end' };

/** Marks the element the cells are found in, to move the focus from one to the next. */
const CONTENT_ATTRIBUTE = 'data-table-editor';

const CELL_ATTRIBUTE = 'data-table-cell';

/** Puts the focus in the cell at `position` of the table `from` is in, with its text selected as a key lands there. */
const focusCell = (from: Element, position: TablePosition) => {
  const cell = from
    .closest(`[${CONTENT_ATTRIBUTE}]`)
    ?.querySelector<HTMLInputElement>(`[${CELL_ATTRIBUTE}="${tableCellId(position)}"]`);
  cell?.focus();
  cell?.select();
};

/**
 * The cell an arrow key goes to. Up and down always leave the cell; left and right do once the caret has no text
 * left to cross that way, or the whole text is selected, as it is in a cell a key arrived at. At the table's edge a
 * cell with its whole text selected is its own target, so the key does not drop the selection the next key needs.
 * None with a modifier held, or while the text is being composed, which leaves the key to the text.
 */
const arrowTarget = (
  event: KeyboardEvent<HTMLInputElement>,
  { row, col }: TablePosition,
  rows: number,
  cols: number,
): TablePosition | undefined => {
  if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) {
    return undefined;
  }
  const { selectionStart, selectionEnd, value } = event.currentTarget;
  const all = value.length > 0 && selectionStart === 0 && selectionEnd === value.length;
  const stay = all ? { row, col } : undefined;
  switch (event.key) {
    case 'ArrowUp':
      return row > 0 ? { row: row - 1, col } : stay;
    case 'ArrowDown':
      return row + 1 < rows ? { row: row + 1, col } : stay;
    case 'ArrowLeft':
      return all || selectionEnd === 0 ? (col > 0 ? { row, col: col - 1 } : stay) : undefined;
    case 'ArrowRight':
      return all || selectionStart === value.length ? (col + 1 < cols ? { row, col: col + 1 } : stay) : undefined;
    default:
      return undefined;
  }
};

/**
 * One cell: its text, typed in place. What is typed is written when the cell is left, by a key or by the focus, so
 * a cell's edit is one change of the table and not one for each key.
 */
const TableEditorCell = ({ cell }: { cell: GridCell }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { table, onEdit, onLeave } = useTableEditorContext('TableEditor.Cell');
  const { onSelect } = GridEditor.useGridEditor('TableEditor.Cell');
  const { row, col } = cell;
  const value = getTableCell(table, row, col) ?? '';
  const align = table.align[col];
  const [rows, cols] = [tableRowCount(table), table.header.length];
  // What is typed and not yet written; none while the cell shows the table's own text.
  const [draft, setDraft] = useState<string>();
  const text = draft ?? value;
  // Read through a ref: Escape drops the text and moves the focus in one tick, and the blur must not write it.
  const pending = useRef<string | undefined>(undefined);
  const type = (text: string | undefined) => {
    pending.current = text;
    setDraft(text);
  };

  const commit = () => {
    const typed = pending.current;
    if (typed !== undefined) {
      type(undefined);
      onEdit((table) => setTableCell(table, row, col, typed));
    }
  };

  const handleFocus = () => {
    onSelect((selection) =>
      selection.cells.length === 1 && selection.cells[0] === cell.id ? selection : selectCell({ row, col }),
    );
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // A key typed in a cell is for its text: not for the grid, and not for the document the table is in.
    event.stopPropagation();
    const index = row * cols + col;
    switch (event.key) {
      case 'Tab': {
        event.preventDefault();
        commit();
        const next = index + (event.shiftKey ? -1 : 1);
        if (next >= 0 && next < rows * cols) {
          focusCell(event.currentTarget, { row: Math.floor(next / cols), col: next % cols });
        }
        break;
      }
      case 'Enter': {
        event.preventDefault();
        commit();
        if (row + 1 < rows) {
          focusCell(event.currentTarget, { row: row + 1, col });
        }
        break;
      }
      case 'ArrowUp':
      case 'ArrowDown':
      case 'ArrowLeft':
      case 'ArrowRight': {
        const target = arrowTarget(event, { row, col }, rows, cols);
        if (target) {
          event.preventDefault();
          if (target.row !== row || target.col !== col) {
            commit();
            focusCell(event.currentTarget, target);
          }
        }
        break;
      }
      case 'Escape': {
        event.preventDefault();
        type(undefined);
        if (onLeave) {
          onLeave();
        } else {
          event.currentTarget.blur();
        }
        break;
      }
    }
  };

  return (
    // The text is written twice: once unseen, which is what makes the column as wide as it, and once to be typed in.
    <div className='relative w-full'>
      <span aria-hidden className='invisible block min-w-12 px-3 py-1 whitespace-pre'>
        {text || ' '}
      </span>
      <Input.Root
        {...{ [CELL_ATTRIBUTE]: cell.id }}
        variant='subdued'
        aria-label={t('table.cell.label', { row: row + 1, column: col + 1 })}
        data-testid='table-editor.cell'
        data-align={align ?? 'none'}
        classNames={mx(
          // Over the unseen text, so the input's own width never sets the column's.
          'dx-cover size-full',
          align && TEXT_ALIGN[align],
          cell.role === TABLE_HEADER_ROLE && 'font-medium',
        )}
        value={text}
        onChange={(event) => type(event.target.value)}
        onFocus={handleFocus}
        onBlur={commit}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

type TableEditorContentProps = Util.ThemedClassName<{}>;

/** The table: a cell to type in on every crossing, and a ruler over the columns and beside the rows to select one. */
const TableEditorContent = ({ classNames }: TableEditorContentProps) => {
  const renderCell = useCallback<GridEditor.CellRenderer>((cell) => <TableEditorCell cell={cell} />, []);
  return (
    <GridEditor.Content
      {...{ [CONTENT_ATTRIBUTE]: true }}
      classNames={classNames}
      data-testid='table-editor.content'
      renderCell={renderCell}
    />
  );
};

export { TableEditorContent as Content, TableEditorRoot as Root, TableEditorToolbar as Toolbar };

export type {
  TableEditorContentProps as ContentProps,
  TableEditorRootProps as RootProps,
  TableEditorToolbarProps as ToolbarProps,
};
