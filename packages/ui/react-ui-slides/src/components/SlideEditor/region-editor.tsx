//
// Copyright 2026 DXOS.org
//

import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { type Extension, Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import React, { useMemo, useState } from 'react';

import { Editor } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  editorClassNames,
  scrollbarAutohide,
} from '@dxos/ui-editor';

import { translationKey } from '#translations';

import { theme } from '../MarkdownSlide/theme.ts';
import { useSlideColorScheme } from '../SlideTheme/index.ts';

/** A heading's size as a share of the body's, which the editor's own font size then scales with the rest. */
const headingSize = (level: number): string => `${theme.headingText[level - 1] / theme.cellText.body}em`;

const HEADING_LEADING = '1.25';

/** A list's inset on the slide (`ml-16`), in canvas pixels. */
const LIST_MARGIN = 64;

/** A list item's own inset on the slide (`pl-6`), between its bullet and its text. */
const ITEM_PADDING = 24;

/** The space the slide leaves between two blocks: its region's `gap-8` and a list's `my-[16px]`, in canvas pixels. */
const BLOCK_GAP = 32 + 16;

/**
 * The slide's type in the editor, in the canvas's own pixels since the editor stands on the canvas: the theme's fonts
 * and colors, and its heading sizes in em, where the document editor's are in rem, which the canvas cannot scale.
 */
const slideType = EditorView.theme({
  '&': {
    '--text-base': '1em',
    '--text-lg': headingSize(4),
    '--text-xl': headingSize(3),
    '--text-2xl': headingSize(2),
    '--text-3xl': headingSize(1),
    '--text-base--line-height': HEADING_LEADING,
    '--text-lg--line-height': HEADING_LEADING,
    '--text-xl--line-height': HEADING_LEADING,
    '--text-2xl--line-height': HEADING_LEADING,
    '--text-3xl--line-height': HEADING_LEADING,
    '--text-4xl--line-height': HEADING_LEADING,
    '--color-cm-heading': 'var(--slide-heading, var(--slide-accent))',
    // An item's text starts where the slide's does, at each level of a nested list.
    '--cm-bullet-list-indent': `${LIST_MARGIN + ITEM_PADDING}px`,
    'color': 'var(--slide-fg)',
    'fontSize': `${theme.cellText.body}px`,
  },
  '& .cm-scroller': {
    fontFamily: 'var(--slide-font-body)',
  },
  '& .cm-line': {
    lineHeight: '1.625',
  },
  '& .cm-line span': {
    fontFamily: 'inherit',
  },
  '& .cm-slide-heading': {
    fontFamily: 'var(--slide-font-heading) !important',
    fontWeight: '400 !important',
  },
  '& .cm-line:has(.cm-slide-heading)': {
    lineHeight: HEADING_LEADING,
  },
  // The slide draws the blank line between two blocks as the gap between them, not as a line of text.
  '& .cm-line:has(> br:only-child)': {
    lineHeight: `${BLOCK_GAP}px`,
  },
  // The bullet is the browser's own list marker, placed as the slide's is (outside an item that starts `ml-16` in),
  // since a glyph of the editor's lands elsewhere by a width that depends on the font.
  '& .cm-list-mark-bullet': {
    position: 'relative',
    color: 'transparent',
  },
  '& .cm-list-mark-bullet::before': {
    content: '"\\200b"',
    position: 'absolute',
    insetBlockStart: '0',
    insetInlineStart: `${LIST_MARGIN}px`,
    display: 'list-item',
    listStyle: 'disc outside',
    color: 'var(--slide-fg)',
  },
});

/** Marks a heading for the theme above, which sets it in the slide's own face and weight. */
const slideHighlight = HighlightStyle.define([
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3], class: 'cm-slide-heading' },
  { tag: tags.heading4, class: 'cm-slide-heading uppercase' },
]);

// Over the document editor's own rules, which are as specific and as important, and would otherwise win by their place.
const slideTypography: Extension = Prec.highest([slideType, syntaxHighlighting(slideHighlight)]);

/** Text starts at the box's edge, as the slide's does: a document's centred column would set it adrift. */
const REGION_SLOTS = { content: { className: 'w-full p-0!' } };

export type RegionEditorProps = {
  /** The region's markdown when the editor opens; what is typed afterwards is the editor's own until it closes. */
  content: string;
  onChange: (content: string) => void;
};

/**
 * One region's markdown in the editor every document uses, in the slide's type, on the slide's canvas. It keeps its
 * own text while it is open: the slide writes a region without the blank lines around it, and taking that back
 * would take the space or the new line just typed.
 */
export const RegionEditor = ({ content, onChange }: RegionEditorProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  // The slide's own scheme where its theme forces one, so the caret and the selection show on its background.
  const appMode = Hooks.useThemeMode();
  const themeMode = useSlideColorScheme() ?? appMode;
  const placeholder = t('slide.region.placeholder');
  const [initial] = useState(content);
  const extensions = useMemo(
    () => [
      createBasicExtensions({ history: true, lineWrapping: true, placeholder }),
      createThemeExtensions({ themeMode, slots: REGION_SLOTS }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      scrollbarAutohide(),
      slideTypography,
    ],
    [themeMode, placeholder],
  );

  // In the slide editor's own editor context, so its toolbar formats this box.
  return (
    <Editor.View
      classNames={editorClassNames()}
      extensions={extensions}
      autoFocus
      // The region around it is the stop Escape returns to; a second one here would draw a second ring.
      focusable={false}
      value={initial}
      onChange={onChange}
    />
  );
};
