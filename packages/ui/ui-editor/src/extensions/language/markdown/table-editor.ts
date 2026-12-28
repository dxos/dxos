//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { EditorState, type Extension, Prec, StateField, Transaction } from '@codemirror/state';
import { type Command, Decoration, EditorView, keymap } from '@codemirror/view';
import { type Tree } from '@lezer/common';
import { type FunctionComponent } from 'react';

import {
  WIDGET_ROOT_ATTRIBUTE,
  type WidgetDef,
  type WidgetMatcher,
  type WidgetProps,
  createWidget,
  widgetMatchersFacet,
  widgetRebuildEffect,
  widgetsCore,
} from '../../widgets/index.ts';
import { type MarkdownTable, type TableEdit, serializeTable } from './table-model.ts';
import { type TableRange, editableTable, isTableSourceShown, tableEditing, tableSourceEffect } from './table.ts';

/** What a table's editor is given: the table as its markdown reads, and the name each edit finds it again by. */
export type TableEditorWidgetProps = WidgetProps<{
  /** Names this table for as long as it stands in the document, wherever edits around it move it. */
  tableId: number;
  table: MarkdownTable;
}>;

/** The side of a table the caret crosses: `top` and `bottom` by a key that moves a line, `start` and `end` along one. */
export type TableEdge = 'top' | 'bottom' | 'start' | 'end';

/** The caret crossing between the text and a table: by which edge, and how far across the page it was, in pixels. */
export type TableCrossing = { edge: TableEdge; x: number };

/** Puts the focus in the table drawn in `root` at the cell a crossing arrives at; false where it holds no cell. */
export type TableEnter = (root: HTMLElement, crossing: TableCrossing) => boolean;

const tableWidgetId = (tableId: number): string => `table-${tableId}`;

/** A table of the document: its place, and the name it keeps while edits move that place. */
type TrackedTable = TableRange & { id: number };

/**
 * The tables of one parse of the document, in order, and the name the next new table is given. `made` names the
 * table the user's own change has just made around the caret, until the caret or the document moves on.
 */
type TableTracking = { tree: Tree; next: number; tables: readonly TrackedTable[]; made?: number };

const tableRanges = (tree: Tree): TableRange[] => {
  const ranges: TableRange[] = [];
  tree.iterate({
    enter: (node) => {
      if (node.name === 'Table') {
        ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  return ranges;
};

/**
 * Names the tables of a parse. A table that holds text of a table `known` before keeps that table's name, each name
 * going to one table; any other is a new table and gets a name no table has had. A parse stops at a time budget, which
 * a loaded machine spends early: the tables it did not reach stay as they were `known`.
 */
const trackTables = (
  { doc }: EditorState,
  tree: Tree,
  known: readonly TrackedTable[],
  first: number,
): TableTracking => {
  const parsed = tree.length < doc.length ? tree.length : Infinity;
  const left = [...known];
  const tables: TrackedTable[] = [];
  let next = first;
  for (const range of tableRanges(tree)) {
    // The parse may have stopped within this table.
    if (range.to >= parsed) {
      break;
    }
    while (left.length > 0 && left[0].to <= range.from) {
      left.shift();
    }
    const same = left.length > 0 && left[0].from < range.to ? left.shift() : undefined;
    tables.push({ ...range, id: same?.id ?? next++ });
  }
  return { tree, next, tables: [...tables, ...left.filter(({ to }) => to >= parsed)] };
};

/** Where a table's text is after a change; none where the change took all of it away. */
const mapTable = ({ id, from, to }: TrackedTable, { changes }: Transaction): TrackedTable[] => {
  // Text put at either end of a table is not the table's, so that a table put right over this one is another.
  const range = { from: changes.mapPos(from, 1), to: changes.mapPos(to, -1) };
  return range.from < range.to ? [{ id, ...range }] : [];
};

/**
 * The tables of the document, each under a name it keeps through every change of the document. A table's place among
 * the tables is no name for it: a table a peer puts over it takes that place.
 */
const tableTracking = StateField.define<TableTracking>({
  create: (state) => trackTables(state, syntaxTree(state), [], 0),
  update: (value, tr) => {
    const tree = syntaxTree(tr.state);
    const parsed = tr.docChanged || tree !== value.tree;
    if (!parsed && !tr.selection) {
      return value;
    }
    const tables = value.tables.flatMap((table) => mapTable(table, tr));
    const next = parsed ? trackTables(tr.state, tree, tables, value.next) : value;
    const { main } = tr.state.selection;
    const around = ({ from, to }: TableRange) => main.empty && from < main.head && main.head < to;
    const made = (id: number | undefined) => next.tables.find((table) => table.id === id && around(table))?.id;
    if (!tr.docChanged) {
      // A caret put anywhere but in that table has left it, as the caret that opens the table's markdown has.
      return { ...next, made: tr.selection ? made(value.made) : value.made };
    }
    // A table a peer puts around the caret is not the user's to type in.
    const own = !tr.annotation(Transaction.remote);
    return {
      ...next,
      made: own ? next.tables.find((table) => table.id >= value.next && around(table))?.id : undefined,
    };
  },
});

const tablesOf = (state: EditorState): readonly TrackedTable[] => state.field(tableTracking, false)?.tables ?? [];

/** The place of the table named `tableId`, as the document stands; none once the table is gone from it. */
export const getTableRange = (state: EditorState, tableId: number): TableRange | undefined =>
  tablesOf(state).find(({ id }) => id === tableId);

/**
 * Whether the table named `tableId` is one the user's own change has just made around the caret, as inserting a
 * table does. The caret is then in markdown the table's editor hides, so the editor takes it as it is drawn.
 */
export const isTableCreated = (state: EditorState, tableId: number): boolean =>
  state.field(tableTracking, false)?.made === tableId;

/** The table over a range as its editor is given it; none where the document draws no editor for it. */
const drawnTable = (state: EditorState, range: TableRange): MarkdownTable | undefined =>
  state.readOnly || isTableSourceShown(state, range) ? undefined : editableTable(state, range);

/** The tables shown as markdown, by name. */
const shownTables = (state: EditorState): string =>
  tablesOf(state)
    .filter((table) => isTableSourceShown(state, table))
    .map(({ id }) => id)
    .join();

/** Draws the tables again when which of them are shown as markdown changes, as a change of the text alone does. */
const redrawShownTables = EditorView.updateListener.of((update) => {
  if (shownTables(update.startState) !== shownTables(update.state)) {
    queueMicrotask(() => update.view.dispatch({ effects: widgetRebuildEffect.of(null) }));
  }
});

/**
 * The table drawn as an editor right at the caret, on the side a key deletes towards: the one that ends at the
 * caret or at the end of the line before it, or the one that starts at the caret or at the start of the next line.
 */
const tableBeside = (state: EditorState, head: number, forward: boolean): TrackedTable | undefined =>
  tablesOf(state).find(
    (table) =>
      (forward ? table.from === head || table.from === head + 1 : table.to === head || table.to === head - 1) &&
      drawnTable(state, table) !== undefined,
  );

/**
 * A key that deletes from a caret beside a table deletes none of the table, nor the line break that keeps the text
 * out of it: the table is drawn as one block, of which the key would take a part that cannot be seen, or all of it.
 * A selection that covers the table is deleted with it, and the table's own editor removes what it is told to.
 */
const keepTables = EditorState.transactionFilter.of((tr) => {
  const forward = tr.isUserEvent('delete.forward');
  const { main } = tr.startState.selection;
  if (!tr.docChanged || !main.empty || !(forward || tr.isUserEvent('delete.backward'))) {
    return tr;
  }
  return tableBeside(tr.startState, main.head, forward) ? [] : tr;
});

const sharedPrefix = (a: string, b: string): number => {
  const limit = Math.min(a.length, b.length);
  let length = 0;
  while (length < limit && a[length] === b[length]) {
    length++;
  }
  return length;
};

const sharedSuffix = (a: string, b: string, limit: number): number => {
  let length = 0;
  while (length < limit && a[a.length - 1 - length] === b[b.length - 1 - length]) {
    length++;
  }
  return length;
};

/**
 * Makes `edit` of the table named `tableId` as the document holds it now, and writes what it makes as one change,
 * which one undo takes back. The edit is given the table read from the document at this moment and never one read
 * earlier, so what a peer changed in the table since it was drawn is kept; only the text that differs is replaced,
 * so nothing outside the table is touched. False, with nothing written, where the table is gone or no longer a
 * table an editor writes, and where the edit leaves it as it is.
 */
export const editTable = (view: EditorView, tableId: number, edit: TableEdit): boolean => {
  const range = getTableRange(view.state, tableId);
  const table = range && editableTable(view.state, range);
  if (!range || !table) {
    return false;
  }
  const edited = edit(table);
  if (edited === table) {
    return false;
  }
  const [current, next] = [view.state.sliceDoc(range.from, range.to), serializeTable(edited)];
  if (current === next) {
    return false;
  }
  const prefix = sharedPrefix(current, next);
  const suffix = sharedSuffix(current, next, Math.min(current.length, next.length) - prefix);
  view.dispatch({
    changes: {
      from: range.from + prefix,
      to: range.to - suffix,
      insert: next.slice(prefix, next.length - suffix),
    },
    userEvent: 'input.table',
  });
  return true;
};

/** Shows the markdown of the table named `tableId` with the caret in it; moving the caret out draws it again. */
export const showTableSource = (view: EditorView, tableId: number): boolean => {
  const range = getTableRange(view.state, tableId);
  if (!range) {
    return false;
  }
  view.dispatch({
    selection: { anchor: range.from },
    effects: [tableSourceEffect.of(range), widgetRebuildEffect.of(null)],
    scrollIntoView: true,
  });
  view.focus();
  return true;
};

/** The place in the line of `pos` nearest to `x` on the page, on the row of the line that faces the table. */
const placeInLine = (view: EditorView, pos: number, x: number, above: boolean): number => {
  const line = view.state.doc.lineAt(pos);
  const block = view.lineBlockAt(pos);
  // A wrapped line is several rows: the last of them is what lies over a table, and the first what lies under it.
  const y = view.documentTop + (above ? block.bottom - 2 : block.top + 2);
  return Math.min(line.to, Math.max(line.from, view.posAtCoords({ x, y }, false)));
};

/**
 * Puts the focus back in the text, with the caret after the table named `tableId`. With a `crossing` the
 * caret goes on from the table as it would from a line of text: to the line over it or under it, as far across as
 * it was, or to the end of the line before it or the start of the line after. False where there is no such line.
 */
export const leaveTable = (view: EditorView, tableId: number, crossing?: TableCrossing): boolean => {
  const range = getTableRange(view.state, tableId);
  if (!range) {
    return false;
  }
  const before = crossing?.edge === 'top' || crossing?.edge === 'start';
  if (crossing && (before ? range.from === 0 : range.to === view.state.doc.length)) {
    return false;
  }
  const anchor = !crossing
    ? range.to
    : crossing.edge === 'start'
      ? range.from - 1
      : crossing.edge === 'end'
        ? range.to + 1
        : placeInLine(view, before ? range.from - 1 : range.to + 1, crossing.x, before);
  view.dispatch({ selection: { anchor }, scrollIntoView: crossing !== undefined });
  view.focus();
  return true;
};

/**
 * Moves the caret from the text into the table its next step would cross: a table is skipped by the caret as one
 * step, so the step that would skip it goes to its nearest cell. Not with text selected, which a step extends.
 */
const enterTable =
  (onEnter: TableEnter, forward: boolean, vertical: boolean): Command =>
  (view) => {
    const { main } = view.state.selection;
    if (!main.empty) {
      return false;
    }
    const tables = tablesOf(view.state);
    const range = forward ? tables.find(({ from }) => from > main.head) : tables.findLast(({ to }) => to < main.head);
    if (!range) {
      return false;
    }
    const { head } = vertical ? view.moveVertically(main, forward) : view.moveByChar(main, forward);
    const root = view.contentDOM.querySelector<HTMLElement>(`[${WIDGET_ROOT_ATTRIBUTE}="${tableWidgetId(range.id)}"]`);
    if (!root || (forward ? head < range.from : head > range.to)) {
      return false;
    }
    const edge: TableEdge = vertical ? (forward ? 'top' : 'bottom') : forward ? 'start' : 'end';
    return onEnter(root, { edge, x: view.coordsAtPos(main.head)?.left ?? 0 });
  };

/**
 * A key that deletes towards a table right at the caret goes into the table instead, as the caret would: Backspace
 * to its last cell and Delete to its first, where the key then deletes what the user can see.
 */
const deleteIntoTable =
  (onEnter: TableEnter, forward: boolean): Command =>
  (view) => {
    const { main } = view.state.selection;
    const table = main.empty ? tableBeside(view.state, main.head, forward) : undefined;
    const root =
      table && view.contentDOM.querySelector<HTMLElement>(`[${WIDGET_ROOT_ATTRIBUTE}="${tableWidgetId(table.id)}"]`);
    if (!root) {
      return false;
    }
    onEnter(root, { edge: forward ? 'start' : 'end', x: view.coordsAtPos(main.head)?.left ?? 0 });
    return true;
  };

const tableKeymap = (onEnter: TableEnter): Extension =>
  // Before the widgets' own arrows, which put the focus in the first stop of a block whichever way it is entered.
  Prec.highest(
    keymap.of([
      { key: 'ArrowDown', run: enterTable(onEnter, true, true) },
      { key: 'ArrowUp', run: enterTable(onEnter, false, true) },
      { key: 'ArrowRight', run: enterTable(onEnter, true, false) },
      { key: 'ArrowLeft', run: enterTable(onEnter, false, false) },
      { key: 'Backspace', run: deleteIntoTable(onEnter, false), shift: deleteIntoTable(onEnter, false) },
      { key: 'Delete', run: deleteIntoTable(onEnter, true), shift: deleteIntoTable(onEnter, true) },
    ]),
  );

const createTableMatcher = (def: WidgetDef<TableEditorWidgetProps>): WidgetMatcher => ({
  nodes: ['Table'],
  match: (node, { state, notifier }) => {
    const table = drawnTable(state, node);
    if (!table) {
      return undefined;
    }
    const { from, to } = node;
    // The table's name is the id, so the widget, and the focus in it, outlive each edit of its own text and stay
    // with the table when another is put over it. None yet for a table read ahead of the parse the names are from.
    const tableId = tablesOf(state).find((range) => range.from === from)?.id;
    if (tableId === undefined) {
      return undefined;
    }
    const widget = createWidget({
      def,
      id: tableWidgetId(tableId),
      props: { _tag: 'table', range: { from, to }, tableId, table },
      notifier,
      signature: state.sliceDoc(from, to),
    });
    return widget && { from, to, decoration: Decoration.replace({ block: true, widget }) };
  },
});

export type TableEditorWidgetsOptions = {
  /** Given, an arrow key in the text that would step over a table goes into it instead. */
  onEnter?: TableEnter;
};

/**
 * Draws each table of a writable document as `Component`, a table editor, in place of the drawn table. A read-only
 * document, a table inside a quote or a list, and a table whose markdown is being shown keep what `table` draws.
 * Needs `table` (which `decorateMarkdown` includes) and a `widgetHost` to mount the component.
 */
export const tableEditorWidgets = (
  Component: FunctionComponent<TableEditorWidgetProps>,
  { onEnter }: TableEditorWidgetsOptions = {},
): Extension => [
  widgetsCore,
  tableTracking,
  keepTables,
  redrawShownTables,
  widgetMatchersFacet.of(createTableMatcher({ block: true, keepAlive: true, Component })),
  tableEditing.of(true),
  onEnter ? tableKeymap(onEnter) : [],
];
