//
// Copyright 2026 DXOS.org
//

import React, {
  type ClipboardEvent,
  type Dispatch,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type PropsWithChildren,
  type RefObject,
  type SetStateAction,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { createContext } from '@dxos/react-hooks';
import { GridEditor } from '@dxos/react-ui-grid-layout';
import { type GridCell } from '@dxos/react-ui-grid-layout/model';
import { createMenuAction } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Input from '@dxos/react-ui/Input';
import type * as Theme from '@dxos/react-ui/Theme';
import * as Util from '@dxos/react-ui/Util';
import {
  type MarkdownTable,
  type TableAlign,
  type TableCrossing,
  type TableEdge,
  type TableEdit,
  followTableCell,
  getTableCell,
  insertTableColumn,
  insertTableRow,
  moveTableColumn,
  moveTableRow,
  parseTableCell,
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
  type TableRange,
  limitTableEdit,
  tableCellId,
  tableCellPosition,
  tableRange,
  tableRangeCells,
  tableRangeHead,
  tableRangeOf,
  tableRangePositions,
  tableShape,
  tableToGrid,
} from './table-grid.ts';

/**
 * Leaves the table for whatever is around it: by Escape, or with a `crossing` by an arrow key at the table's edge.
 * Gives whether it left, since there may be nothing past that edge.
 */
type TableEditorLeave = (crossing?: TableCrossing) => boolean;

/** A block of more than one cell, and the cell it grew from. */
type Block = { anchor: string; range: TableRange };

/** What is typed in a cell and not yet written, and the table as it read when the typing began. */
type Draft = { text: string; table: MarkdownTable };

/** A value as last drawn, which each cell reads its own part of, so a cell is drawn again only where that changed. */
type Store<T> = { get: () => T; subscribe: (listener: () => void) => () => void };

const useStore = <T,>(value: T): Store<T> => {
  const [store] = useState(() => {
    let current = value;
    const listeners = new Set<() => void>();
    return {
      get: () => current,
      set: (next: T) => {
        current = next;
        listeners.forEach((listener) => listener());
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  });
  // Before paint, so a cell never shows a value older than the one drawn around it.
  useLayoutEffect(() => store.set(value), [store, value]);
  return store;
};

type TableEditorContextValue = {
  table: MarkdownTable;
  store: Store<MarkdownTable>;
  /** A cell that is not drawn yet and takes the focus once it is: the first of a row a key has just added. */
  awaited: RefObject<TablePosition | undefined>;
  /** Ends the wait for the release of the press that is growing a block; none while no press is. */
  release: RefObject<AbortController | undefined>;
  /** Where the toolbar is drawn, which a key in a cell takes the focus to. */
  toolbar: RefObject<HTMLElement | null>;
  /** The cell that last had the focus, which the toolbar gives the focus back to. */
  focused: RefObject<HTMLInputElement | null>;
  /**
   * Makes `edit` of the table as its holder has it at that moment, which may be later than the table drawn here;
   * nothing is written where it leaves the table as it is.
   */
  onEdit: (edit: TableEdit) => void;
  /** Leaves the table for whatever is around it; false where nothing is there to leave for. */
  onLeave?: TableEditorLeave;
  /** Nothing is edited: the cells are read only and no row or column action is offered. */
  readOnly: boolean;
  /** Whether a row may be added, and a column: neither once the table has as many as its holder allows. */
  growRows: boolean;
  growColumns: boolean;
  /** Whether a cell's text is markdown, drawn formatted until the cell has the focus. */
  formatted: boolean;
};

const [TableEditorProvider, useTableEditorContext] = createContext<TableEditorContextValue>('TableEditor');

/**
 * What every cell shares, none of which changes as text is written or the selection moves: a cell is drawn again only
 * for its own text, alignment or block, so a large table is not drawn whole for each of them.
 */
type TableCellContextValue = Pick<
  TableEditorContextValue,
  'store' | 'awaited' | 'release' | 'toolbar' | 'focused' | 'onEdit' | 'onLeave' | 'readOnly' | 'growRows' | 'formatted'
> & {
  block: Store<Block | undefined>;
  onSelect: Dispatch<SetStateAction<GridEditor.Selection>>;
};

const [TableCellProvider, useTableCellContext] = createContext<TableCellContextValue>('TableEditor.Content');

const ignoreEdit = (_edit: TableEdit) => {};

/** A grid's own editing is all of it more than a table's markdown can hold: sizes, spans, nesting, a cell's own alignment. */
const OMITTED: readonly GridEditor.Part[] = ['tracks', 'cells', 'nesting', 'alignment', 'history'];

/** A label of this package; `count` picks the form for one or for several. */
const label = (key: string, count?: number): Theme.Label => [key, { ns: translationKey, count }];

/** The block of cells from `anchor` to `head` as a selection; one cell where they are the same. */
const selectRange = (anchor: TablePosition, head: TablePosition = anchor): GridEditor.Selection => ({
  ...GridEditor.NO_SELECTION,
  cells: tableRangeCells(tableRange(anchor, head)),
});

const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

/** The rows and the columns the selection names, in order: those its cells cover, else those a ruler selected. */
const targetOf = ({ cells, cols, rows }: GridEditor.Selection): { rows: number[]; cols: number[] } => {
  const range = tableRangeOf(cells);
  return range
    ? { rows: span(range.top, range.bottom), cols: span(range.left, range.right) }
    : {
        rows: rows.toSorted((first, second) => first - second),
        cols: cols.toSorted((first, second) => first - second),
      };
};

type Axis = 'rows' | 'cols';

/** The selection with its rows or its columns numbered anew, as an edit that moved them leaves it. */
const renumber = (selection: GridEditor.Selection, axis: Axis, to: (index: number) => number): GridEditor.Selection => {
  const cells = selection.cells.map((id) => {
    const position = tableCellPosition(id);
    if (!position) {
      return id;
    }
    return tableCellId(
      axis === 'rows' ? { ...position, row: to(position.row) } : { ...position, col: to(position.col) },
    );
  });
  return {
    cells: [...new Set(cells)],
    rows: axis === 'rows' ? [...new Set(selection.rows.map(to))] : selection.rows,
    cols: axis === 'cols' ? [...new Set(selection.cols.map(to))] : selection.cols,
  };
};

/** One edit made of the same step at each index, in the order given: later steps see what earlier ones left. */
const each =
  (indices: readonly number[], step: (table: MarkdownTable, index: number) => MarkdownTable): TableEdit =>
  (table) =>
    indices.reduce(step, table);

/** The text of a block as other tables take it: a tab between cells and a line for each row. */
const rangeText = (table: MarkdownTable, { top, bottom, left, right }: TableRange): string =>
  span(top, bottom)
    .map((row) =>
      span(left, right)
        .map((col) => getTableCell(table, row, col) ?? '')
        .join('\t'),
    )
    .join('\n');

//
// Root
//

type TableEditorRootProps = PropsWithChildren<{
  value: MarkdownTable;
  /**
   * Called with each edit, to be made of the table as its holder has it then: `value` is what was last drawn, and a
   * peer may have changed the table since, so an edit is never a table made from `value`.
   */
  onEdit: (edit: TableEdit) => void;
  /** Called when Escape is pressed in a cell, or an arrow key at the table's edge. */
  onLeave?: TableEditorLeave;
  /** Shows the table without letting it be edited. */
  readOnly?: boolean;
  /** The most rows, the header included, the table may be given here; none is added past it. */
  maxRows?: number;
  /** The most columns the table may be given here; none is added past it. */
  maxColumns?: number;
  /**
   * The cells' text is inline markdown: a cell is drawn as that formats it, and shows the markdown while it has the
   * focus. Without it the text is plain, and a mark in it is only a character.
   */
  formatted?: boolean;
}>;

/**
 * Edits a markdown table: the text of its cells, its rows and columns, and how each column is aligned. It is drawn
 * by the grid editor over a grid made from the table, with every part of that editor a table cannot hold left out,
 * so each edit is an edit of the table and the grid is only how it is shown.
 */
const TableEditorRoot = ({
  children,
  value,
  onEdit,
  onLeave,
  readOnly = false,
  maxRows = Infinity,
  maxColumns = Infinity,
  formatted = false,
}: TableEditorRootProps) => {
  const shape = tableShape(value);
  // The grid says nothing of the text, so it is the same grid while only text changes.
  const grid = useMemo(() => tableToGrid(value), [shape]);

  const store = useStore(value);
  const awaited = useRef<TablePosition | undefined>(undefined);
  const release = useRef<AbortController | undefined>(undefined);
  const toolbar = useRef<HTMLElement | null>(null);
  const focused = useRef<HTMLInputElement | null>(null);
  // A press still held when the table goes is never let go here.
  useEffect(() => () => release.current?.abort(), []);

  // The limits are checked against the table each edit is made of, since a peer may have grown it past what was drawn.
  const handleEdit = useCallback(
    (edit: TableEdit) => onEdit(limitTableEdit(edit, { maxRows, maxColumns })),
    [onEdit, maxRows, maxColumns],
  );

  return (
    <TableEditorProvider
      table={value}
      store={store}
      awaited={awaited}
      release={release}
      toolbar={toolbar}
      focused={focused}
      onEdit={readOnly ? ignoreEdit : handleEdit}
      onLeave={onLeave}
      readOnly={readOnly}
      growRows={!readOnly && tableRowCount(value) < maxRows}
      growColumns={!readOnly && value.header.length < maxColumns}
      formatted={formatted}
    >
      <GridEditor.Root value={grid} omit={OMITTED} fitted rulers='hover'>
        {children}
      </GridEditor.Root>
    </TableEditorProvider>
  );
};

//
// Toolbar
//

const ALIGNMENTS: readonly TableAlign[] = ['left', 'center', 'right'];

const ALIGN_ICON: Record<TableAlign, string> = {
  left: 'ph--text-align-left--regular',
  center: 'ph--text-align-center--regular',
  right: 'ph--text-align-right--regular',
};

/** One edit of whole columns or rows, as a toolbar's menu and a ruler's menu both list it. */
type TableAction = {
  id: string;
  properties: { label: Theme.Label; icon: string; testId: string };
  invoke: () => void;
};

/** A menu lists only what it will do: an edit that cannot be made of these columns or rows is left out. */
const offered = (actions: readonly (TableAction | false)[]): TableAction[] =>
  actions.filter((action): action is TableAction => action !== false);

/**
 * The edits of whole columns and whole rows, for the columns or the rows named: the toolbar names those of the
 * selection, a ruler the track it stands at. The selection follows what an edit moved.
 */
const useTableActions = () => {
  const { table, awaited, focused, onEdit, readOnly, growRows, growColumns } =
    useTableEditorContext('TableEditor.Actions');
  const { onSelect } = GridEditor.useGridEditor('TableEditor.Actions');
  const [rowCount, colCount] = [tableRowCount(table), table.header.length];

  return useMemo(() => {
    const edit = (change: TableEdit, axis?: Axis, to?: (index: number) => number) => {
      onEdit(change);
      if (axis && to) {
        onSelect((selection) => renumber(selection, axis, to));
      }
    };

    /** Inserts a track; its cell in the row or column of the last cell with the focus takes the focus once drawn. */
    const insert = (change: TableEdit, axis: Axis, index: number) => {
      const cell = focused.current;
      const id = cell?.isConnected ? cell.getAttribute(CELL_ATTRIBUTE) : undefined;
      const position = id ? tableCellPosition(id) : undefined;
      // The cell may name a row or column removed since it had the focus.
      const from = position && position.row < rowCount && position.col < colCount ? position : undefined;
      awaited.current = axis === 'rows' ? { row: index, col: from?.col ?? 0 } : { row: from?.row ?? 0, col: index };
      edit(change, axis, () => index);
    };

    const columnActions = (cols: readonly number[]): TableAction[] => {
      if (readOnly || cols.length === 0) {
        return [];
      }
      const [first, last] = [cols[0], cols[cols.length - 1]];
      return offered([
        growColumns && {
          id: 'column-insert-before',
          properties: {
            ...GridEditor.trackActionProperties('cols', 'insert-before'),
            testId: 'table-editor.column.insert-before',
          },
          invoke: () => insert((table) => insertTableColumn(table, first), 'cols', first),
        },
        growColumns && {
          id: 'column-insert-after',
          properties: {
            ...GridEditor.trackActionProperties('cols', 'insert-after'),
            testId: 'table-editor.column.insert-after',
          },
          invoke: () => insert((table) => insertTableColumn(table, last + 1), 'cols', last + 1),
        },
        first > 0 && {
          id: 'column-move-before',
          properties: {
            ...GridEditor.trackActionProperties('cols', 'move-before', cols.length),
            testId: 'table-editor.column.move-before',
          },
          invoke: () =>
            edit(
              each(cols, (table, col) => moveTableColumn(table, col, col - 1)),
              'cols',
              (col) => col - 1,
            ),
        },
        last < colCount - 1 && {
          id: 'column-move-after',
          properties: {
            ...GridEditor.trackActionProperties('cols', 'move-after', cols.length),
            testId: 'table-editor.column.move-after',
          },
          invoke: () =>
            edit(
              each(cols.toReversed(), (table, col) => moveTableColumn(table, col, col + 1)),
              'cols',
              (col) => col + 1,
            ),
        },
        cols.length < colCount && {
          id: 'column-remove',
          properties: {
            ...GridEditor.trackActionProperties('cols', 'remove', cols.length),
            testId: 'table-editor.column.remove',
          },
          invoke: () =>
            edit(
              each(cols.toReversed(), (table, col) => removeTableColumn(table, col)),
              'cols',
              () => Math.min(first, colCount - cols.length - 1),
            ),
        },
      ]);
    };

    const rowActions = (rows: readonly number[]): TableAction[] => {
      if (readOnly || rows.length === 0) {
        return [];
      }
      const [first, last] = [rows[0], rows[rows.length - 1]];
      // The header stays the header: no row goes over it, it does not move or go, and none moves into its place.
      const header = first === 0;
      return offered([
        !header &&
          growRows && {
            id: 'row-insert-before',
            properties: {
              ...GridEditor.trackActionProperties('rows', 'insert-before'),
              testId: 'table-editor.row.insert-before',
            },
            invoke: () => insert((table) => insertTableRow(table, first), 'rows', first),
          },
        growRows && {
          id: 'row-insert-after',
          properties: {
            ...GridEditor.trackActionProperties('rows', 'insert-after'),
            testId: 'table-editor.row.insert-after',
          },
          invoke: () => insert((table) => insertTableRow(table, last + 1), 'rows', last + 1),
        },
        first > 1 && {
          id: 'row-move-before',
          properties: {
            ...GridEditor.trackActionProperties('rows', 'move-before', rows.length),
            testId: 'table-editor.row.move-before',
          },
          invoke: () =>
            edit(
              each(rows, (table, row) => moveTableRow(table, row, row - 1)),
              'rows',
              (row) => row - 1,
            ),
        },
        !header &&
          last < rowCount - 1 && {
            id: 'row-move-after',
            properties: {
              ...GridEditor.trackActionProperties('rows', 'move-after', rows.length),
              testId: 'table-editor.row.move-after',
            },
            invoke: () =>
              edit(
                each(rows.toReversed(), (table, row) => moveTableRow(table, row, row + 1)),
                'rows',
                (row) => row + 1,
              ),
          },
        !header && {
          id: 'row-remove',
          properties: {
            ...GridEditor.trackActionProperties('rows', 'remove', rows.length),
            testId: 'table-editor.row.remove',
          },
          invoke: () =>
            edit(
              each(rows.toReversed(), (table, row) => removeTableRow(table, row)),
              'rows',
              () => Math.min(first, rowCount - rows.length - 1),
            ),
        },
      ]);
    };

    return { edit, columnActions, rowActions };
  }, [awaited, focused, onEdit, onSelect, readOnly, growRows, growColumns, rowCount, colCount]);
};

/** What takes the focus first in a toolbar: the one of its buttons the Tab key stops at, or else its first. */
const toolbarStop = (toolbar: HTMLElement): HTMLElement | undefined => {
  const buttons = [...toolbar.querySelectorAll<HTMLElement>('button:not(:disabled)')];
  return buttons.find((button) => button.tabIndex === 0) ?? buttons.at(0);
};

/**
 * For the element a host draws the toolbar in, which is where Alt+F10 in a cell puts the focus: the props that
 * name the element as that place, and that have Escape in it put the focus back in the cell it came from.
 */
const useToolbarKeys = () => {
  const { toolbar, focused } = useTableEditorContext('TableEditor.useToolbarKeys');
  const ref = useCallback(
    (element: HTMLElement | null) => {
      toolbar.current = element;
    },
    [toolbar],
  );
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const cell = focused.current;
      // A menu the toolbar opened is drawn elsewhere, and Escape in it closes the menu.
      const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
      if (event.key === 'Escape' && inside && cell?.isConnected) {
        event.preventDefault();
        event.stopPropagation();
        arrive(cell);
      }
    },
    [focused],
  );
  return { ref, onKeyDown };
};

type TableEditorToolbarProps = Util.ThemedClassName<{
  /** A host's own actions, after the table's. */
  actions?: GridEditor.MenuExtension;
}>;

/** The edits of the rows and the columns the selection names: those its cells cover, or those a ruler selected. */
const TableEditorToolbar = ({ classNames, actions }: TableEditorToolbarProps) => {
  const { table } = useTableEditorContext('TableEditor.Toolbar');
  const { selection } = GridEditor.useGridEditor('TableEditor.Toolbar');
  const { edit, columnActions, rowActions } = useTableActions();
  const target = useMemo(() => targetOf(selection), [selection]);
  const { align } = table;

  const tableActions = useCallback<GridEditor.MenuExtension>(
    (menu) => {
      const { rows, cols } = target;
      // The alignment every selected column has; none where they differ or none is stated.
      const aligned = ALIGNMENTS.find((value) => cols.length > 0 && cols.every((col) => align[col] === value));
      return menu
        .group(
          'column',
          {
            label: label('table.column.label'),
            icon: 'ph--columns--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: cols.length === 0,
            testId: 'table-editor.column',
          },
          (group) => {
            for (const { id, properties, invoke } of columnActions(cols)) {
              group.action(id, properties, invoke);
            }
          },
        )
        .group(
          'row',
          {
            label: label('table.row.label'),
            icon: 'ph--rows--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            disabled: rows.length === 0,
            testId: 'table-editor.row',
          },
          (group) => {
            for (const { id, properties, invoke } of rowActions(rows)) {
              group.action(id, properties, invoke);
            }
          },
        )
        .separator('line')
        .group(
          'align',
          {
            label: label('table.align.label'),
            iconOnly: true,
            variant: 'toggleGroup',
            selectCardinality: 'single',
            value: aligned ? `align-${aligned}` : '',
          },
          (group) => {
            for (const value of ALIGNMENTS) {
              group.action(
                `align-${value}`,
                {
                  label: label(`table.align.${value}.label`),
                  icon: ALIGN_ICON[value],
                  checked: aligned === value,
                  disabled: cols.length === 0,
                  testId: `table-editor.align.${value}`,
                },
                // Pressed again, the alignment in force is taken off: a column need not state one.
                () =>
                  edit(
                    each(cols, (table, col) => setTableColumnAlign(table, col, aligned === value ? undefined : value)),
                  ),
              );
            }
          },
        );
    },
    [target, align, edit, columnActions, rowActions],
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

/** The key code a browser gives every key pressed while an input method composes text, whatever the key is. */
const COMPOSING = 229;

/** Puts the caret after a cell's text with none of it selected. */
const collapse = (cell: HTMLInputElement) => cell.setSelectionRange(cell.value.length, cell.value.length);

/** Puts the focus in a cell with the caret after its text, as a key lands there. */
const arrive = (cell: HTMLInputElement) => {
  cell.focus();
  collapse(cell);
};

/** Puts the focus in the cell at `position` of the table `from` is in. */
const focusCell = (from: Element, position: TablePosition) => {
  const cell = from
    .closest(`[${CONTENT_ATTRIBUTE}]`)
    ?.querySelector<HTMLInputElement>(`[${CELL_ATTRIBUTE}="${tableCellId(position)}"]`);
  if (cell) {
    arrive(cell);
  }
};

/** The place of the cell with the focus in the table `from` is in; none while the focus is elsewhere. */
const focusedCell = (from: Element): TablePosition | undefined => {
  const active = from.ownerDocument.activeElement;
  const selector = `[${CONTENT_ATTRIBUTE}]`;
  const id = active && active.closest(selector) === from.closest(selector) ? active.getAttribute(CELL_ATTRIBUTE) : null;
  return id ? tableCellPosition(id) : undefined;
};

/** The cell with the focus goes on to another cell, or out of the table by one of its edges. */
type ArrowTarget = { cell: TablePosition } | { edge: TableEdge };

/** Whether an input's whole text is selected, which gives left and right no text to cross. */
const allSelected = ({ selectionStart, selectionEnd, value }: HTMLInputElement): boolean =>
  value.length > 0 && selectionStart === 0 && selectionEnd === value.length;

/**
 * Where an arrow key goes from `from`. Up and down always leave the cell; left and right do once the caret has no
 * text left to cross that way, or with `all` of the text given up to the table, and go on in reading order: from the end of a row
 * to the start of the next. The caret arrives after a cell's text, so right goes straight on and left crosses it.
 * Past the first or the last cell, or over the top or the bottom, is out of the table.
 * A block of cells is `bounded` by the table: the target at an edge is then `from` itself where `all` holds, so the
 * key does not drop the selection the next key needs. None with a modifier other than Shift held, or while the text
 * is being composed, which leaves the key to the text.
 */
const arrowTarget = (
  event: KeyboardEvent<HTMLInputElement>,
  from: TablePosition,
  rows: number,
  cols: number,
  all: boolean,
  bounded: boolean,
): ArrowTarget | undefined => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) {
    return undefined;
  }
  const { row, col } = from;
  const { selectionStart, selectionEnd, value } = event.currentTarget;
  const out = (edge: TableEdge): ArrowTarget | undefined => (!bounded ? { edge } : all ? { cell: from } : undefined);
  switch (event.key) {
    case 'ArrowUp':
      return row > 0 ? { cell: { row: row - 1, col } } : out('top');
    case 'ArrowDown':
      return row + 1 < rows ? { cell: { row: row + 1, col } } : out('bottom');
    case 'ArrowLeft':
      if (!all && selectionEnd !== 0) {
        return undefined;
      }
      return col > 0
        ? { cell: { row, col: col - 1 } }
        : bounded || row === 0
          ? out('start')
          : { cell: { row: row - 1, col: cols - 1 } };
    case 'ArrowRight':
      if (!all && selectionStart !== value.length) {
        return undefined;
      }
      return col + 1 < cols
        ? { cell: { row, col: col + 1 } }
        : bounded || row + 1 === rows
          ? out('end')
          : { cell: { row: row + 1, col: 0 } };
    default:
      return undefined;
  }
};

/**
 * Puts the focus in the cell of the table drawn in `root` that a caret arrives at from outside it: the first or the
 * last cell along the line, or the cell of the top or the bottom row that lies under or over where the caret was.
 * False where `root` holds no table.
 */
const focusEdge = (root: Element, { edge, x }: TableCrossing): boolean => {
  const cells = [...root.querySelectorAll<HTMLInputElement>(`[${CONTENT_ATTRIBUTE}] [${CELL_ATTRIBUTE}]`)];
  const placed = cells.flatMap((cell) => {
    const position = tableCellPosition(cell.getAttribute(CELL_ATTRIBUTE) ?? '');
    return position ? [{ cell, ...position }] : [];
  });
  const last = Math.max(...placed.map(({ row }) => row));
  const across = (cell: HTMLInputElement) => {
    const { left, right } = cell.getBoundingClientRect();
    return Math.max(left - x, x - right, 0);
  };
  const row = placed.filter(({ row }) => row === (edge === 'top' || edge === 'start' ? 0 : last));
  const target =
    edge === 'start'
      ? row.at(0)
      : edge === 'end'
        ? row.at(-1)
        : row.toSorted((first, second) => across(first.cell) - across(second.cell)).at(0);
  if (!target) {
    return false;
  }
  arrive(target.cell);
  return true;
};

/**
 * One cell: its text, typed in place. What is typed is written when the cell is left, by a key or by the focus, so
 * a cell's edit is one change of the table and not one for each key. The cell with the focus is also where a block
 * of cells grows from: by an arrow with Shift, a press with Shift on another cell, or a press dragged across cells.
 */
const TableEditorCell = memo(function TableEditorCell({ cell }: { cell: GridCell }) {
  const { t } = Hooks.useTranslation(translationKey);
  const { store, block, awaited, release, toolbar, focused, onEdit, onLeave, readOnly, growRows, formatted, onSelect } =
    useTableCellContext('TableEditor.Cell');
  const { row, col } = cell;
  // The block of more than one cell that grew from this cell; none while this cell is not where one started.
  const range = useSyncExternalStore(block.subscribe, () => {
    const held = block.get();
    return held?.anchor === cell.id ? held.range : undefined;
  });
  const value = useSyncExternalStore(store.subscribe, () => getTableCell(store.get(), row, col) ?? '');
  const align = useSyncExternalStore(store.subscribe, () => store.get().align[col]);
  const rows = useSyncExternalStore(store.subscribe, () => tableRowCount(store.get()));
  const cols = useSyncExternalStore(store.subscribe, () => store.get().header.length);
  // What is typed and not yet written; none while the cell shows the table's own text.
  const [draft, setDraft] = useState<string>();
  const text = draft ?? value;
  const runs = useMemo(() => (formatted ? parseTableCell(text) : []), [formatted, text]);
  // Text that no markdown formats is drawn by the input itself.
  const drawn = runs.some((run) => run.text !== text || Object.keys(run).length > 1);
  // Read through a ref: Escape drops the text and moves the focus in one tick, and the blur must not write it.
  const pending = useRef<Draft | undefined>(undefined);
  // Whether the arrows are the table's and not the text's: so once a key has grown a block from this cell, and
  // still where the block is back to this one cell, until the cell is typed in, pressed or left.
  const blocking = useRef(false);
  const type = (text: string | undefined) => {
    // The table is kept as it read when the typing began: a peer may move or change the cell's row before it ends.
    pending.current = text === undefined ? undefined : { text, table: pending.current?.table ?? store.get() };
    setDraft(text);
  };

  // Text typed before the table became read only cannot be written, so the cell shows the table's own again.
  useEffect(() => {
    if (readOnly) {
      pending.current = undefined;
      setDraft(undefined);
    }
  }, [readOnly]);

  // The cell an edit added its row or column for is drawn after the edit, so it takes the focus here; a track
  // inserted before this cell's keeps this cell's place in the grid, so the table's shape is watched as well.
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (awaited.current?.row === row && awaited.current.col === col && input.current) {
      awaited.current = undefined;
      arrive(input.current);
    }
  }, [awaited, row, col, rows, cols]);

  /** Takes what is typed out of the cell, as the edit that writes it; none where nothing is typed. */
  const take = (): TableEdit | undefined => {
    const typed = pending.current;
    if (typed === undefined) {
      return undefined;
    }
    type(undefined);
    // Written to the cell it was typed in, wherever that now stands; dropped where its row or column is gone.
    return (table) => {
      const at = followTableCell(typed.table, table, row, col);
      return at === undefined ? table : setTableCell(table, at.row, at.col, typed.text);
    };
  };

  const commit = () => {
    const edit = take();
    if (edit) {
      onEdit(edit);
    }
  };

  /** Selects this cell alone, unless it already is the whole selection. */
  const selectOnly = () => {
    onSelect((selection) =>
      selection.cells.length === 1 && selection.cells[0] === cell.id ? selection : selectRange({ row, col }),
    );
  };

  const handleFocus = (event: FocusEvent<HTMLInputElement>) => {
    focused.current = event.currentTarget;
    // A block that grew from this cell stays as the focus comes back to it.
    onSelect((selection) => (selection.cells[0] === cell.id ? selection : selectRange({ row, col })));
  };

  const handleMouseDown = (event: MouseEvent<HTMLInputElement>) => {
    if (event.button !== 0) {
      return;
    }
    const anchor = event.shiftKey ? focusedCell(event.currentTarget) : undefined;
    if (anchor && (anchor.row !== row || anchor.col !== col)) {
      // The press is not this cell's: the focus, and so the keys, stay with the cell the block grows from.
      event.preventDefault();
      onSelect(selectRange(anchor, { row, col }));
      focusCell(event.currentTarget, anchor);
    } else {
      blocking.current = false;
      selectOnly();
    }
  };

  const handlePointerEnter = (event: PointerEvent<HTMLDivElement>) => {
    // A press carried here from the cell with the focus grows a block from that cell.
    const anchor = event.buttons === 1 ? focusedCell(event.currentTarget) : undefined;
    if (!anchor) {
      return;
    }
    onSelect(selectRange(anchor, { row, col }));
    const { ownerDocument } = event.currentTarget;
    const { activeElement } = ownerDocument;
    const { pointerId } = event;
    // One wait for each press, however many cells it crosses.
    if ((anchor.row !== row || anchor.col !== col) && activeElement instanceof HTMLInputElement && !release.current) {
      const waiting = new AbortController();
      release.current = waiting;
      const handleEnd = (end: globalThis.PointerEvent) => {
        // Another pointer's release is not the end of this press.
        if (end.pointerId !== pointerId) {
          return;
        }
        waiting.abort();
        release.current = undefined;
        // The press also selected part of that cell's text on its way out; released elsewhere, the block is what
        // is held, and no text of the cell it grew from. A press the browser calls off is no release.
        if (end.type === 'pointerup' && end.target !== activeElement) {
          collapse(activeElement);
        }
      };
      ownerDocument.addEventListener('pointerup', handleEnd, { signal: waiting.signal });
      ownerDocument.addEventListener('pointercancel', handleEnd, { signal: waiting.signal });
    }
  };

  const handleChange = (text: string) => {
    blocking.current = false;
    type(text);
    selectOnly();
  };

  const handleBlur = () => {
    blocking.current = false;
    const edit = take();
    if (edit) {
      // The focus also goes when a change of the document draws the table again, and a document takes no edit in
      // the middle of a change: the edit is made once whatever took the focus is done.
      queueMicrotask(() => onEdit(edit));
    }
  };

  const handleCopy = (event: ClipboardEvent<HTMLInputElement>) => {
    if (range) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', rangeText(store.get(), range));
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // A key typed in a cell is for its text: not for the grid, and not for the document the table is in.
    event.stopPropagation();
    // While text is being composed every key is the input method's: Enter there takes a candidate, and ends no edit.
    if (event.nativeEvent.isComposing || event.keyCode === COMPOSING) {
      return;
    }
    // Tab stays among the cells, so the toolbar has a key of its own; the selection is what it will act on.
    if (event.key === 'F10' && event.altKey) {
      const stop = toolbar.current && toolbarStop(toolbar.current);
      if (stop) {
        event.preventDefault();
        stop.focus();
      }
      return;
    }
    const index = row * cols + col;
    switch (event.key) {
      case 'Tab': {
        const next = index + (event.shiftKey ? -1 : 1);
        if ((readOnly && next < 0) || (next >= rows * cols && !growRows)) {
          // A table that cannot grow (read only, or as long as it may be) is left by Tab at its edge, as any control is.
          const { left } = event.currentTarget.getBoundingClientRect();
          if (onLeave?.({ edge: next < 0 ? 'top' : 'bottom', x: left })) {
            event.preventDefault();
          }
          break;
        }
        event.preventDefault();
        commit();
        if (next >= 0 && next < rows * cols) {
          focusCell(event.currentTarget, { row: Math.floor(next / cols), col: next % cols });
        } else if (next === rows * cols) {
          // Past the last cell the table goes on: a row is added and its first cell takes the focus.
          awaited.current = { row: rows, col: 0 };
          onEdit((table) => insertTableRow(table, rows));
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
        // With Shift the key moves the far corner of the block; without, the focus.
        const from = event.shiftKey && range ? tableRangeHead(range) : { row, col };
        const all = range !== undefined || blocking.current || allSelected(event.currentTarget);
        const target = arrowTarget(event, from, rows, cols, all, range !== undefined || event.shiftKey);
        if (!target) {
          break;
        }
        if ('edge' in target) {
          commit();
          const { left } = event.currentTarget.getBoundingClientRect();
          if (onLeave?.({ edge: target.edge, x: left })) {
            event.preventDefault();
          } else if (all) {
            // Nothing lies past this edge, and the key must not drop the selection the next key needs.
            event.preventDefault();
            selectOnly();
          }
          break;
        }
        event.preventDefault();
        if (event.shiftKey) {
          commit();
          onSelect(selectRange({ row, col }, target.cell));
          // A block is of cells: no text of the cell it grows from is shown as selected with it.
          blocking.current = true;
          collapse(event.currentTarget);
        } else if (target.cell.row !== row || target.cell.col !== col) {
          commit();
          focusCell(event.currentTarget, target.cell);
        } else {
          selectOnly();
        }
        break;
      }
      case 'Delete':
      case 'Backspace': {
        if (range) {
          event.preventDefault();
          type(undefined);
          const cleared = tableRangePositions(range);
          onEdit((table) => cleared.reduce((table, { row, col }) => setTableCell(table, row, col, ''), table));
        }
        break;
      }
      case 'Escape': {
        event.preventDefault();
        blocking.current = false;
        if (range) {
          selectOnly();
          break;
        }
        type(undefined);
        if (!onLeave?.()) {
          event.currentTarget.blur();
        }
        break;
      }
    }
  };

  return (
    // The text is written twice: once unseen, which is what makes the column as wide as it, and once to be typed in.
    // Markdown is also drawn as it is formatted, over the input until that has the focus; the column is as wide as
    // the wider of the two, so nothing moves under the pointer as the focus goes from one cell to the next.
    <div
      className={mx('group/table-cell relative grid w-full', cell.role === TABLE_HEADER_ROLE && 'bg-group-alt-surface')}
      onPointerEnter={handlePointerEnter}
    >
      <span aria-hidden className='invisible col-start-1 row-start-1 min-w-12 px-3 py-1 whitespace-pre'>
        {text || ' '}
      </span>
      <Input.Root
        {...{ [CELL_ATTRIBUTE]: cell.id }}
        ref={input}
        // Stated, since it is how an editor the table is drawn in finds where the focus goes in a block.
        tabIndex={0}
        variant='subdued'
        aria-label={t('table.cell.label', { row: row + 1, column: col + 1 })}
        data-testid='table-editor.cell'
        data-align={align ?? 'none'}
        classNames={mx(
          // Over the unseen text, so the input's own width never sets the column's.
          'dx-cover size-full',
          // The grid's frame marks the cell with the focus, so the input's own (rounded) ring would draw a second one.
          'rounded-none focus-visible:[box-shadow:none]',
          align && TEXT_ALIGN[align],
          cell.role === TABLE_HEADER_ROLE && 'font-medium',
          // A press dragged to another cell selects text here until it is let go, which is not shown.
          range && 'selection:bg-transparent',
          drawn && 'not-focus:text-transparent',
        )}
        value={text}
        readOnly={readOnly}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onMouseDown={handleMouseDown}
        // Selected text pressed and dragged would be carried off as text, where the press grows a block of cells.
        onDragStart={(event) => event.preventDefault()}
        onCopy={handleCopy}
        onKeyDown={handleKeyDown}
      />
      {drawn && (
        // A press goes through to the input, which also says the text to a screen reader.
        <span
          aria-hidden
          data-testid='table-editor.formatted'
          className={mx(
            // The input's own padding, so the text stays where it is as the focus comes and goes.
            'relative col-start-1 row-start-1 px-2 py-1 whitespace-pre pointer-events-none',
            'group-focus-within/table-cell:invisible',
            align && TEXT_ALIGN[align],
            cell.role === TABLE_HEADER_ROLE && 'font-medium',
          )}
        >
          {runs.map(({ text, bold, italic, strike, code, url }, index) => (
            <span
              key={index}
              className={mx(
                bold && 'font-bold',
                italic && 'italic',
                strike && 'line-through',
                code && 'font-mono text-(--color-cm-code-inline)',
                url && 'text-accent-text underline underline-offset-2',
              )}
            >
              {text}
            </span>
          ))}
        </span>
      )}
    </div>
  );
});

type TableEditorContentProps = {};

/**
 * The table: a cell to type in on every crossing, and a handle over the column and at the right of the row the
 * pointer is over, where a press selects it and opens its menu.
 */
const TableEditorContent = Util.composable<HTMLDivElement, TableEditorContentProps>((props, forwardedRef) => {
  const { store, awaited, release, toolbar, focused, onEdit, onLeave, readOnly, growRows, formatted } =
    useTableEditorContext('TableEditor.Content');
  const { selection, onSelect } = GridEditor.useGridEditor('TableEditor.Content');
  const { columnActions, rowActions } = useTableActions();
  const held = useMemo(() => {
    const range = selection.cells.length > 1 ? tableRangeOf(selection.cells) : undefined;
    return range ? { anchor: selection.cells[0], range } : undefined;
  }, [selection.cells]);
  const block = useStore(held);
  // The same however the table or the selection changes: each cell reads what it shows from the stores.
  const renderCell = useCallback<GridEditor.CellRenderer>((cell) => <TableEditorCell cell={cell} />, []);
  const trackActions = useCallback<GridEditor.TrackActions>(
    (axis, index) =>
      (axis === 'cols' ? columnActions([index]) : rowActions([index])).map(({ id, properties, invoke }) =>
        createMenuAction(id, invoke, properties),
      ),
    [columnActions, rowActions],
  );
  return (
    <TableCellProvider
      store={store}
      block={block}
      awaited={awaited}
      release={release}
      toolbar={toolbar}
      focused={focused}
      onEdit={onEdit}
      onLeave={onLeave}
      readOnly={readOnly}
      growRows={growRows}
      formatted={formatted}
      onSelect={onSelect}
    >
      <GridEditor.Content
        {...Util.composableProps(props)}
        {...{ [CONTENT_ATTRIBUTE]: true }}
        data-testid='table-editor.content'
        renderCell={renderCell}
        trackActions={trackActions}
        ref={forwardedRef}
      />
    </TableCellProvider>
  );
});

TableEditorContent.displayName = 'TableEditor.Content';

export {
  TableEditorContent as Content,
  TableEditorRoot as Root,
  TableEditorToolbar as Toolbar,
  focusEdge,
  useToolbarKeys,
};

export type {
  TableEditorContentProps as ContentProps,
  TableEditorLeave as Leave,
  TableEditorRootProps as RootProps,
  TableEditorToolbarProps as ToolbarProps,
};
