//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type PropsWithChildren,
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { type Wordgard } from 'wordgard/editor';

import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { type DialogRequest, type MountedWidget, dialogs, getWidgetHost } from '../../extensions/index.ts';
import { type UseWordgardProps, useWordgard } from '../../hooks/index.ts';
import { toHtml } from '../../util/index.ts';
import { WordgardToolbar, type WordgardToolbarProps, type WordgardToolbarState } from '../WordgardToolbar/index.ts';
import { DialogPopover } from './DialogPopover.tsx';

//
// Context
//

type WordgardContextValue = {
  editor: Wordgard | undefined;
  setEditor: (editor: Wordgard | undefined) => void;
  state: Atom.Writable<WordgardToolbarState>;
};

const noWidgets: readonly MountedWidget[] = [];
const noSubscription = () => () => {};

const WordgardContext = createContext<WordgardContextValue | undefined>(undefined);

const useWordgardContext = (name: string): WordgardContextValue => {
  const context = useContext(WordgardContext);
  if (!context) {
    throw new Error(`${name} must be used within WordgardEditor.Root`);
  }
  return context;
};

//
// Root
//

type WordgardEditorRootProps = PropsWithChildren;

/** Shares the editor and its toolbar state between the view and the toolbar. */
const WordgardEditorRoot = ({ children }: WordgardEditorRootProps) => {
  const [editor, setEditor] = useState<Wordgard>();
  const state = useMemo(() => Atom.make<WordgardToolbarState>({}).pipe(Atom.keepAlive), []);
  return <WordgardContext.Provider value={{ editor, setEditor, state }}>{children}</WordgardContext.Provider>;
};

WordgardEditorRoot.displayName = 'WordgardEditor.Root';

//
// View
//

export type WordgardEditorController = {
  /** The underlying editor, once mounted. */
  editor: Wordgard | undefined;
  /** The current document as HTML. */
  getHtml: () => string | undefined;
  focus: () => void;
};

type WordgardEditorViewProps = Util.ThemedClassName<
  Omit<UseWordgardProps, 'themeMode'> & {
    /** Called with the document as HTML whenever it changes. */
    onChange?: (html: string) => void;
  }
>;

/**
 * Rich text editor backed by Wordgard (https://wordgard.net).
 * Follows the Composer light/dark mode from the theme context; inside a `Root`, it feeds the toolbar.
 */
const WordgardEditorView = forwardRef<WordgardEditorController, WordgardEditorViewProps>(
  ({ classNames, extensions, onChange, onUpdate, ...props }, forwardedRef) => {
    const themeMode = Hooks.useThemeMode();
    const context = useContext(WordgardContext);
    const registry = useContext(RegistryContext);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    // Link and image dialogs open as popover forms rendered below, instead of Wordgard's own.
    const [request, setRequest] = useState<DialogRequest>();
    const allExtensions = useMemo(() => [extensions ?? [], dialogs({ onRequest: setRequest })], [extensions]);

    const { parentRef, editor } = useWordgard({
      ...props,
      extensions: allExtensions,
      themeMode,
      onUpdate: (update) => {
        onUpdate?.(update);
        getWidgetHost(update.editor).update();
        if (context) {
          registry.set(context.state, { state: update.state, editable: update.editor.editable });
        }
        if (update.docChanged && onChangeRef.current) {
          onChangeRef.current(toHtml(update.state));
        }
      },
    });

    // The listener reports changes only, so the state the editor opens with is published here.
    const setEditor = context?.setEditor;
    const stateAtom = context?.state;
    useEffect(() => {
      setEditor?.(editor);
      if (editor && stateAtom) {
        registry.set(stateAtom, { state: editor.state, editable: editor.editable });
      }
    }, [editor, setEditor, stateAtom, registry]);

    // React widgets (tables, embeds) are drawn by the editor and rendered here, into their elements.
    const host = useMemo(() => (editor ? getWidgetHost(editor) : undefined), [editor]);
    const widgets = useSyncExternalStore(host?.subscribe ?? noSubscription, () => host?.widgets ?? noWidgets);

    useImperativeHandle(
      forwardedRef,
      () => ({
        editor,
        getHtml: () => (editor ? toHtml(editor.state) : undefined),
        focus: () => editor?.focus(),
      }),
      [editor],
    );

    return (
      <>
        <div role='none' className={mx('flex flex-col dx-grow w-full', classNames)} ref={parentRef} />
        <DialogPopover editor={editor} request={request} onClose={() => setRequest(undefined)} />
        {widgets.map(({ key, dom, element }) => createPortal(element, dom, key))}
      </>
    );
  },
);

WordgardEditorView.displayName = 'WordgardEditor.View';

//
// Toolbar
//

type WordgardEditorToolbarProps = Omit<WordgardToolbarProps, 'state' | 'getEditor'>;

/** The formatting toolbar of the editor in the enclosing `Root`. */
const WordgardEditorToolbar = (props: WordgardEditorToolbarProps) => {
  const { editor, state } = useWordgardContext(WordgardEditorToolbar.displayName);
  const getEditor = useCallback(() => editor, [editor]);
  return <WordgardToolbar {...props} state={state} getEditor={getEditor} />;
};

WordgardEditorToolbar.displayName = 'WordgardEditor.Toolbar';

//
// WordgardEditor
//

export const WordgardEditor = {
  Root: WordgardEditorRoot,
  View: WordgardEditorView,
  Toolbar: WordgardEditorToolbar,
};

export type { WordgardEditorRootProps, WordgardEditorToolbarProps, WordgardEditorViewProps };
