//
// Copyright 2024 DXOS.org
//

import { autocompletion, completionKeymap } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle } from '@codemirror/language';
import { lintKeymap } from '@codemirror/lint';
import { Compartment, EditorState, type Extension, Prec } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { type VirtualTypeScriptEnvironment } from '@typescript/vfs';
import { continueKeymap } from '@valtown/codemirror-continue';
import { type HoverInfo, tsAutocomplete, tsFacet, tsHover, tsLinter, tsSync } from '@valtown/codemirror-ts';
import React, { useEffect, useState } from 'react';

import { composeRefs } from '@dxos/react-hooks';
import { type UseTextEditorProps, useTextEditor } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';
import { Domino } from '@dxos/ui';
import {
  type BasicExtensionsOptions,
  InputModeExtensions,
  createBasicExtensions,
  createThemeExtensions,
  defaultStyles,
} from '@dxos/ui-editor';
import { type EditorInputMode } from '@dxos/ui-editor/types';
import { type ThemeMode } from '@dxos/ui-types';
import { isNonNullable } from '@dxos/util';

export type TypescriptEditorProps = Util.ThemedClassName<
  {
    id: string;
    role?: string;
    inputMode?: EditorInputMode;
    toolbar?: boolean;
    env?: VirtualTypeScriptEnvironment;
    options?: BasicExtensionsOptions;
  } & Pick<UseTextEditorProps, 'initialValue' | 'extensions' | 'scrollTo' | 'selection'>
>;

export const TypescriptEditor = Util.composable<HTMLDivElement, TypescriptEditorProps>(
  (
    {
      classNames,
      id,
      role = 'article',
      inputMode = 'vscode',
      env,
      options,
      initialValue,
      extensions,
      scrollTo,
      selection,
      ...props
    },
    forwardedRef,
  ) => {
    const themeMode = Hooks.useThemeMode();
    const readOnly = options?.readOnly === true;
    // Reconfigured in place: rebuilding the editor would reset unbound text to `initialValue`.
    const [readOnlySetting] = useState(() => new Compartment());
    const { parentRef, focusAttributes, view } = useTextEditor(
      () => ({
        id,
        initialValue,
        selection,
        scrollTo,
        extensions: [
          extensions,
          createThemeExtensions({
            monospace: true,
            themeMode,
            syntaxHighlighting: true,
          }),
          createBasicExtensions({
            highlightActiveLine: true,
            indentWithTab: true,
            lineNumbers: true,
            lineWrapping: false,
            scrollPastEnd: role === 'article',
            search: true,
            ...options,
            readOnly: undefined,
          }),
          readOnlySetting.of(readOnlyExtensions(readOnly)),

          InputModeExtensions[inputMode],
          javascript({ typescript: true }),
          autocompletion({ override: env ? [tsAutocomplete()] : undefined }),

          // Continues block comments when pressing Enter.
          Prec.high(keymap.of(continueKeymap)),
          keymap.of(completionKeymap),
          keymap.of(lintKeymap),

          // https://github.com/val-town/codemirror-ts
          env && [
            // TODO(burdon): Fix type.
            tsFacet.of({ env: env as any, path: `./src/${id}.ts` }),
            tsSync(),
            tsLinter(),
            tsHover({ renderTooltip: createTooltipRenderer(themeMode) }),
          ],
        ].filter(isNonNullable),
      }),
      [themeMode, id, extensions, inputMode, selection, scrollTo, env],
    );
    useEffect(() => {
      view?.dispatch({ effects: readOnlySetting.reconfigure(readOnlyExtensions(readOnly)) });
    }, [view, readOnly]);

    return (
      <div
        {...Util.composableProps(props, { classNames, ...focusAttributes })}
        ref={composeRefs(parentRef, forwardedRef)}
      />
    );
  },
);

/** As `createBasicExtensions` applies `readOnly`: the user's edits are refused; programmatic writes still pass. */
const readOnlyExtensions = (readOnly: boolean): Extension => [
  EditorState.readOnly.of(readOnly),
  readOnly
    ? EditorState.transactionFilter.of((tr) =>
        tr.docChanged &&
        (tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo'))
          ? []
          : tr,
      )
    : [],
];

// TODO(burdon): Factor out (react-ui-editor).
const createTooltipRenderer = (themeMode: ThemeMode) => {
  const theme = HighlightStyle.define(themeMode === 'dark' ? defaultStyles.dark : defaultStyles.light);

  const classFromKind = (_kind: string) => {
    // E.g., localName, methodName, parameterName, etc.
    const kind = _kind.endsWith('Name') ? 'name' : _kind;
    const validTag = kind in tags;
    if (!validTag) {
      return '';
    }

    const tag = tags[kind as keyof typeof tags];
    if (typeof tag === 'function') {
      return '';
    }

    return theme.style([tag]) ?? '';
  };

  return (info: HoverInfo) => {
    const children =
      info.quickInfo?.displayParts?.map(({ kind, text }) =>
        Domino.of('span').classNames(classFromKind(kind)).text(text),
      ) ?? [];
    return {
      dom: Domino.of('div')
        .classNames('xs:max-w-80 max-w-lg p-1 dx-base-surface rounded-sm border border-separator')
        .append(...children).root,
    };
  };
};

export default TypescriptEditor;
