//
// Copyright 2026 DXOS.org
//

import { Compartment, type Extension } from '@codemirror/state';
import * as Result from 'effect/Result';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { type Query } from '@dxos/echo';
import { OQL } from '@dxos/echo-query';
import { Editor, type EditorController, type EditorViewProps, noopController } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { createBasicExtensions, createThemeExtensions } from '@dxos/ui-editor';

import { oql, refreshDiagnostics, toDiagnostic } from './oql-extension.ts';

export type OqlResult = Result.Result<Query.Any, OQL.ParseError | OQL.CompileError>;

export type OqlEditorProps = Util.ThemedClassName<
  {
    value?: string;
    readonly?: boolean;
    placeholder?: string;
    /** Types, tags, parameters and scope the text is compiled against; a new object recompiles the text. */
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
    const [controller, setController] = useState<EditorController | null>(null);
    useImperativeHandle(forwardedRef, () => controller ?? noopController, [controller]);

    // The view reads these through refs, since rebuilding its extensions recreates it and drops the edited text.
    const optionsRef = useRef(options);
    const onQueryChangeRef = useRef(onQueryChange);
    // A layout effect, so an edit a parent makes from its own layout effect reaches the committed callback.
    useLayoutEffect(() => {
      onQueryChangeRef.current = onQueryChange;
    }, [onQueryChange]);

    const handleChange = useCallback(
      (text: string) => {
        onChange?.(text);
        onQueryChangeRef.current?.(OQL.toQuery(text, optionsRef.current));
      },
      [onChange],
    );

    const themeMode = Hooks.useThemeMode();
    const [compartments] = useState(() => ({ basic: new Compartment(), theme: new Compartment() }));
    const basic = useMemo(
      () => createBasicExtensions({ readOnly: readonly, lineWrapping: true, placeholder }),
      [readonly, placeholder],
    );
    const theme = useMemo(() => createThemeExtensions({ themeMode }), [themeMode]);

    // Built once with the first configuration; later ones reach the view through the compartments.
    const [extensions] = useState<Extension[]>(() => [
      compartments.basic.of(basic),
      compartments.theme.of(theme),
      oql({
        diagnose: (text) => {
          const result = OQL.toQuery(text, optionsRef.current);
          return text.trim().length > 0 && Result.isFailure(result) ? toDiagnostic(result.failure) : undefined;
        },
      }),
    ]);

    const view = controller?.view;
    useEffect(() => {
      view?.dispatch({
        effects: [compartments.basic.reconfigure(basic), compartments.theme.reconfigure(theme)],
      });
    }, [view, compartments, basic, theme]);

    // The same text can compile differently, or fail, against new options.
    useEffect(() => {
      // Recorded only once there is a view, so options that change before it exists are still reported.
      if (!view || optionsRef.current === options) {
        return;
      }
      optionsRef.current = options;
      view.dispatch({ effects: refreshDiagnostics.of(null) });
      onQueryChangeRef.current?.(OQL.toQuery(view.state.doc.toString(), options));
    }, [view, options]);

    return (
      <Editor.Root ref={setController} extensions={extensions}>
        <Editor.View {...props} initialValue={value} onChange={handleChange} />
      </Editor.Root>
    );
  },
);
