//
// Copyright 2026 DXOS.org
//

import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { type Wordgard } from 'wordgard/editor';

import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { type UseWordgardProps, useWordgard } from '../../hooks/index.ts';
import { toHtml } from '../../util/index.ts';

export type WordgardEditorController = {
  /** The underlying editor, once mounted. */
  editor: Wordgard | undefined;
  /** The current document as HTML. */
  getHtml: () => string | undefined;
  focus: () => void;
};

export type WordgardEditorProps = Util.ThemedClassName<
  Omit<UseWordgardProps, 'themeMode'> & {
    /** Called with the document as HTML whenever it changes. */
    onChange?: (html: string) => void;
  }
>;

/**
 * Rich text editor backed by Wordgard (https://wordgard.net).
 * Follows the Composer light/dark mode from the theme context.
 */
export const WordgardEditor = forwardRef<WordgardEditorController, WordgardEditorProps>(
  ({ classNames, onChange, onUpdate, ...props }, forwardedRef) => {
    const themeMode = Hooks.useThemeMode();
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    const { parentRef, editor } = useWordgard({
      ...props,
      themeMode,
      onUpdate: (update) => {
        onUpdate?.(update);
        if (update.docChanged && onChangeRef.current) {
          onChangeRef.current(toHtml(update.state));
        }
      },
    });

    useImperativeHandle(
      forwardedRef,
      () => ({
        editor,
        getHtml: () => (editor ? toHtml(editor.state) : undefined),
        focus: () => editor?.focus(),
      }),
      [editor],
    );

    return <div role='none' className={mx('flex flex-col min-h-0 w-full', classNames)} ref={parentRef} />;
  },
);

WordgardEditor.displayName = 'WordgardEditor';
