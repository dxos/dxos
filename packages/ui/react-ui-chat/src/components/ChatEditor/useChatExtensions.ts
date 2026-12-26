//
// Copyright 2025 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useMemo } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import {
  type DecorateOptions,
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
  formattingKeymap,
  fullWidth,
  submit,
  xmlFormatting,
} from '@dxos/ui-editor';
import { isTruthy } from '@dxos/util';

import { type ChatEditorProps } from './ChatEditor.tsx';

// Kept out of `ChatEditor.tsx`: react-refresh only fast-refreshes a module whose
// exports are all components, so values exported beside them force a full page reload on
// every edit.

/** An image stays as source in an input, where showing it would request the address again with each letter typed. */
const inputMarkdown = (options: DecorateOptions): DecorateOptions => ({
  ...options,
  skip: (node) => node.name === 'Image' || !!options.skip?.(node),
});

/** Grows with the text up to `lines`, then scrolls; the gutter is reserved so that the scrollbar never rewraps the text. */
const maxHeight = (lines: number): Extension =>
  EditorView.theme({
    // In `lh` of the line's own height, which `.cm-line` sets apart from the scroller's.
    '.cm-scroller': { lineHeight: 1.5, maxHeight: `${lines}lh`, overflowY: 'auto', scrollbarGutter: 'stable' },
  });

export const useChatExtensions = ({
  extensions,
  markdown = false,
  lineWrapping = false,
  maxLines = 5,
  placeholder,
  onSubmit,
}: ChatEditorProps) => {
  const themeMode = Hooks.useThemeMode();
  const onSubmitRef = Hooks.useDynamicRef(onSubmit);
  return useMemo<Extension[]>(
    () =>
      [
        // `fullWidth`, as the default fills the height of a parent that takes its own height from the text.
        createThemeExtensions({ themeMode, syntaxHighlighting: !!markdown, slots: fullWidth }),
        maxHeight(maxLines),
        createBasicExtensions({ bracketMatching: false, lineWrapping, placeholder }),
        xmlFormatting(),
        markdown && [
          // Tab leaves the input, as it does any other field.
          createMarkdownExtensions({ fixedHeight: true, indentWithTab: false }),
          decorateMarkdown(inputMarkdown(markdown === true ? {} : markdown)),
          formattingKeymap(),
        ],
        // Caller extensions (e.g. `commands()`'s completion-aware Enter binding) must precede
        // `submit()`: both bind Enter at `Prec.highest`, and CodeMirror breaks precedence ties by
        // extension order, so listing `submit()` first would always win and swallow the keystroke.
        extensions,
        submit({ onSubmit: (text) => onSubmitRef.current?.(text) }),
      ]
        .flat()
        .filter(isTruthy),
    [themeMode, markdown, lineWrapping, maxLines, placeholder, extensions, onSubmitRef],
  );
};
