//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import * as Result from 'effect/Result';
import React, { forwardRef, useCallback, useMemo, useRef } from 'react';

import { type Query } from '@dxos/echo';
import { OQL } from '@dxos/echo-query';
import { Editor, type EditorController, type EditorViewProps } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { createBasicExtensions, createThemeExtensions } from '@dxos/ui-editor';

import { oql, toDiagnostic } from './oql-extension.ts';

export type OqlResult = Result.Result<Query.Any, OQL.ParseError | OQL.CompileError>;

export type OqlEditorProps = Util.ThemedClassName<
  {
    value?: string;
    readonly?: boolean;
    placeholder?: string;
    /** Types, tags, parameters and scope the text is compiled against. */
    options?: OQL.CompileOptions;
    /** The compiled query, or why there is none, on every edit and whenever `options` changes. */
    onQueryChange?: (result: OqlResult) => void;
  } & Omit<EditorViewProps, 'initialValue'>
>;

/**
 * Multi-line OQL editor with syntax highlighting; the first error is underlined.
 */
export const OqlEditor = forwardRef<EditorController, OqlEditorProps>(
  ({ value, readonly, placeholder, options, onChange, onQueryChange, ...props }, forwardedRef) => {
    // Read through a ref so new options do not rebuild the extensions, which would recreate the view.
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const handleChange = useCallback(
      (text: string) => {
        onChange?.(text);
        onQueryChange?.(OQL.toQuery(text, optionsRef.current));
      },
      [onChange, onQueryChange],
    );

    const themeMode = Hooks.useThemeMode();
    const extensions = useMemo<Extension[]>(
      () => [
        createBasicExtensions({ readOnly: readonly, lineWrapping: true, placeholder }),
        createThemeExtensions({ themeMode }),
        oql({
          diagnose: (text) => {
            const result = OQL.toQuery(text, optionsRef.current);
            return text.trim().length > 0 && Result.isFailure(result) ? toDiagnostic(result.failure) : undefined;
          },
        }),
      ],
      [readonly, themeMode, placeholder],
    );

    return (
      <Editor.Root ref={forwardedRef} extensions={extensions}>
        <Editor.View {...props} initialValue={value} onChange={handleChange} />
      </Editor.Root>
    );
  },
);
