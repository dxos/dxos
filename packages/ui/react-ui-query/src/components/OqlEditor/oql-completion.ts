//
// Copyright 2026 DXOS.org
//

import {
  type CompletionContext,
  type CompletionResult,
  autocompletion,
  completionKeymap,
  completionStatus,
} from '@codemirror/autocomplete';
import { EditorSelection, type EditorState, type Extension, Prec } from '@codemirror/state';
import {
  type Command,
  Decoration,
  type DecorationSet,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
  keymap,
} from '@codemirror/view';
import * as Result from 'effect/Result';

import { OQL } from '@dxos/echo-query';

export type KeywordCompletion = {
  /** Where the word being typed starts; a completion replaces from here to the caret. */
  from: number;
  /** Keywords the grammar accepts here, in the letter case of the typed word, most likely first. */
  keywords: string[];
};

/** Clause order first, so `S` offers `SELECT` before `SET` and `SUM`. */
const BY_LIKELIHOOD = [
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'ORDER',
  'GROUP',
  'BY',
  'LIMIT',
  'OFFSET',
  ...OQL.KEYWORDS,
].filter((keyword, index, all) => all.indexOf(keyword) === index);

const WORD_CHARACTER = /[A-Za-z_]/;

const NODES_WITHOUT_KEYWORDS = new Set(['String', 'LineComment', 'BlockComment']);

/**
 * The keywords that can stand at `pos`, given the word typed up to it.
 */
export const completeKeyword = (text: string, pos: number): KeywordCompletion | undefined => {
  // Scanned back from the caret: an end-anchored pattern retries from every letter of a long word.
  let from = pos;
  while (from > 0 && WORD_CHARACTER.test(text[from - 1])) {
    from--;
  }
  const word = text.slice(from, pos);
  // A name after `.` or `/` is a property or a type, and a keyword does not continue into more letters.
  if (/[./$0-9]/.test(text[from - 1] ?? '') || /[A-Za-z0-9_]/.test(text[pos] ?? '')) {
    return undefined;
  }
  if (NODES_WITHOUT_KEYWORDS.has(OQL.editorParser.parse(text).resolveInner(pos, -1).name)) {
    return undefined;
  }

  const before = text.slice(0, from);
  // A string or comment still open at the caret has no closing token, so the tree does not show it.
  const open = OQL.parse(before);
  if (Result.isFailure(open) && open.failure.message.startsWith('unterminated')) {
    return undefined;
  }

  const typed = word.toUpperCase();
  const lowerCase = word.length > 0 && word === word.toLowerCase();
  const keywords = BY_LIKELIHOOD.filter(
    (keyword) => keyword.startsWith(typed) && keyword !== typed && accepts(before, keyword),
  ).map((keyword) => (lowerCase ? keyword.toLowerCase() : keyword));
  return keywords.length > 0 ? { from, keywords } : undefined;
};

/** Whether the parser takes `keyword` after `before`: it fails past the keyword or not at all, so a broken prefix offers nothing. */
const accepts = (before: string, keyword: string): boolean => {
  const result = OQL.parse(`${before}${keyword}`);
  return Result.isSuccess(result) || result.failure.span.offset > before.length;
};

/**
 * Keyword completion for OQL: the most likely keyword is ghosted after the caret and `Tab` takes it;
 * `Ctrl-Space` opens the list of every keyword that fits.
 */
export const oqlCompletion = (): Extension => [
  autocompletion({ override: [keywordSource], activateOnTyping: false, icons: false }),
  keymap.of(completionKeymap),
  ghost,
  Prec.highest(keymap.of([{ key: 'Tab', run: acceptGhost }])),
];

const keywordSource = (context: CompletionContext): CompletionResult | null => {
  const completion = completeKeyword(context.state.doc.toString(), context.pos);
  if (!completion) {
    return null;
  }
  return {
    from: completion.from,
    options: completion.keywords.map((keyword, index) => ({ label: keyword, type: 'keyword', boost: -index })),
    validFor: /^[A-Za-z_]*$/,
  };
};

/** The rest of the first keyword for the word at the caret; nothing until a letter is typed. */
const ghostText = (state: EditorState): string | undefined => {
  const selection = state.selection.main;
  if (state.readOnly || !selection.empty || completionStatus(state) === 'active') {
    return undefined;
  }
  const completion = completeKeyword(state.doc.toString(), selection.head);
  const typed = selection.head - (completion?.from ?? selection.head);
  return completion && typed > 0 ? completion.keywords[0].slice(typed) : undefined;
};

class GhostWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }

  override eq(other: GhostWidget): boolean {
    return other.text === this.text;
  }

  override toDOM(): HTMLElement {
    const element = document.createElement('span');
    element.className = 'text-description opacity-60';
    element.setAttribute('data-testid', 'oql-ghost');
    element.textContent = this.text;
    return element;
  }
}

const ghost = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet = Decoration.none;
    text: string | undefined;

    update(update: ViewUpdate) {
      this.text = update.view.hasFocus ? ghostText(update.state) : undefined;
      this.decorations = this.text
        ? Decoration.set([
            Decoration.widget({ widget: new GhostWidget(this.text), side: 1 }).range(update.state.selection.main.head),
          ])
        : Decoration.none;
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const acceptGhost: Command = (view) => {
  const text = view.plugin(ghost)?.text;
  // Unhandled when read-only, so Tab still moves focus out of the editor.
  if (!text || view.state.readOnly) {
    return false;
  }
  const head = view.state.selection.main.head;
  view.dispatch({
    changes: { from: head, insert: `${text} ` },
    selection: EditorSelection.cursor(head + text.length + 1),
    userEvent: 'input.complete',
  });
  return true;
};
