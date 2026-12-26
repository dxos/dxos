//
// Copyright 2023 DXOS.org
//

import { markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, type TagStyle } from '@codemirror/language';
import { Tag, styleTags, tags } from '@lezer/highlight';
import { type MarkdownConfig, Table } from '@lezer/markdown';

import { type HeadingLevel, fontBody, markdownTheme } from '../../../styles/index.ts';

export type HighlightOptions = {
  /** Renders headings at the body text size, so every text row has the same height. */
  fixedHeight?: boolean;
};

/**
 * Styling based on `lezer` parser tags.
 * https://codemirror.net/examples/styling
 * https://github.com/lezer-parser/highlight
 * https://github.com/lezer-parser/highlight/blob/main/src/highlight.ts#L427
 * https://lezer.codemirror.net/docs/ref/#highlight.tags (list of tags)
 *
 * Examples:
 * - https://github.com/codemirror/language/blob/main/src/highlight.ts#L194
 * - https://github.com/codemirror/theme-one-dark/blob/main/src/one-dark.ts#L115
 */
export const markdownHighlightStyle = ({ fixedHeight }: HighlightOptions = {}) =>
  fixedHeight ? markdownHighlightFixedHeight : markdownHighlight;

/**
 * Custom tags defined and processed by the GFM lezer extension.
 * https://github.com/lezer-parser/markdown
 * https://github.com/lezer-parser/markdown/blob/main/src/markdown.ts
 */
export const markdownTags = {
  Blockquote: Tag.define(),
  CodeMark: Tag.define(),
  CodeText: Tag.define(),
  EmphasisMark: Tag.define(),
  HeaderMark: Tag.define(),
  InlineCode: Tag.define(),
  LinkLabel: Tag.define(),
  LinkReference: Tag.define(),
  ListMark: Tag.define(),
  QuoteMark: Tag.define(),
  URL: Tag.define(),

  // Custom.
  TableCell: Tag.define(),
};

const defineMarkdownHighlight = (headings: readonly TagStyle[]) =>
  HighlightStyle.define(
    [
      {
        tag: [
          tags.keyword,
          tags.name,
          tags.deleted,
          tags.character,
          tags.propertyName,
          tags.macroName,
          tags.color,
          tags.constant(tags.name),
          tags.standard(tags.name),
          tags.definition(tags.name),
          tags.separator,
          tags.typeName,
          tags.className,
          tags.number,
          tags.changed,
          tags.annotation,
          tags.modifier,
          tags.self,
          tags.namespace,
          tags.operator,
          tags.operatorKeyword,
          tags.escape,
          tags.regexp,
          tags.special(tags.string),
          tags.meta,
          tags.comment,
          tags.atom,
          tags.bool,
          tags.special(tags.variableName),
          tags.processingInstruction,
          tags.string,
          tags.inserted,
          tags.invalid,
        ],
        // TODO(burdon): Explain.
        color: 'inherit !important',
      },

      // Markdown marks.
      {
        tag: [
          tags.meta,
          tags.processingInstruction,
          markdownTags.LinkLabel,
          markdownTags.LinkReference,
          markdownTags.ListMark,
        ],
        class: markdownTheme.mark,
      },

      // Markdown marks.
      {
        tag: [
          //
          markdownTags.CodeMark,
          markdownTags.HeaderMark,
          markdownTags.QuoteMark,
          markdownTags.EmphasisMark,
        ],
        class: markdownTheme.mark,
      },

      // E.g., code block language (after ```).
      {
        tag: [
          //
          tags.function(tags.variableName),
          tags.labelName,
        ],
        class: markdownTheme.codeMark,
      },

      // Fonts.
      {
        tag: [tags.monospace, tags.comment],
        class: 'font-mono',
      },

      ...headings,

      // Emphasis.
      { tag: tags.emphasis, class: 'italic' },
      { tag: tags.strong, class: 'font-bold' },
      { tag: tags.strikethrough, class: 'line-through' },

      // NOTE: The `markdown` extension configures extensions for `lezer` to parse markdown tokens (incl. below).
      // However, since `codeLanguages` is also defined, the `lezer` will not parse fenced code blocks,
      // when a language is specified. In this case, the syntax highlighting extensions will colorize
      // the code, but all other CSS properties will be inherited.
      // IMPORTANT: Therefore, the fenced code block will use the base editor font unless changed by an extension.
      {
        tag: [markdownTags.CodeText, markdownTags.InlineCode],
        class: markdownTheme.code,
      },

      {
        tag: [markdownTags.TableCell],
        class: 'font-mono',
      },
    ],
    {
      scope: markdownLanguage,
      all: {
        fontFamily: fontBody,
      },
    },
  );

const headingStyle = (tag: Tag, level: HeadingLevel): TagStyle => {
  const { color, lineHeight, fontWeight } = markdownTheme.heading(level);
  return { tag, color, lineHeight, fontWeight };
};

// Headings use CSS properties only (no `class`) so CodeMirror generates scoped CSS via StyleModule that overrides
// vscodeDarkStyle's `t.heading` rule; `HighlightStyle` ignores the other properties when `class` is present.
// The text size is `headingSize`'s: set here as well, a size in `em` would apply twice.
// Built once: every `HighlightStyle.define` call mints a new stylesheet, which restyles the whole document.
const markdownHighlight = defineMarkdownHighlight([
  {
    tag: tags.heading,
    color: 'var(--color-cm-heading) !important',
    fontWeight: '300',
  },
  headingStyle(tags.heading1, 1),
  headingStyle(tags.heading2, 2),
  headingStyle(tags.heading3, 3),
  headingStyle(tags.heading4, 4),
  headingStyle(tags.heading5, 5),
  headingStyle(tags.heading6, 6),
]);

// Without a size difference, weight is what tells a heading from body text.
const markdownHighlightFixedHeight = defineMarkdownHighlight([
  {
    tag: tags.heading,
    color: 'var(--color-cm-heading) !important',
    fontWeight: '600 !important',
  },
]);

// TODO(burdon): Customize table parser (make all content monospace).
//  https://github.com/lezer-parser/markdown/blob/main/src/extension.ts
Table.defineNodes?.forEach((node) => {
  if (typeof node === 'object' && node !== null && node.name === 'TableCell') {
    node.style = markdownTags.TableCell;
  }
});

/**
 * Lezer MarkdownConfig entries (GFM Table plus styleTags) contributed to the parser.
 * Note: this is parser config, not an editor Extension.
 */
export const markdownTagsExtensions: MarkdownConfig[] = [
  Table,
  {
    props: [styleTags(markdownTags)],
  },
];
