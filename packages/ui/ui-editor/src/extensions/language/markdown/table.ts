//
// Copyright 2023 DXOS.org
//

import { syntaxTree } from '@codemirror/language';
import {
  EditorState,
  type Extension,
  Facet,
  type RangeSet,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Transaction,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { type SyntaxNodeRef } from '@lezer/common';

import { type RenderCallback } from '../../../types/index.ts';
import { widgetRebuildEffect } from '../../widgets/index.ts';
import { parseTableCell } from './table-cell.ts';
import { type MarkdownTable, type TableAlign, parseTable } from './table-model.ts';

// TODO(burdon): Snippet to create basic table.
//  https://codemirror.net/docs/ref/#autocomplete.snippet

export type TableOptions = {
  /**
   * Whether the host leaves a link undecorated; its text is then drawn with no link. Given the syntax node that holds
   * the link and its destination as the cell's markdown writes it, as the rest of the document's links are, and asked
   * again of the address the link opens where decoding makes that another.
   */
  skipLink?: (node: 'Link' | 'URL', url: string) => boolean;
  /** The host's own button for a link, drawn after it as in the rest of the document. */
  renderLinkButton?: RenderCallback<{ url: string }>;
};

/** A table's place in the document. */
export type TableRange = { from: number; to: number };

/**
 * Whether an editor's own widget draws the tables of a writable document. This extension then draws only what that
 * widget leaves: a table in a read-only document, one inside a quote or a list, and the source of one being shown.
 */
export const tableEditing = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

/**
 * Ranges whose markdown stays in view. A table over one is shown as its markdown, since a drawn table hides what is
 * drawn in its text, such as a change someone suggests.
 */
export const tableSourceRanges = Facet.define<readonly TableRange[], readonly TableRange[]>({
  combine: (values) => values.flat(),
  compare: (first, second) =>
    first.length === second.length &&
    first.every((range, index) => range.from === second[index].from && range.to === second[index].to),
});

const mapRange = ({ from, to }: TableRange, tr: Pick<Transaction, 'changes'>): TableRange => ({
  from: tr.changes.mapPos(from, -1),
  to: tr.changes.mapPos(to, 1),
});

/** Shows the markdown of the table over a range in place of the editor's widget; `null` draws it again. */
export const tableSourceEffect = StateEffect.define<TableRange | null>();

/** The table whose markdown is shown, which typing in it grows. */
const tableSourceField = StateField.define<TableRange | undefined>({
  create: () => undefined,
  update: (range, tr) =>
    tr.effects.reduce(
      (next, effect) => (effect.is(tableSourceEffect) ? (effect.value ?? undefined) : next),
      range && mapRange(range, tr),
    ),
});

/** The table whose markdown is shown in place of the editor's widget, if any. */
const getTableSource = (state: EditorState): TableRange | undefined => state.field(tableSourceField, false);

/** Draws the table again once the caret leaves its markdown, as leaving a table always has. */
const leaveTableSource = EditorState.transactionExtender.of((tr) => {
  const range = tr.startState.field(tableSourceField, false);
  if (!range || tr.effects.some((effect) => effect.is(tableSourceEffect))) {
    return null;
  }
  const { from, to } = mapRange(range, tr);
  const { head } = tr.newSelection.main;
  return head < from || head > to ? { effects: [tableSourceEffect.of(null), widgetRebuildEffect.of(null)] } : null;
});

/**
 * GFM tables.
 * https://github.github.com/gfm/#tables-extension
 */
export const table = (options: TableOptions = {}): Extension => [
  StateField.define<RangeSet<Decoration>>({
    create: (state) => update(state, options),
    update: (_: RangeSet<Decoration>, tr: Transaction) => update(tr.state, options),
    provide: (field) => EditorView.decorations.from(field),
  }),
  tableSourceField,
  leaveTableSource,
];

/** The nodes of a `Table` node that are its lines; a quote's mark on each line is its child too. */
const TABLE_LINES = ['TableHeader', 'TableDelimiter', 'TableRow'];

/**
 * The table a `Table` node holds, read row by row so a quote's or a list's prefix on each line is left out. The
 * rows are split from their text, since the GFM parser gives an empty cell no node.
 */
const readTable = (state: EditorState, table: SyntaxNodeRef): MarkdownTable | undefined => {
  const lines: string[] = [];
  for (let child = table.node.firstChild; child; child = child.nextSibling) {
    if (TABLE_LINES.includes(child.name)) {
      lines.push(state.sliceDoc(child.from, child.to));
    }
  }
  return parseTable(lines.join('\n'));
};

/**
 * The table over a range that an editor's widget can write back whole: one that starts its line, so the text of
 * the range is the table's markdown and nothing else.
 */
export const editableTable = (state: EditorState, { from, to }: TableRange): MarkdownTable | undefined =>
  state.doc.lineAt(from).from === from ? parseTable(state.sliceDoc(from, to)) : undefined;

const overlaps = (range: TableRange | undefined, from: number, to: number): boolean =>
  range !== undefined && range.from <= to && range.to >= from;

/** Whether the markdown of the table over a range is shown in place of what draws the table. */
export const isTableSourceShown = (state: EditorState, { from, to }: TableRange): boolean =>
  overlaps(getTableSource(state), from, to) ||
  state.facet(tableSourceRanges).some((range) => overlaps(range, from, to));

const update = (state: EditorState, options: TableOptions) => {
  const builder = new RangeSetBuilder<Decoration>();
  const cursor = state.selection.main.head;
  const editing = state.facet(tableEditing) && !state.readOnly;

  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'Table') {
        return;
      }
      const { from, to } = node;
      const table = readTable(state, node);
      if (table) {
        const claimed = editing && editableTable(state, node) !== undefined;
        const asSource =
          isTableSourceShown(state, node) || (!claimed && !state.readOnly && cursor >= from && cursor <= to);
        if (asSource) {
          builder.add(from, to, Decoration.mark({ class: 'cm-table-editor' }));
        } else if (!claimed) {
          builder.add(from, to, Decoration.replace({ block: true, widget: new TableWidget(table, options) }));
        }
      }
      return false;
    },
  });

  return builder.finish();
};

/** The links a read-only table follows; any other (e.g., `javascript:`) is only its text. */
const WEB_LINK = /^(https?:\/\/|mailto:)/i;

/** Renders cell text into el as its inline markdown formats it. */
const renderCellContent = (
  el: HTMLElement,
  text: string,
  { skipLink, renderLinkButton }: TableOptions,
  view: EditorView,
): void => {
  const runs = parseTableCell(text);
  for (const [index, { text: content, bold, italic, strike, code, url, source }] of runs.entries()) {
    const wrap = (tag: 'strong' | 'em' | 's' | 'code', parent: HTMLElement) =>
      parent.appendChild(document.createElement(tag));
    let parent = el;
    const node = source === undefined ? 'URL' : 'Link';
    if (url && WEB_LINK.test(url) && !skipLink?.(node, source ?? url) && !skipLink?.(node, url)) {
      const link = document.createElement('a');
      link.className = 'cm-link';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      parent = parent.appendChild(link);
      // A link whose text is formatted in part is several runs, and has one button.
      if (renderLinkButton && runs[index + 1]?.url !== url) {
        const button = el.appendChild(document.createElement('span'));
        renderLinkButton(button, { url }, view);
      }
    }
    parent = bold ? wrap('strong', parent) : parent;
    parent = italic ? wrap('em', parent) : parent;
    parent = strike ? wrap('s', parent) : parent;
    parent = code ? wrap('code', parent) : parent;
    parent.appendChild(document.createTextNode(content));
  }
};

const TEXT_ALIGN: Record<TableAlign, string> = { left: 'left', center: 'center', right: 'right' };

class TableWidget extends WidgetType {
  constructor(
    readonly _table: MarkdownTable,
    readonly _options: TableOptions,
  ) {
    super();
  }

  override eq(other: this) {
    return (
      this._options.skipLink === other._options.skipLink &&
      this._options.renderLinkButton === other._options.renderLinkButton &&
      JSON.stringify(this._table) === JSON.stringify(other._table)
    );
  }

  override ignoreEvent(e: Event): boolean {
    return !/^mouse/.test(e.type);
  }

  override toDOM(view: EditorView) {
    const div = document.createElement('div');
    const table = div.appendChild(document.createElement('table'));
    table.setAttribute('class', 'cm-table');
    const cell = (row: HTMLElement, tag: 'th' | 'td', className: string, text: string, col: number) => {
      const el = row.appendChild(document.createElement(tag));
      el.setAttribute('class', className);
      const align = this._table.align[col];
      if (align) {
        el.style.textAlign = TEXT_ALIGN[align];
      }
      renderCellContent(el, text, this._options, view);
    };

    const header = table.appendChild(document.createElement('thead'));
    const tr = header.appendChild(document.createElement('tr'));
    this._table.header.forEach((text, col) => cell(tr, 'th', 'cm-table-head', text, col));

    const body = table.appendChild(document.createElement('tbody'));
    this._table.rows.forEach((row) => {
      const tr = body.appendChild(document.createElement('tr'));
      // The header states the columns; what a row has past them is not drawn.
      this._table.header.forEach((_, col) => cell(tr, 'td', 'cm-table-cell', row[col] ?? '', col));
    });

    return div;
  }
}
