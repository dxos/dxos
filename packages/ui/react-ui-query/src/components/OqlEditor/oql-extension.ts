//
// Copyright 2026 DXOS.org
//

import { HighlightStyle, LanguageSupport, LRLanguage, syntaxHighlighting } from '@codemirror/language';
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import { styleTags, tags as t } from '@lezer/highlight';
import * as Result from 'effect/Result';

import { OQL } from '@dxos/echo-query';

import { oqlCompletion } from './oql-completion.ts';

export type OqlDiagnostic = {
  /** Document offsets of the text at fault. */
  from: number;
  to: number;
  message: string;
};

export type OqlOptions = {
  /** Reports what is wrong with the text; the range is underlined. Parse errors are reported without it. */
  diagnose?: (text: string) => OqlDiagnostic | undefined;
  /** Keyword completion: ghost text taken with `Tab`, and a list on `Ctrl-Space` (default true). */
  completion?: boolean;
};

/**
 * CodeMirror extension for OQL: syntax highlighting, keyword completion and an underline on the first error.
 */
export const oql = ({ diagnose = diagnoseSyntax, completion = true }: OqlOptions = {}): Extension => [
  new LanguageSupport(oqlLanguage),
  syntaxHighlighting(oqlHighlightStyle),
  diagnostics(diagnose),
  completion ? oqlCompletion() : [],
];

/**
 * The range and message of an OQL error, for {@link OqlOptions.diagnose}.
 */
export const toDiagnostic = (error: OQL.ParseError | OQL.CompileError): OqlDiagnostic => ({
  from: error.span.offset,
  to: error.span.offset + Math.max(error.span.length, 1),
  message: OQL.formatError(error),
});

const diagnoseSyntax = (text: string): OqlDiagnostic | undefined => {
  const result = OQL.parse(text);
  return text.trim().length > 0 && Result.isFailure(result) ? toDiagnostic(result.failure) : undefined;
};

const oqlLanguage = LRLanguage.define({
  name: 'oql',
  parser: OQL.editorParser.configure({
    props: [
      styleTags({
        'SELECT DISTINCT FROM WHERE GROUP ORDER BY LIMIT OFFSET UNION EXCEPT AS ASC DESC ANY SET': t.keyword,
        'AND OR NOT IN': t.operatorKeyword,
        'COUNT MIN MAX SUM IS_DEFINED IS_UNDEFINED HAS_TAG MATCHES CHILDREN PARENT': t.macroName,
        'TRUE FALSE': t.bool,
        'NULL': t.null,
        'String': t.string,
        'Number': t.number,
        'Parameter/...': t.special(t.variableName),
        'TypeName/...': t.typeName,
        'Alias/...': t.variableName,
        'PropertyName/...': t.propertyName,
        'Name/...': t.variableName,
        'CompareOp Star': t.operator,
        'ArrowOpenOut ArrowCloseOut ArrowOpenIn ArrowCloseIn': t.punctuation,
        '( )': t.paren,
        'LineComment BlockComment': t.comment,
      }),
    ],
    strict: false,
  }),
  languageData: {
    commentTokens: { line: '--', block: { open: '/*', close: '*/' } },
  },
});

const oqlHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, class: 'text-blue-text' },
  { tag: t.operatorKeyword, class: 'text-blue-text' },
  { tag: t.macroName, class: 'text-purple-text' },
  { tag: [t.bool, t.null], class: 'text-green-text' },
  { tag: t.string, class: 'text-orange-text' },
  { tag: t.number, class: 'text-green-text' },
  { tag: t.special(t.variableName), class: 'text-rose-text' },
  { tag: t.typeName, class: 'text-indigo-text' },
  { tag: t.variableName, class: 'text-base-text' },
  { tag: t.propertyName, class: 'text-teal-text' },
  { tag: t.operator, class: 'text-fg-subtle' },
  { tag: t.punctuation, class: 'text-amber-text' },
  { tag: t.paren, class: 'text-amber-text' },
  { tag: t.comment, class: 'text-description italic' },
]);

const buildDiagnostics = (state: EditorState, diagnose: NonNullable<OqlOptions['diagnose']>): DecorationSet => {
  const diagnostic = diagnose(state.doc.toString());
  if (!diagnostic) {
    return Decoration.none;
  }

  // An error at the end of the text has nothing to underline, so the last character carries it.
  const length = state.doc.length;
  const from = Math.max(0, Math.min(diagnostic.from, length - 1));
  const to = Math.min(Math.max(diagnostic.to, from + 1), length);
  if (to <= from) {
    return Decoration.none;
  }
  return Decoration.set([
    Decoration.mark({
      class: 'underline decoration-wavy decoration-error-text',
      attributes: { title: diagnostic.message },
    }).range(from, to),
  ]);
};

/** Dispatch to run `diagnose` again when what it checks the text against has changed. */
export const refreshDiagnostics = StateEffect.define<null>();

const diagnostics = (diagnose: NonNullable<OqlOptions['diagnose']>): Extension =>
  StateField.define<DecorationSet>({
    create: (state) => buildDiagnostics(state, diagnose),
    update: (value, transaction) =>
      transaction.docChanged || transaction.effects.some((effect) => effect.is(refreshDiagnostics))
        ? buildDiagnostics(transaction.state, diagnose)
        : value,
    provide: (field) => EditorView.decorations.from(field),
  });
