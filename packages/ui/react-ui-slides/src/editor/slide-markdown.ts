//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import {
  type ThemeExtensionsOptions,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  documentSlots,
  scrollbarAutohide,
} from '@dxos/ui-editor';

import { type SlideCompletionOptions, slideCompletion } from './slide-completion.ts';
import { slideHighlight } from './slide-highlight.ts';

// Built once: every `EditorView.theme` call mints a new stylesheet, which restyles the whole document.
const slideMarkdownTheme = EditorView.theme({ '.cm-content': { paddingInlineStart: '32px' } });

export type SlideMarkdownOptions = Partial<SlideCompletionOptions> & {
  themeMode: ThemeExtensionsOptions['themeMode'];
};

/**
 * A slide's markdown as the slide editor edits it: at the markdown editor's measure, its frontmatter, markers and tags
 * highlighted, and completing its frontmatter and its `::name::` markers. The document it edits is the caller's.
 */
export const slideMarkdown = ({
  themeMode,
  describeLayout = (layout) => layout,
  template,
}: SlideMarkdownOptions): Extension => [
  createBasicExtensions({ lineWrapping: true }),
  // The markdown editor's document slots, so the slide reads at the same measure and margins.
  createThemeExtensions({ themeMode, slots: documentSlots }),
  createMarkdownExtensions(),
  // Fenced code reads as the markdown editor shows it; the rest stays source, since `decorateMarkdown` would draw a
  // slide's `---` frontmatter fences as rules.
  decorateMarkdown({ nodes: ['FencedCode'] }),
  slideHighlight(),
  slideCompletion({ describeLayout, template }),
  // A slide is too short to fold; the inset the markdown editor's fold gutter gives its text is kept.
  slideMarkdownTheme,
  scrollbarAutohide(),
];
