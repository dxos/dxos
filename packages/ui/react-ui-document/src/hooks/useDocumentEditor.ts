//
// Copyright 2026 DXOS.org
//

import { type DependencyList, useEffect, useMemo, useRef, useState } from 'react';
import { Wordgard } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { type ThemeMode } from '@dxos/ui-types';

import {
  type ThemeExtensionsOptions,
  createBasicExtensions,
  createThemeExtensions,
  escapeFocus,
  returnFocus,
} from '../extensions/index.ts';

export type UseDocumentEditorProps = {
  /** Initial document (HTML, a document, or a function of the schema, e.g. `automergeDoc`); read once when the editor is created. */
  initialValue?: GardState.Spec['doc'];
  /** Configuration (schema, history, menus, etc.); changing it recreates the editor. Defaults to the basic extensions. */
  extensions?: GardState.Extension;
  themeMode?: ThemeMode;
  /** Fixed height with internal scrolling; by default the editor fills its container. */
  height?: ThemeExtensionsOptions['height'];
  readOnly?: boolean;
  autoFocus?: boolean;
  /** Called after every update (document, selection or focus). */
  onUpdate?: (update: Wordgard.Update) => void;
};

export type UseDocumentEditor = {
  parentRef: (element: HTMLElement | null) => void;
  editor: Wordgard | undefined;
};

const editable = (readOnly: boolean): GardState.Extension => [
  Wordgard.editable.of(!readOnly),
  GardState.readOnly.of(readOnly),
];

/**
 * Creates a Wordgard editor inside the element given to `parentRef`.
 * The theme and editability are held in compartments so they change without recreating the editor.
 */
export const useDocumentEditor = (
  { initialValue, extensions, themeMode, height, readOnly = false, autoFocus, onUpdate }: UseDocumentEditorProps,
  deps: DependencyList = [],
): UseDocumentEditor => {
  const [parent, setParent] = useState<HTMLElement | null>(null);
  const [editor, setEditor] = useState<Wordgard>();
  const compartments = useMemo(
    () => ({ theme: GardState.Compartment.define('theme'), editable: GardState.Compartment.define('editable') }),
    [],
  );

  // Read through refs so a new callback or value each render does not recreate the editor (and drop focus).
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const settings = useRef({ initialValue, themeMode, height, readOnly, autoFocus });
  settings.current = { initialValue, themeMode, height, readOnly, autoFocus };

  useEffect(() => {
    if (!parent) {
      return;
    }

    const { initialValue, themeMode, height, readOnly, autoFocus } = settings.current;
    const instance = Wordgard.create({
      parent,
      doc: initialValue,
      config: [
        extensions ?? createBasicExtensions(),
        compartments.theme.of(createThemeExtensions({ themeMode, height })),
        compartments.editable.of(editable(readOnly)),
        escapeFocus(),
        Wordgard.updateListener.of((update) => onUpdateRef.current?.(update)),
      ],
    });

    setEditor(instance);
    if (autoFocus) {
      instance.focus();
    }
    const disposeReturnFocus = returnFocus(instance);

    // Wordgard has no destroy method; detaching its custom element disconnects it.
    return () => {
      disposeReturnFocus();
      instance.dom.remove();
      setEditor(undefined);
    };
  }, [parent, extensions, compartments, ...deps]);

  useEffect(() => {
    editor?.dispatch({ effects: compartments.theme.reconfigure(createThemeExtensions({ themeMode, height })) });
  }, [editor, compartments, themeMode, height]);

  useEffect(() => {
    editor?.dispatch({ effects: compartments.editable.reconfigure(editable(readOnly)) });
  }, [editor, compartments, readOnly]);

  return { parentRef: setParent, editor };
};
