//
// Copyright 2026 DXOS.org
//

import { Compartment, type Extension } from '@codemirror/state';
import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Editor, type EditorController, type EditorViewProps, noopController } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { createBasicExtensions, createThemeExtensions } from '@dxos/ui-editor';

import { type GraphqlDiagnostic, graphql, refreshGraphqlDiagnostics } from './graphql-extension.ts';

export type GraphqlEditorProps = Util.ThemedClassName<
  {
    value?: string;
    readonly?: boolean;
    placeholder?: string;
    /** Reports what is wrong with the text, checked against a schema; a new function checks the text again. */
    diagnose?: (text: string) => GraphqlDiagnostic | undefined;
  } & Omit<EditorViewProps, 'initialValue'>
>;

/**
 * Multi-line GraphQL editor with syntax highlighting; the first error `diagnose` reports is underlined.
 */
export const GraphqlEditor = forwardRef<EditorController, GraphqlEditorProps>(
  ({ value, readonly, placeholder, diagnose, ...props }, forwardedRef) => {
    const [controller, setController] = useState<EditorController | null>(null);
    useImperativeHandle(forwardedRef, () => controller ?? noopController, [controller]);

    // The view reads this through a ref, since rebuilding its extensions recreates it and drops the edited text.
    const diagnoseRef = useRef(diagnose);
    const view = controller?.view;
    useLayoutEffect(() => {
      diagnoseRef.current = diagnose;
      view?.dispatch({ effects: refreshGraphqlDiagnostics.of(null) });
    }, [view, diagnose]);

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
      graphql({ diagnose: (text) => diagnoseRef.current?.(text) }),
    ]);

    useEffect(() => {
      view?.dispatch({
        effects: [compartments.basic.reconfigure(basic), compartments.theme.reconfigure(theme)],
      });
    }, [view, compartments, basic, theme]);

    return (
      <Editor.Root ref={setController} extensions={extensions}>
        <Editor.View {...props} initialValue={value} />
      </Editor.Root>
    );
  },
);
