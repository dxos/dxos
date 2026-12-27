//
// Copyright 2026 DXOS.org
//

import { InputRule, Wordgard, dropCursor, keyBindingHelp, menuBar, placeholder } from 'wordgard/editor';
import { baseLanguages, highlightCode } from 'wordgard/highlight-code';
import { history } from 'wordgard/history';
import { basicSchema, codeBlockLanguage, fullSchema, inlineSchema } from 'wordgard/schema';
import { GardState } from 'wordgard/state';
import { tableMenu, tables } from 'wordgard/table';

import { Frontmatter, TaskItem } from '../model/index.ts';
import { imageSizes } from './images.ts';

/** The predefined Wordgard document schemas. */
export type SchemaPreset = 'full' | 'basic' | 'inline';

export type BasicExtensionsOptions = {
  /** Document schema; `inline` is a single textblock. Defaults to `full`. */
  schema?: SchemaPreset;
  /** Undo history. Defaults to true. */
  history?: boolean;
  /** Menu bar above the content. Defaults to false. */
  menu?: boolean;
  /** Table elements, plus their menu when the menu bar is enabled. */
  tables?: boolean | tables.Spec;
  /** Syntax highlighting and a language picker for code blocks. */
  codeHighlighting?: boolean;
  /** Smart quotes, em dashes and ellipses as you type. */
  typography?: boolean;
  /** Text shown while the document is empty. */
  placeholder?: string;
  /** Accessible label for the editable element. */
  label?: string;
  /** Shift-Ctrl-/ (Shift-Cmd-/) shows the key bindings. Defaults to true. */
  keyBindingHelp?: boolean;
};

const schemas: Record<SchemaPreset, () => GardState.Extension> = {
  full: fullSchema,
  basic: basicSchema,
  inline: inlineSchema,
};

const typographyRules: readonly InputRule[] = [InputRule.emDash, InputRule.ellipsis, ...InputRule.smartQuotes];

/**
 * Assembles the stock Wordgard extensions from a small set of switches.
 * Theme and editability are separate (see `createThemeExtensions`) since they change at runtime.
 */
export const createBasicExtensions = ({
  schema = 'full',
  history: withHistory = true,
  menu = false,
  tables: withTables = false,
  codeHighlighting = false,
  typography = false,
  placeholder: placeholderText,
  label,
  keyBindingHelp: withKeyBindingHelp = true,
}: BasicExtensionsOptions = {}): GardState.Extension => {
  const extensions: GardState.Extension[] = [schemas[schema](), dropCursor()];
  if (schema === 'full') {
    // The model's block marks, so the editor keeps task items and frontmatter that a markdown import produced.
    extensions.push(imageSizes(), GardState.schemaElement.of([TaskItem, Frontmatter]));
  }
  if (withHistory) {
    extensions.push(history());
  }
  if (withTables) {
    extensions.push(tables(withTables === true ? undefined : withTables));
    if (menu) {
      extensions.push(tableMenu());
    }
  }
  if (codeHighlighting) {
    const languages = baseLanguages.map((language) => language.name);
    extensions.push(codeBlockLanguage({ languages }), highlightCode({ languages: baseLanguages }));
  }
  if (typography) {
    extensions.push(typographyRules.map((rule) => rule.extension));
  }
  if (menu) {
    extensions.push(menuBar());
  }
  if (placeholderText) {
    extensions.push(placeholder(placeholderText));
  }
  if (label) {
    extensions.push(Wordgard.label(label));
  }
  if (withKeyBindingHelp) {
    extensions.push(keyBindingHelp());
  }

  return extensions;
};
