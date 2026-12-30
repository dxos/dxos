//
// Copyright 2026 DXOS.org
//

import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export type GraphqlDiagnostic = {
  /** Where the fault is; both count from 1, as a GraphQL error reports them. */
  line: number;
  column: number;
  message: string;
};

export type GraphqlOptions = {
  /** Reports what is wrong with the text; the name at that position is underlined. */
  diagnose?: (text: string) => GraphqlDiagnostic | undefined;
};

/**
 * CodeMirror extension for GraphQL queries: syntax highlighting and an underline on the first error.
 */
export const graphql = ({ diagnose }: GraphqlOptions = {}): Extension => [
  graphqlLanguage,
  syntaxHighlighting(graphqlHighlightStyle),
  diagnose ? diagnostics(diagnose) : [],
];

const KEYWORDS = new Set(['query', 'mutation', 'subscription', 'fragment', 'on']);

type TokenState = { blockString: boolean };

const graphqlLanguage = StreamLanguage.define<TokenState>({
  name: 'graphql',
  startState: () => ({ blockString: false }),
  token: (stream, state) => {
    if (state.blockString) {
      while (!stream.eol()) {
        // `\"""` is a quoted delimiter inside the string, not its end.
        if (stream.match('\\"""')) {
          continue;
        }
        if (stream.match('"""')) {
          state.blockString = false;
          break;
        }
        stream.next();
      }
      return 'string';
    }
    if (stream.eatSpace()) {
      return null;
    }
    if (stream.match('#')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('"""')) {
      state.blockString = true;
      return 'string';
    }
    if (stream.match(/^"(?:[^"\\\n]|\\.)*"?/)) {
      return 'string';
    }
    if (stream.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) {
      return 'number';
    }
    if (stream.match(/^\$[A-Za-z_]\w*/)) {
      return 'variable';
    }
    if (stream.match(/^@[A-Za-z_]\w*/)) {
      return 'macroName';
    }
    if (stream.match('...')) {
      return 'operator';
    }
    const name = stream.match(/^[A-Za-z_]\w*/);
    if (name && typeof name !== 'boolean') {
      const [word] = name;
      if (word === 'true' || word === 'false') {
        return 'bool';
      }
      if (word === 'null') {
        return 'null';
      }
      if (KEYWORDS.has(word)) {
        return 'keyword';
      }
      // By convention a type starts with a capital, and so does an enum value in capitals.
      return /^[A-Z]/.test(word) ? 'typeName' : 'propertyName';
    }
    stream.next();
    return 'punctuation';
  },
  tokenTable: { variable: t.special(t.variableName) },
  languageData: { commentTokens: { line: '#' } },
});

const graphqlHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, class: 'text-blue-text' },
  { tag: t.macroName, class: 'text-purple-text' },
  { tag: [t.bool, t.null], class: 'text-green-text' },
  { tag: t.string, class: 'text-orange-text' },
  { tag: t.number, class: 'text-green-text' },
  { tag: t.special(t.variableName), class: 'text-rose-text' },
  { tag: t.typeName, class: 'text-indigo-text' },
  { tag: t.propertyName, class: 'text-teal-text' },
  { tag: t.operator, class: 'text-fg-subtle' },
  { tag: t.punctuation, class: 'text-amber-text' },
  { tag: t.comment, class: 'text-description italic' },
]);

const buildDiagnostics = (state: EditorState, diagnose: NonNullable<GraphqlOptions['diagnose']>): DecorationSet => {
  const diagnostic = diagnose(state.doc.toString());
  if (!diagnostic || diagnostic.line > state.doc.lines || state.doc.length === 0) {
    return Decoration.none;
  }

  const line = state.doc.line(Math.max(1, diagnostic.line));
  // An error at the end of the text has nothing to underline, so the last character carries it.
  const from = Math.max(0, Math.min(line.from + diagnostic.column - 1, state.doc.length - 1));
  const word = /^\w+/.exec(state.doc.sliceString(from, line.to));
  return Decoration.set([
    Decoration.mark({
      class: 'underline decoration-wavy decoration-error-text',
      attributes: { title: diagnostic.message },
    }).range(from, from + Math.max(word?.[0].length ?? 0, 1)),
  ]);
};

/** Dispatch to run `diagnose` again when what it checks the text against has changed. */
export const refreshGraphqlDiagnostics = StateEffect.define<null>();

const diagnostics = (diagnose: NonNullable<GraphqlOptions['diagnose']>): Extension =>
  StateField.define<DecorationSet>({
    create: (state) => buildDiagnostics(state, diagnose),
    update: (decorations, transaction) =>
      transaction.docChanged || transaction.effects.some((effect) => effect.is(refreshGraphqlDiagnostics))
        ? buildDiagnostics(transaction.state, diagnose)
        : decorations,
    provide: (field) => EditorView.decorations.from(field),
  });
