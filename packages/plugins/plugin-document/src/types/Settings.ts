//
// Copyright 2024 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';
import * as Struct from 'effect/Struct';

import { EditorInputMode, EditorViewMode } from '@dxos/ui-editor/types';

/**
 * How document version comparisons are rendered.
 */
export const DiffViewMode = Schema.Union([
  Schema.Literal('inline'),
  Schema.Literal('sideBySide'),
  Schema.Literal('gutter'),
  Schema.Literal('suggest'),
]);
export type DiffViewMode = Schema.Schema.Type<typeof DiffViewMode>;

/**
 * Which engine checks grammar. `model` is a cheap LLM reached through `MarkdownOperation.CheckGrammar`; a local
 * engine (Harper, compiled to WASM) is the planned alternative.
 */
export const GrammarEngine = Schema.Union([Schema.Literal('off'), Schema.Literal('model')]);
export type GrammarEngine = Schema.Schema.Type<typeof GrammarEngine>;

/**
 * Plugin settings.
 */
export const Settings = Schema.Struct({
  defaultViewMode: EditorViewMode.annotate({
    title: 'Default view mode',
    description: 'Set whether documents open in editing or read-only mode.',
  }),
  editorInputMode: Schema.optional(
    EditorInputMode.annotate({
      title: 'Editor input mode',
      description: 'Choose keyboard bindings for the editor.',
    }),
  ),
  toolbar: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Show toolbar',
      description: 'Display a formatting toolbar above the editor.',
    }),
  ),
  numberedHeadings: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Numbered headings',
      description: 'Automatically number heading levels in the document.',
    }),
  ),
  diffView: Schema.optional(
    DiffViewMode.annotate({
      title: 'Diff view',
      description:
        "How document version comparisons are rendered: 'inline' (unified), 'sideBySide' (two panes), 'gutter' (change bars), or 'suggest' (accept/reject each change over the parent).",
    }),
  ),
  folding: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Folding',
      description: 'Allow collapsing and expanding sections by heading.',
    }),
  ),
  proofing: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Proofing',
      description: 'Underline misspellings, and mentions of people and organizations that can be linked.',
    }),
  ),
  grammar: Schema.optional(
    GrammarEngine.annotate({
      title: 'Grammar',
      description:
        "Underline grammar mistakes: 'model' sends the text to a small, cheap model, when a document opens and as it changes.",
    }),
  ),
  experimental: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Enable experimental features',
      description: 'Turn on features that are still in development.',
    }),
  ),
  debug: Schema.optional(
    Schema.Boolean.annotate({
      title: 'Enable debugging features',
      description: 'Show developer tools and diagnostics for the editor.',
    }),
  ),
  snippets: Schema.optional(
    Schema.String.annotate({
      title: 'Snippets',
      description: 'Input snippets to replay for testing purposes.',
    }),
  ),
}).mapFields(Struct.map(Schema.mutableKey));

export interface Settings extends Schema.Schema.Type<typeof Settings> {}
