//
// Copyright 2026 DXOS.org
//

import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { type ThemeMode } from '@dxos/ui-types';

import { WIDGET_CLASS } from './widgets.ts';

/**
 * Elements of the document, not of a widget in it: each `wg-content` is a scope that ends at its widgets, so a
 * widget's content (a surface, a grid) keeps its own styles, while an editor drawn inside a widget opens its own scope.
 */
const DOCUMENT_SCOPE = `@scope (wg-content) to (.${WIDGET_CLASS})`;

/** Selectors within a document scope (`:scope` keeps them as specific as the editor's other content rules). */
const content = (...selectors: string[]) => selectors.map((selector) => `:scope ${selector}`).join(', ');

/**
 * Styles that map Wordgard's own palette onto the Composer theme tokens.
 *
 * Every token used here is defined with `light-dark()`, so the palette follows the document's
 * `color-scheme`; the Wordgard color scheme only selects the `&light`/`&dark` rules that the library
 * itself ships (dialog buttons, etc.).
 *
 * DOM structure:
 * ```
 * <wordgard-editor class="[wg-focused] [generated classes]">
 *   <wg-panels class="wg-panels-top"><wg-menubar role="toolbar">...</wg-menubar></wg-panels>
 *   <wg-scroller>
 *     <wg-content contenteditable="true" role="textbox">...</wg-content>
 *     <wg-cursor-layer><wg-cursor class="wg-cursor-v"></wg-cursor></wg-cursor-layer>
 *   </wg-scroller>
 * </wordgard-editor>
 * ```
 */
export const defaultTheme = Wordgard.theme({
  '&': {
    '--wg-highlight-color': 'var(--color-focus)',
    '--wg-panel-color': 'var(--color-base-surface)',
    '--wg-border-color': 'var(--color-separator)',
    '--wg-dialog-font': '400 var(--text-sm)/var(--text-sm--line-height) var(--font-body)',
    'color': 'var(--color-fg)',
    'fontFamily': 'var(--font-body)',
    'border': 'none',
    'flex': '1 1 auto',
    'minHeight': '0',
  },
  '&.wg-focused': {
    outline: 'none',
  },

  //
  // Content.
  //

  'wg-scroller': {
    flex: '1 1 auto',
    minHeight: '0',
    overflowY: 'auto',
    scrollbarWidth: 'thin',
    scrollbarColor: 'var(--color-scrollbar-thumb, var(--color-separator)) transparent',
  },
  // Wordgard lets the scroller take the focus (a click below the text); a key pressed then shows the focus ring.
  'wg-scroller:focus': {
    outline: 'none',
  },
  'wg-scroller:focus-visible': {
    boxShadow: 'inset 0 0 0 var(--dx-focus-ring-width, 2px) var(--dx-focus-ring-color, var(--color-focus))',
  },
  // Forced colors drop box shadows, so the ring is drawn as an outline there.
  '@media (forced-colors: active)': {
    'wg-scroller:focus-visible': {
      outline: '2px solid Highlight',
      outlineOffset: '-2px',
    },
  },
  'wg-content': {
    padding: '0.5rem 1rem',
    fontSize: 'var(--text-base)',
    lineHeight: 'var(--text-base--line-height)',
  },
  'wg-content ::selection': {
    backgroundColor: 'var(--color-cm-focused-selection)',
  },
  '.wg-cursor-v, .wg-cursor-h': {
    borderColor: 'var(--color-cm-cursor)',
  },
  '.wg-selected-node': {
    outline: '2px solid var(--color-focus)',
  },
  'wg-placeholder': {
    color: 'var(--color-placeholder)',
    opacity: '1',
  },
  // A ghost hint (`lineHint`) reads as the placeholder does, and never takes a click or a selection.
  '.wg-line-hint': {
    color: 'var(--color-placeholder)',
    pointerEvents: 'none',
    userSelect: 'none',
  },
  // A key named in a hint; a fixed-height flex box centres it, as an inline box leaves no room above or below the glyph.
  '.wg-line-hint kbd': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '1.25rem',
    minWidth: '1.25rem',
    margin: '0 0.25rem',
    padding: '0 0.25rem',
    border: '1px solid var(--color-separator)',
    borderRadius: 'var(--radius-xs, 0.125rem)',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-sm)',
    lineHeight: '1',
  },
  'wg-dropcursor.wg-vertical, wg-dropcursor.wg-horizontal': {
    borderColor: 'var(--color-fg)',
  },

  //
  // Remote carets and selections (`awareness`).
  //

  '.wg-collab-caret': {
    position: 'relative',
    borderLeft: '2px solid',
    marginLeft: '-1px',
    marginRight: '-1px',
    pointerEvents: 'none',
  },
  '.wg-collab-label': {
    position: 'absolute',
    bottom: '100%',
    left: '-2px',
    padding: '0 4px',
    borderRadius: '3px 3px 3px 0',
    color: 'white',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-xs)',
    lineHeight: 'var(--text-xs--line-height)',
    fontWeight: '400',
    fontStyle: 'normal',
    whiteSpace: 'nowrap',
    userSelect: 'none',
  },

  //
  // Typography (the Tailwind preflight resets these).
  //

  // Inline, so hovering an image leaves the paragraph to size it: in Wordgard's inline-block, an image as wide as its
  // container has no width, and leaves the pointer that drew the handle. The handle then has only a line to be tall in.
  '.wg-resize-hover': {
    display: 'inline',
    lineHeight: 'normal',
    verticalAlign: 'bottom',
  },
  '.wg-resize-handle': {
    height: 'auto',
    aspectRatio: '1',
  },
  '.wg-object-embed': {
    margin: '0 0 0.75em',
  },
  [DOCUMENT_SCOPE]: {
    [content('p', 'ul', 'ol', 'blockquote', 'pre', 'table', 'figure')]: {
      margin: '0 0 0.75em',
    },
    // Wordgard lays images out inline (a figure aligns its image as text); the Tailwind preflight makes every image a block.
    [content('img')]: {
      display: 'inline',
      verticalAlign: 'bottom',
    },
    [content('h1', 'h2', 'h3', 'h4', 'h5', 'h6')]: {
      color: 'var(--color-cm-heading)',
      fontWeight: '600',
      margin: '0.75em 0 0.5em',
    },
    [content('h1')]: { fontSize: 'var(--text-3xl)', lineHeight: 'var(--text-3xl--line-height)' },
    [content('h2')]: { fontSize: 'var(--text-2xl)', lineHeight: 'var(--text-2xl--line-height)' },
    [content('h3')]: { fontSize: 'var(--text-xl)', lineHeight: 'var(--text-xl--line-height)' },
    [content('h4')]: { fontSize: 'var(--text-lg)', lineHeight: 'var(--text-lg--line-height)' },
    [content('h5', 'h6')]: { fontSize: 'var(--text-base)', lineHeight: 'var(--text-base--line-height)' },
    [content('ul')]: { listStyle: 'none', paddingInlineStart: '1.5em' },
    // Drawn rather than the browser's marker, whose place cannot be set, so bullets stand where the markdown editor's do.
    [content('ul > li')]: { position: 'relative' },
    [content('ul > li::before')]: {
      content: '"\\2022"',
      position: 'absolute',
      insetInlineStart: '-1.5em',
      width: '1.5em',
      paddingInlineEnd: '0.5em',
      textAlign: 'center',
    },
    [content('ol')]: { listStyle: 'decimal', paddingInlineStart: '1.5em' },
    [content('li > p')]: { margin: '0' },
    [content('blockquote')]: {
      borderInlineStart: '3px solid var(--color-separator)',
      paddingInlineStart: '1em',
      color: 'var(--color-fg-subtle)',
    },
    [content('a')]: {
      color: 'var(--color-accent-text)',
      textDecoration: 'underline',
    },
    [content('code')]: {
      fontFamily: 'var(--font-mono)',
      fontSize: '0.9em',
      color: 'var(--color-cm-code-inline)',
    },
    [content('pre')]: {
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--text-sm)',
      padding: '0.5em 0.75em',
      borderRadius: '4px',
      backgroundColor: 'var(--color-cm-codeblock)',
    },
    [content('pre code')]: {
      color: 'inherit',
    },
    [content('hr')]: {
      border: 'none',
      borderTop: '1px solid var(--color-separator)',
      margin: '1em 0',
    },
    [content('table')]: {
      borderCollapse: 'collapse',
    },
    [content('td', 'th')]: {
      border: '1px solid var(--color-separator)',
      padding: '0.25em 0.5em',
      verticalAlign: 'top',
    },
    [content('th')]: {
      fontWeight: '600',
      backgroundColor: 'var(--color-group-surface)',
    },
  },
  '.wg-selectedCell, .selectedCell': {
    backgroundColor: 'var(--color-cm-selection) !important',
  },

  //
  // Panels, menus, tooltips and dialogs.
  //

  'wg-panels.wg-panels-top': {
    borderBottom: '1px solid var(--color-separator)',
  },
  'wg-panels.wg-panels-bottom': {
    borderTop: '1px solid var(--color-separator)',
  },
  'wg-menubar': {
    color: 'var(--color-fg)',
  },
  '.wg-menu-button': {
    color: 'inherit',
    borderRadius: '4px',
  },
  '.wg-menu-button:hover': {
    backgroundColor: 'var(--color-hover-surface)',
  },
  '.wg-menu-button:focus-visible': {
    outline: '2px solid var(--color-focus-ring)',
  },
  'wg-menu-list, .wg-tooltip': {
    color: 'var(--color-fg)',
    backgroundColor: 'var(--color-popover-surface)',
    borderColor: 'var(--color-separator)',
  },
  'dialog': {
    color: 'var(--color-fg)',
    backgroundColor: 'var(--color-modal-surface)',
  },
  'dialog input, dialog select, dialog textarea': {
    color: 'var(--color-input-fg, inherit)',
    backgroundColor: 'var(--color-input-bg)',
    border: '1px solid var(--color-input-separator, var(--color-separator))',
    borderRadius: '4px',
    padding: '2px 4px',
  },
  '&light .wg-dialog-button, &dark .wg-dialog-button': {
    'backgroundColor': 'var(--color-input-bg)',
    '&:hover': {
      backgroundColor: 'var(--color-input-bg-hover)',
    },
  },

  //
  // Code highlighting (`wordgard/highlight-code`).
  //

  '.wg-t-keyword': { color: 'var(--color-purple-text)' },
  '.wg-t-atom, .wg-t-bool, .wg-t-label': { color: 'var(--color-blue-text)' },
  '.wg-t-literal, .wg-t-number': { color: 'var(--color-emerald-text)' },
  '.wg-t-string': { color: 'var(--color-red-text)' },
  '.wg-t-local': { color: 'var(--color-indigo-text)' },
  '.wg-t-def': { color: 'var(--color-cyan-text)' },
  '.wg-t-type, .wg-t-namespace, .wg-t-class': { color: 'var(--color-green-text)' },
  '.wg-t-macro, .wg-t-special': { color: 'var(--color-pink-text)' },
  '.wg-t-comment': { color: 'var(--color-fg-subtle)', fontStyle: 'italic' },
  '.wg-t-error': { color: 'var(--color-error-text)' },
});

/** Selects the Wordgard color scheme for the given theme mode. */
export const colorScheme = (themeMode: ThemeMode = 'light'): GardState.Extension =>
  Wordgard.colorScheme.of(themeMode === 'dark' ? 'dark' : 'light');

export type ThemeExtensionsOptions = {
  themeMode?: ThemeMode;
  /** Fixed height (px or CSS length) with internal scrolling; by default the editor fills its container. */
  height?: number | string;
};

/**
 * Composer theme for Wordgard: the token mapping plus the color scheme.
 * The theme is given the highest precedence so it wins over the library's base styles.
 */
export const createThemeExtensions = ({ themeMode, height }: ThemeExtensionsOptions = {}): GardState.Extension => [
  GardState.prec.highest(defaultTheme),
  colorScheme(themeMode),
  height !== undefined ? Wordgard.scrolling(height) : [],
];
