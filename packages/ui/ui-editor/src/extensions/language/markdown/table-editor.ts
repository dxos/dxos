//
// Copyright 2026 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension } from '@codemirror/state';
import { Decoration, type EditorView } from '@codemirror/view';
import { type Tree } from '@lezer/common';
import { type FunctionComponent } from 'react';

import {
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

/** Puts the caret after the document's table at `index`, and the focus back in the text. */
export const leaveTable = (view: EditorView, index: number): boolean => {
  const range = getTableRange(view.state, index);
  if (!range) {
    return false;
  }
  view.dispatch({ selection: { anchor: range.to } });
  view.focus();
  return true;
};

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
      id: `table-${index}`,
      props: { _tag: 'table', range: { from, to }, index, table },
      notifier,
      signature: state.sliceDoc(from, to),
    });
    return widget && { from, to, decoration: Decoration.replace({ block: true, widget }) };
  },
});

/**
 * Draws each table of a writable document as `Component`, a table editor, in place of the drawn table. A read-only
 * document, a table inside a quote or a list, and a table whose markdown is being shown keep what `table` draws.
 * Needs `table` (which `decorateMarkdown` includes) and a `widgetHost` to mount the component.
 */
export const tableEditorWidgets = (Component: FunctionComponent<TableEditorWidgetProps>): Extension => [
  widgetsCore,
  widgetMatchersFacet.of(createTableMatcher({ block: true, keepAlive: true, Component })),
  tableEditing.of(true),
];
