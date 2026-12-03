//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, Prec } from '@codemirror/state';
import { type Command, Decoration, type EditorView, keymap } from '@codemirror/view';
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
import { type MarkdownTable, serializeTable } from './table-model.ts';
import { type TableRange, editableTable, getTableSource, tableEditing, tableSourceEffect } from './table.ts';

/** What a table's editor is given: the table as its markdown reads, and which table of the document it is. */
export type TableEditorWidgetProps = WidgetProps<{
  /** The table's place among the document's tables, which is how each edit finds it again. */
  index: number;
  table: MarkdownTable;
}>;

/** The side of a table the caret crosses: `top` and `bottom` by a key that moves a line, `start` and `end` along one. */
export type TableEdge = 'top' | 'bottom' | 'start' | 'end';

/** The caret crossing between the text and a table: by which edge, and how far across the page it was, in pixels. */
export type TableCrossing = { edge: TableEdge; x: number };

/** Puts the focus in the table drawn in `root` at the cell a crossing arrives at; false where it holds no cell. */
export type TableEnter = (root: HTMLElement, crossing: TableCrossing) => boolean;

const tableWidgetId = (index: number): string => `table-${index}`;

/** Where each table of a parse starts; kept by tree, since every table of a build asks. */
const tableStarts = new WeakMap<Tree, readonly TableRange[]>();

const tablesOf = (state: EditorState): readonly TableRange[] => {
  const tree = syntaxTree(state);
  const known = tableStarts.get(tree);
  if (known) {
    return known;
  }
  const ranges: TableRange[] = [];
  tree.iterate({
    enter: (node) => {
      if (node.name === 'Table') {
        ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  tableStarts.set(tree, ranges);
  return ranges;
};

/** The place of the document's table at `index`, as the document stands. */
export const getTableRange = (state: EditorState, index: number): TableRange | undefined => tablesOf(state)[index];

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
 * Writes `table` over the document's table at `index` as one change, which one undo takes back. Only the text that
 * differs is replaced, so nothing outside the table is touched and a peer's edit elsewhere in it survives.
 */
export const writeTable = (view: EditorView, index: number, table: MarkdownTable): boolean => {
  const range = getTableRange(view.state, index);
  if (!range) {
    return false;
  }
  const [current, next] = [view.state.sliceDoc(range.from, range.to), serializeTable(table)];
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

/** Shows the markdown of the document's table at `index` with the caret in it; moving the caret out draws it again. */
export const showTableSource = (view: EditorView, index: number): boolean => {
  const range = getTableRange(view.state, index);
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
 * Puts the focus back in the text, with the caret after the document's table at `index`. With a `crossing` the
 * caret goes on from the table as it would from a line of text: to the line over it or under it, as far across as
 * it was, or to the end of the line before it or the start of the line after. False where there is no such line.
 */
export const leaveTable = (view: EditorView, index: number, crossing?: TableCrossing): boolean => {
  const range = getTableRange(view.state, index);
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
    const index = forward
      ? tables.findIndex(({ from }) => from > main.head)
      : tables.findLastIndex(({ to }) => to < main.head);
    const range = tables[index];
    if (!range) {
      return false;
    }
    const { head } = vertical ? view.moveVertically(main, forward) : view.moveByChar(main, forward);
    const root = view.contentDOM.querySelector<HTMLElement>(`[${WIDGET_ROOT_ATTRIBUTE}="${tableWidgetId(index)}"]`);
    if (!root || (forward ? head < range.from : head > range.to)) {
      return false;
    }
    const edge: TableEdge = vertical ? (forward ? 'top' : 'bottom') : forward ? 'start' : 'end';
    return onEnter(root, { edge, x: view.coordsAtPos(main.head)?.left ?? 0 });
  };

const tableKeymap = (onEnter: TableEnter): Extension =>
  // Before the widgets' own arrows, which put the focus in the first stop of a block whichever way it is entered.
  Prec.highest(
    keymap.of([
      { key: 'ArrowDown', run: enterTable(onEnter, true, true) },
      { key: 'ArrowUp', run: enterTable(onEnter, false, true) },
      { key: 'ArrowRight', run: enterTable(onEnter, true, false) },
      { key: 'ArrowLeft', run: enterTable(onEnter, false, false) },
    ]),
  );

const createTableMatcher = (def: WidgetDef<TableEditorWidgetProps>): WidgetMatcher => ({
  nodes: ['Table'],
  match: (node, { state, notifier }) => {
    const table = state.readOnly ? undefined : editableTable(state, node);
    const source = getTableSource(state);
    if (!table || (source && source.from <= node.to && source.to >= node.from)) {
      return undefined;
    }
    const { from, to } = node;
    // The place among the tables is the id, so the widget, and the focus in it, outlive each edit of its own text.
    const index = tablesOf(state).findIndex((range) => range.from === from);
    const widget = createWidget({
      def,
      id: tableWidgetId(index),
      props: { _tag: 'table', range: { from, to }, index, table },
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
  widgetMatchersFacet.of(createTableMatcher({ block: true, keepAlive: true, Component })),
  tableEditing.of(true),
  onEnter ? tableKeymap(onEnter) : [],
];
