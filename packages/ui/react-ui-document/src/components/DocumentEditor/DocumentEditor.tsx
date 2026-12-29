//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type MouseEvent,
  type PropsWithChildren,
  type RefObject,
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
import { Wordgard } from 'wordgard/editor';
import { GardSelection } from 'wordgard/state';

import { SearchPanelPortal, SelectionPopup } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import type * as Util from '@dxos/react-ui/Util';
import { type SearchPanel } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import {
  type DialogRequest,
  type MountedWidget,
  canCreateComment,
  createBasicExtensions,
  dialogs,
  getWidgetHost,
  mapDialogRequest,
  search,
} from '../../extensions/index.ts';
import { type UseDocumentEditorProps, useDocumentEditor } from '../../hooks/index.ts';
import { toHtml } from '../../util/index.ts';
import {
  type DocumentFormat,
  DocumentToolbar,
  type DocumentToolbarProps,
  type DocumentToolbarState,
} from '../DocumentToolbar/index.ts';
import { type ImageUpload } from '../ImagePicker/index.ts';
import { DialogPopover } from './DialogPopover.tsx';

//
// Context
//

type DocumentEditorContextValue = {
  editor: Wordgard | undefined;
  setEditor: (editor: Wordgard | undefined) => void;
  state: Atom.Writable<DocumentToolbarState>;
  /** How many selections have been made, which tells a new one from one that a transaction carried along. */
  selectionCount: RefObject<number>;
};

const noWidgets: readonly MountedWidget[] = [];
const noSubscription = () => () => {};

const DocumentEditorContext = createContext<DocumentEditorContextValue | undefined>(undefined);

const useDocumentEditorContext = (name: string): DocumentEditorContextValue => {
  const context = useContext(DocumentEditorContext);
  if (!context) {
    throw new Error(`${name} must be used within DocumentEditor.Root`);
  }
  return context;
};

//
// Root
//

type DocumentEditorRootProps = PropsWithChildren;

/** Shares the editor and its toolbar state between the view and the toolbar. */
const DocumentEditorRoot = ({ children }: DocumentEditorRootProps) => {
  const [editor, setEditor] = useState<Wordgard>();
  const state = useMemo(() => Atom.make<DocumentToolbarState>({}).pipe(Atom.keepAlive), []);
  const selectionCount = useRef(0);
  return (
    <DocumentEditorContext.Provider value={{ editor, setEditor, state, selectionCount }}>
      {children}
    </DocumentEditorContext.Provider>
  );
};

DocumentEditorRoot.displayName = 'DocumentEditor.Root';

//
// View
//

export type DocumentEditorController = {
  /** The underlying editor, once mounted. */
  editor: Wordgard | undefined;
  /** The current document as HTML. */
  getHtml: () => string | undefined;
  focus: () => void;
};

type DocumentEditorViewProps = Util.ThemedClassName<
  Omit<UseDocumentEditorProps, 'themeMode'> & {
    /** Called with the document as HTML whenever it changes. */
    onChange?: (html: string) => void;
    /** Stores an image picked in the image form; without it the form takes an address only. */
    onImageUpload?: ImageUpload;
  }
>;

/**
 * Rich text editor backed by Wordgard (https://wordgard.net).
 * Follows the Composer light/dark mode from the theme context; inside a `Root`, it feeds the toolbar.
 */
const DocumentEditorView = forwardRef<DocumentEditorController, DocumentEditorViewProps>(
  ({ classNames, extensions, onChange, onUpdate, onImageUpload, ...props }, forwardedRef) => {
    const themeMode = Hooks.useThemeMode();
    const context = useContext(DocumentEditorContext);
    const registry = useContext(RegistryContext);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    // Link and image dialogs open as popover forms rendered below, instead of Wordgard's own.
    const [request, setRequest] = useState<DialogRequest>();
    // The open form's range, moved through every change made while it is open (e.g., a peer's): the form applies to
    // it, while it shows what it opened with, so a change elsewhere does not reset what is being typed in it.
    const range = useRef<DialogRequest | undefined>(undefined);
    const [searchPanel, setSearchPanel] = useState<SearchPanel>();
    const selectionCount = context?.selectionCount;
    const allExtensions = useMemo(
      () => [
        extensions ?? createBasicExtensions(),
        search({ onPanel: setSearchPanel }),
        dialogs({
          onRequest: (request) => {
            range.current = request;
            setRequest(request);
          },
        }),
        Wordgard.transactionListener.of((transactions) => {
          const current = range.current;
          if (current) {
            range.current = transactions.reduce(
              (request, transaction) =>
                transaction.docChanged ? mapDialogRequest(request, transaction.changes) : request,
              current,
            );
          }
          if (selectionCount) {
            selectionCount.current += transactions.filter(
              ({ selection, startState }) => selection && !selection.eq(startState.selection),
            ).length;
          }
        }),
      ],
      [extensions, selectionCount],
    );

    const { parentRef, editor } = useDocumentEditor({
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

    // A recreated editor holds a new document, which the open form's range was never mapped through.
    useEffect(() => {
      range.current = undefined;
      setRequest(undefined);
    }, [editor]);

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

    // A press outside the text (below it, or in a margin) would leave the focus on the page; it puts the caret at
    // the nearest position instead, as a press in the text does.
    const handleMouseDown = useCallback(
      (event: MouseEvent<HTMLDivElement>) => {
        // Only the bare background: the text, menus and panels handle their own presses.
        const target = event.target;
        const background = target === event.currentTarget || target === editor?.dom || target === editor?.scrollDOM;
        if (!editor || !(target instanceof Element) || event.button !== 0 || event.defaultPrevented || !background) {
          return;
        }
        // A press on a scrollbar scrolls.
        const { offsetX, offsetY } = event.nativeEvent;
        if (offsetX >= target.clientWidth || offsetY >= target.clientHeight) {
          return;
        }
        event.preventDefault();
        // Below the text the nearest position is after the last block, where no caret can stand.
        const { pos, side } = editor.posAtCoords({ x: event.clientX, y: event.clientY });
        editor.focus();
        editor.dispatch({ selection: GardSelection.near(editor.state, pos, side), scrollIntoView: true });
      },
      [editor],
    );

    return (
      <>
        <div
          role='none'
          className={mx('flex flex-col dx-grow w-full', classNames)}
          ref={parentRef}
          onMouseDown={handleMouseDown}
        />
        <DialogPopover
          editor={editor}
          request={request}
          getRange={() => range.current}
          onImageUpload={onImageUpload}
          onClose={() => {
            range.current = undefined;
            setRequest(undefined);
          }}
        />
        <SearchPanelPortal panel={searchPanel} />
        {widgets.map(({ key, dom, element }) => createPortal(element, dom, key))}
      </>
    );
  },
);

DocumentEditorView.displayName = 'DocumentEditor.View';

//
// Toolbar
//

type DocumentEditorToolbarProps = Omit<DocumentToolbarProps, 'state' | 'getEditor'>;

/** The formatting toolbar of the editor in the enclosing `Root`. */
const DocumentEditorToolbar = (props: DocumentEditorToolbarProps) => {
  const { editor, state } = useDocumentEditorContext(DocumentEditorToolbar.displayName);
  const getEditor = useCallback(() => editor, [editor]);
  return <DocumentToolbar {...props} state={state} getEditor={getEditor} />;
};

DocumentEditorToolbar.displayName = 'DocumentEditor.Toolbar';

//
// SelectionToolbar
//

const selectionFormats: readonly DocumentFormat[] = ['strong', 'emphasis', 'link'];

type DocumentEditorSelectionToolbarProps = Util.ThemedClassName<{}>;

/**
 * The actions for selected text, in a popup beside it: comment (in an editor with `comments()`), bold, italic and link.
 * Not shown while the editor is read-only, nor for a selected node (an image, a chip).
 */
const DocumentEditorSelectionToolbar = ({ classNames }: DocumentEditorSelectionToolbarProps) => {
  const { editor, state, selectionCount } = useDocumentEditorContext(DocumentEditorSelectionToolbar.displayName);
  if (!editor) {
    return null;
  }

  return (
    <SelectionPopup
      content={editor.contentDOM}
      scroller={editor.scrollDOM}
      getSelection={() => {
        const { readOnly, selection } = editor.state;
        const selected = !readOnly && selection instanceof GardSelection.Text && !selection.empty;
        // Not the object, which every transaction makes anew, a change of focus included.
        return selected ? selectionCount.current : undefined;
      }}
      data-testid='document.selection-toolbar'
    >
      <SelectionActions classNames={classNames} editor={editor} state={state} />
    </SelectionPopup>
  );
};

DocumentEditorSelectionToolbar.displayName = 'DocumentEditor.SelectionToolbar';

/** Mounted as the popup opens, so it asks the editor then whether it takes comments. */
const SelectionActions = ({
  classNames,
  editor,
  state,
}: DocumentEditorSelectionToolbarProps & { editor: Wordgard } & Pick<DocumentEditorContextValue, 'state'>) => {
  const getEditor = useCallback(() => editor, [editor]);
  return (
    <DocumentToolbar
      alwaysActive
      classNames={classNames}
      state={state}
      getEditor={getEditor}
      showComment={canCreateComment(editor.state)}
      showBlocks={false}
      showFormatting={selectionFormats}
      showLists={false}
      showTables={false}
      showImage={false}
      showHistory={false}
      showSearch={false}
    />
  );
};

//
// DocumentEditor
//

export const DocumentEditor = {
  Root: DocumentEditorRoot,
  View: DocumentEditorView,
  Toolbar: DocumentEditorToolbar,
  SelectionToolbar: DocumentEditorSelectionToolbar,
};

export type {
  DocumentEditorRootProps,
  DocumentEditorSelectionToolbarProps,
  DocumentEditorToolbarProps,
  DocumentEditorViewProps,
};
