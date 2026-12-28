//
// Copyright 2025 DXOS.org
//

import { type EditorState, type Extension } from '@codemirror/state';
import { type EditorView as CodeMirrorView, ViewPlugin } from '@codemirror/view';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type ComponentPropsWithoutRef,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PropsWithChildren,
  Suspense,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { invariant } from '@dxos/invariant';
import type * as Util from '@dxos/react-ui/Util';
import {
  type SearchPanel,
  canCreateComment,
  focusBlockField,
  formattingListener,
  getFormatting,
  getHistoryStatus,
  handleBlockWidgetKey,
  searchPanel,
} from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';
import { isNonNullable } from '@dxos/util';

import {
  EditorMenuProvider,
  type EditorMenuProviderProps,
  type UseEditorMenuProps,
  useEditorMenu,
} from '../EditorMenuProvider/index.ts';
import {
  type EditorToolbarState,
  EditorToolbar as NaturalEditorToolbar,
  EditorToolbarMenu as NaturalEditorToolbarMenu,
  type EditorToolbarMenuProps as NaturalEditorToolbarMenuProps,
  type EditorToolbarProps as NaturalEditorToolbarProps,
  SelectionToolbar as NaturalSelectionToolbar,
} from '../EditorToolbar/index.ts';
import { SearchPanelPortal } from '../SearchBar/index.ts';
import { SelectionPopup } from '../SelectionPopup/index.ts';
import { type EditorController, noopController } from './controller.ts';
import { EditorContextProvider, type EditorContextValue, useEditorContext } from './EditorContext.ts';
import {
  EditorView as NaturalEditorContent,
  type EditorViewProps as NaturalEditorContentProps,
} from './EditorView.tsx';
import { FLOATING_GUTTER, type FloatingSide, floatingTop } from './floating.ts';

//
// Root
//

type EditorRootProps = PropsWithChildren<
  Pick<EditorContextValue, 'extensions' | 'widgets'> &
    Omit<UseEditorMenuProps, 'viewRef'> &
    Pick<EditorMenuProviderProps, 'numItems' | 'searchPlaceholder'> & {
      viewMode?: EditorToolbarState['viewMode'];
    }
>;

/**
 * Root component for the Editor compound component.
 * Provides context for all child components and manages the editor controller state.
 */
const EditorRoot = forwardRef<EditorController | null, EditorRootProps>(
  (
    { children, extensions: extensionsProp, widgets, viewMode, numItems, searchPlaceholder, ...props },
    forwardedRef,
  ) => {
    // TODO(wittjosiah): Including initialState in the deps causes reactivity issues.
    const state = useMemo(() => Atom.make<EditorToolbarState>({ viewMode }), [viewMode]);

    // TODO(burdon): Consider lighter-weight approach if EditorMenuProvider is not needed.
    const { groupsRef, extension, ...menuProps } = useEditorMenu(props);
    const [panel, setPanel] = useState<SearchPanel>();
    const searchExtension = useMemo(() => searchPanel(setPanel), []);
    const extensions = useMemo(
      () => [extension, searchExtension, extensionsProp].filter(isNonNullable).flat(),
      [extension, searchExtension, extensionsProp],
    );

    // External controller.
    const [controller, setController] = useState<EditorController>(noopController);
    useImperativeHandle(forwardedRef, () => controller, [controller]);
    const getView = useCallback(() => controller?.view ?? null, [controller]);

    return (
      <EditorContextProvider
        controller={controller}
        setController={setController}
        extensions={extensions}
        widgets={widgets}
        state={state}
      >
        <EditorMenuProvider
          getView={getView}
          groups={groupsRef.current}
          numItems={numItems}
          searchPlaceholder={searchPlaceholder}
          {...menuProps}
        >
          {children}
          <SearchPanelPortal panel={panel} />
        </EditorMenuProvider>
      </EditorContextProvider>
    );
  },
);

EditorRoot.displayName = 'Editor.Root';

//
// Content
//

const EDITOR_CONTENT_NAME = 'Editor.Content';

type EditorContentProps = Util.ThemedClassName<PropsWithChildren<{}>>;

/**
 * Content component that wraps the toolbar and editor view area.
 */
const EditorContent = ({ classNames, children }: EditorContentProps) => {
  return <div className={mx('grid grid-rows-[min-content_1fr] h-full overflow-hidden', classNames)}>{children}</div>;
};

EditorContent.displayName = EDITOR_CONTENT_NAME;

//
// View
//

const EDITOR_VIEW_NAME = 'Editor.View';

type EditorViewProps = Omit<NaturalEditorContentProps, 'ref'>;

/**
 * View component that renders the actual CodeMirror editor.
 * Automatically registers the editor controller with the context.
 */
const EditorView = ({ extensions: providedExtensions, ...props }: EditorViewProps) => {
  const { extensions: additionalExtensions = [], state, setController } = useEditorContext(EDITOR_VIEW_NAME);
  const registry = useContext(RegistryContext);
  // The toolbars of this editor show the formatting at the selection.
  const formatting = useMemo(() => {
    const publish = (formatting: Partial<EditorToolbarState>) =>
      registry.set(state, { ...registry.get(state), ...formatting });
    return [
      // The listener reports a change only, so the formatting the document opens with is published here.
      ViewPlugin.define((view) => {
        publish({ ...getFormatting(view.state), ...getHistoryStatus(view.state), readOnly: view.state.readOnly });
        return {
          update: ({ state, startState }) => {
            if (state.readOnly !== startState.readOnly) {
              publish({ readOnly: state.readOnly });
            }
          },
        };
      }),
      formattingListener(publish),
    ];
  }, [registry, state]);
  const extensions = useMemo(
    () => [additionalExtensions, formatting, providedExtensions].filter(isNonNullable).flat(),
    [providedExtensions, additionalExtensions, formatting],
  );

  return <NaturalEditorContent {...props} extensions={extensions} ref={setController} />;
};

EditorView.displayName = EDITOR_VIEW_NAME;

//
// Toolbar
//

const EDITOR_TOOLBAR_NAME = 'Editor.Toolbar';

type EditorToolbarProps = Omit<NaturalEditorToolbarProps, 'getView' | 'state'>;

/**
 * Toolbar component that provides editor formatting and control actions.
 * Automatically connects to the editor view through context.
 */
const EditorToolbar = (props: EditorToolbarProps) => {
  const { controller, state } = useEditorContext(EDITOR_TOOLBAR_NAME);
  const getView = useCallback(() => {
    invariant(controller?.view);
    return controller?.view;
  }, [controller]);

  return <NaturalEditorToolbar {...props} getView={getView} state={state} />;
};

EditorToolbar.displayName = EDITOR_TOOLBAR_NAME;

//
// ToolbarMenu
//

const EDITOR_TOOLBAR_MENU_NAME = 'Editor.ToolbarMenu';

type EditorToolbarMenuProps = Omit<NaturalEditorToolbarMenuProps, 'getView' | 'state'>;

/**
 * The toolbar's actions as a menu opened from its trigger (the child), for where a toolbar does not fit.
 * Connects to the editor view through context, as `Editor.Toolbar` does.
 */
const EditorToolbarMenu = (props: EditorToolbarMenuProps) => {
  const { controller, state } = useEditorContext(EDITOR_TOOLBAR_MENU_NAME);
  const getView = useCallback(() => {
    invariant(controller?.view);
    return controller?.view;
  }, [controller]);

  return <NaturalEditorToolbarMenu {...props} getView={getView} state={state} />;
};

EditorToolbarMenu.displayName = EDITOR_TOOLBAR_MENU_NAME;

//
// FloatingToolbar
//

const EDITOR_FLOATING_TOOLBAR_NAME = 'Editor.FloatingToolbar';

/** Popups: focus in one keeps an open toolbar open, since the toolbar and its menus are popups. */
const POPUP_SELECTOR = '[data-surface="popup"]';

type EditorFloatingToolbarProps = Omit<EditorToolbarProps, 'attendableId' | 'alwaysActive'> & {
  /** The side of the editor the toolbar stands at; it takes the other side when this one has no room. */
  side?: FloatingSide;
  /** The box the toolbar has room in, where that is less than the window: one whose surroundings it must not cover. */
  boundary?: Element | null;
};

/**
 * The toolbar in a popup beside the editor while focus is in the editor, the toolbar or a menu it opened, for an
 * editor with no room for one of its own. A press on it leaves focus, and so the selection, in the editor; it is no
 * dismissable layer, so Escape reaches what it would without it.
 */
const EditorFloatingToolbar = ({ classNames, side = 'top', boundary, ...props }: EditorFloatingToolbarProps) => {
  const { controller, state } = useEditorContext(EDITOR_FLOATING_TOOLBAR_NAME);
  const view = controller?.view ?? null;
  const getView = useCallback(() => {
    invariant(controller?.view);
    return controller.view;
  }, [controller]);

  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!view) {
      setOpen(false);
      return;
    }
    const document = view.dom.ownerDocument;
    const update = () => {
      const active = document.activeElement;
      setOpen((open) => !!active && (view.dom.contains(active) || (open && !!active.closest(POPUP_SELECTOR))));
    };
    // A frame later: focus passes through the body on its way between the editor, the toolbar and a menu.
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
    };
  }, [view]);

  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const window = view?.dom.ownerDocument.defaultView;
    if (!view || !window || !element) {
      setPosition(undefined);
      return;
    }
    // Measured every frame while shown: an editor is moved by scrolling and by layout it is no part of, which no
    // observer of the editor reports.
    let frame = 0;
    const place = () => {
      const anchor = view.dom.getBoundingClientRect();
      const { width, height } = element.getBoundingClientRect();
      const bounds = boundary?.getBoundingClientRect();
      const top = floatingTop({ side, anchor, height, viewport: window.innerHeight, bounds });
      // Within the boundary and the window both, from the start of that room where the toolbar is wider than it.
      const start = Math.max(FLOATING_GUTTER, bounds?.left ?? 0);
      const end = Math.min(window.innerWidth - FLOATING_GUTTER, bounds?.right ?? window.innerWidth);
      const left = Math.max(start, Math.min(anchor.left, end - width));
      setPosition((position) => (position?.left === left && position.top === top ? position : { left, top }));
      frame = window.requestAnimationFrame(place);
    };
    place();
    return () => window.cancelAnimationFrame(frame);
  }, [view, element, side, boundary]);

  if (!view || !open) {
    return null;
  }

  // The focus the keyboard brings from the editor or moves along the toolbar stays; what a closing menu hands back
  // to its trigger is the editor's. A menu's content is a popup of its own whose events reach here all the same.
  const handleFocus = ({ currentTarget, target, relatedTarget }: FocusEvent<HTMLDivElement>) => {
    const from = relatedTarget instanceof Node ? relatedTarget : null;
    const kept = !!from && (currentTarget.contains(from) || view.dom.contains(from));
    if (currentTarget.contains(target) && !kept) {
      view.focus();
    }
  };

  // An action is done to the text, which is typed in next; a button that opens a menu has done nothing yet.
  const handleClick = ({ currentTarget, target }: MouseEvent<HTMLDivElement>) => {
    if (target instanceof Element && currentTarget.contains(target) && !target.closest('[aria-haspopup]')) {
      view.focus();
    }
  };

  return createPortal(
    <div
      data-surface='popup'
      data-testid='editor.floating-toolbar'
      // Hidden until it is placed, so it is never seen at the window's corner.
      className={mx('dx-popup fixed p-0 max-w-[calc(100vw-0.5rem)]', !position && 'invisible')}
      style={position}
      onMouseDown={(event) => event.preventDefault()}
      onFocus={handleFocus}
      onClick={handleClick}
      ref={setElement}
    >
      <NaturalEditorToolbar {...props} alwaysActive classNames={classNames} getView={getView} state={state} />
    </div>,
    view.dom.ownerDocument.body,
  );
};

EditorFloatingToolbar.displayName = EDITOR_FLOATING_TOOLBAR_NAME;

//
// SelectionToolbar
//

const EDITOR_SELECTION_TOOLBAR_NAME = 'Editor.SelectionToolbar';

type EditorSelectionToolbarProps = Util.ThemedClassName<{}>;

/**
 * The actions for selected text, in a popup beside it: comment (in an editor with `comments()`), bold, italic and link.
 * Not shown while the editor is read-only.
 */
const EditorSelectionToolbar = ({ classNames }: EditorSelectionToolbarProps) => {
  const { controller, state } = useEditorContext(EDITOR_SELECTION_TOOLBAR_NAME);
  const view = controller?.view;
  if (!view) {
    return null;
  }

  return (
    <SelectionPopup
      content={view.contentDOM}
      scroller={view.scrollDOM}
      getSelection={() => {
        const { readOnly, selection } = view.state;
        return readOnly || selection.main.empty ? undefined : selection.main;
      }}
      data-testid='editor.selection-toolbar'
    >
      <EditorSelectionActions classNames={classNames} view={view} state={state} />
    </SelectionPopup>
  );
};

EditorSelectionToolbar.displayName = EDITOR_SELECTION_TOOLBAR_NAME;

/** Mounted as the popup opens, so it asks the editor then whether it takes comments. */
const EditorSelectionActions = ({
  classNames,
  view,
  state,
}: EditorSelectionToolbarProps & { view: CodeMirrorView } & Pick<EditorContextValue, 'state'>) => {
  const getView = useCallback(() => view, [view]);
  return (
    <NaturalSelectionToolbar
      classNames={classNames}
      state={state}
      getView={getView}
      showComment={canCreateComment(view.state)}
    />
  );
};

//
// Blocks
//

const EDITOR_BLOCKS_NAME = 'Editor.Blocks';

/**
 * Renders the xmlTags widget portals (embedded blocks) contributed via the editor's `setWidgets`
 * callback. Place inside `Editor.Root`; the widgets come from context (pass them to `Editor.Root`).
 */
const EditorBlocks = () => {
  const { widgets = [] } = useEditorContext(EDITOR_BLOCKS_NAME);
  return (
    <>
      {widgets.map(({ id, root, Component, props }) => (
        <div key={id} data-testid='editor.blocks.portal'>
          {/* Per-portal boundary: a block that suspends (capability wait, lazy surface module) must
              not hold the surrounding editor tree un-committed — that made embeds invisible until
              a view-mode toggle rebuilt everything. */}
          {createPortal(
            <Suspense fallback={null}>
              <Component {...props} />
            </Suspense>,
            root,
          )}
        </div>
      ))}
    </>
  );
};

EditorBlocks.displayName = EDITOR_BLOCKS_NAME;

//
// BlockFrame
//

const EDITOR_BLOCK_FRAME_NAME = 'Editor.BlockFrame';

/** What Enter on a selected block focuses: its first enabled field, or else its first control. */
const ENTER_TARGETS = [
  ':is(input, textarea, select):not(:disabled), [contenteditable="true"]',
  'button:not(:disabled), [tabindex]:not([tabindex="-1"])',
];

type EditorBlockFrameProps = Util.ThemedClassName<ComponentPropsWithoutRef<'div'>> & {
  /** The editor the block is in, for the keys that act on its document; Enter and Escape need none. */
  view?: CodeMirrorView | null;
  /** Whether the block has attention; until it does, its keys reach the editor. */
  attended: boolean;
};

/**
 * The frame of an embedded block: it takes focus for the block, which selects it and shows the focus ring, and while
 * selected it answers the editor's block keys (`handleBlockWidgetKey`). Enter goes into the block, Escape inside it
 * selects it again unless the block consumes it (`preventDefault`), and while attended no key leaves it. A click on
 * anything but a button selects it.
 */
const EditorBlockFrame = forwardRef<HTMLDivElement, EditorBlockFrameProps>(
  ({ classNames, children, view, attended, ...props }, forwardedRef) => {
    const handleMouseDown = useCallback(
      (event: MouseEvent<HTMLDivElement>) => {
        if (!attended && !(event.target instanceof Element && event.target.closest('button'))) {
          event.currentTarget.focus();
        }
      },
      [attended],
    );

    const handleKeyDown = useCallback(
      (event: KeyboardEvent<HTMLDivElement>) => {
        if (!attended) {
          return;
        }
        event.stopPropagation();
        const frame = event.currentTarget;
        if (event.defaultPrevented) {
          return;
        }
        if (event.target !== frame) {
          if (event.key === 'Escape') {
            event.preventDefault();
            frame.focus();
          }
          return;
        }
        if (event.key === 'Enter') {
          const target = ENTER_TARGETS.map((selector) => frame.querySelector<HTMLElement>(selector)).find(Boolean);
          if (target) {
            event.preventDefault();
            focusBlockField(target);
          }
        } else if (view && handleBlockWidgetKey(view, frame, event)) {
          event.preventDefault();
        }
      },
      [attended, view],
    );

    const handleKeyUp = useCallback(
      (event: KeyboardEvent<HTMLDivElement>) => {
        if (attended) {
          event.stopPropagation();
        }
      },
      [attended],
    );

    return (
      <div
        {...props}
        ref={forwardedRef}
        tabIndex={0}
        // `white-space` is reset: the editor's `break-spaces` would otherwise lay out the block's template whitespace.
        className={mx('dx-focus-item rounded-md whitespace-normal', classNames)}
        onMouseDown={handleMouseDown}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
      >
        {children}
      </div>
    );
  },
);

EditorBlockFrame.displayName = EDITOR_BLOCK_FRAME_NAME;

//
// Diagnostics
//

const EDITOR_DIAGNOSTICS_NAME = 'Editor.Diagnostics';

/** Rough leaf count of a (recursively nested) CodeMirror extension tree. */
const countExtensions = (extension: Extension | undefined): number =>
  extension == null
    ? 0
    : Array.isArray(extension)
      ? extension.reduce((sum, child) => sum + countExtensions(child), 0)
      : 1;

type EditorDiagnosticsProps = Util.ThemedClassName<{}>;

/**
 * Developer panel showing live editor state read from the CodeMirror `EditorState` (document size,
 * selection, viewport, configured-extension count). A debugging aid — gate it behind a dev/debug
 * setting; unrelated to `@codemirror/lint` diagnostics. Place inside `Editor.Root`, below the content.
 */
const EditorDiagnostics = ({ classNames }: EditorDiagnosticsProps) => {
  const { controller, extensions } = useEditorContext(EDITOR_DIAGNOSTICS_NAME);
  const view = controller?.view ?? null;
  // `EditorState` is immutable (a new object per transaction), so a reference change signals an update.
  // Poll on animation frames while mounted — self-contained (no injected updateListener) and re-renders
  // only when the state actually changes; catches programmatic transactions too.
  const [, setRevision] = useState(0);
  const lastState = useRef<EditorState | null>(null);
  useEffect(() => {
    if (!view) {
      return;
    }
    let frame = 0;
    const tick = () => {
      if (view.state !== lastState.current) {
        lastState.current = view.state;
        setRevision((revision) => revision + 1);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [view]);

  if (!view) {
    return null;
  }

  const { state } = view;
  const { doc, selection } = state;
  const { main } = selection;
  const head = doc.lineAt(main.head);
  // The context holds the extensions passed to `Root`; count leaves (CodeMirror does not expose the
  // resolved extension set at runtime, so this is the configured, not the active, count).
  const extensionCount = countExtensions(extensions);
  const item = (label: string, value: string | number) => (
    <span>
      <span className='text-fg-subtle'>{label} </span>
      {value}
    </span>
  );

  return (
    <div
      className={mx(
        'flex flex-wrap gap-x-4 gap-y-0.5 border-bs border-separator px-2 py-1 text-xs font-mono text-fg-muted',
        classNames,
      )}
      data-testid='editor.diagnostics'
    >
      {item('chars', doc.length)}
      {item('lines', doc.lines)}
      {item(
        'cursor',
        main.empty ? `${head.number}:${main.head - head.from + 1}` : `${main.from}–${main.to} (${main.to - main.from})`,
      )}
      {selection.ranges.length > 1 && item('ranges', selection.ranges.length)}
      {item('viewport', `${view.viewport.from}–${view.viewport.to}`)}
      {item('mode', state.readOnly ? 'read-only' : 'editable')}
      {item('extensions', extensionCount)}
    </div>
  );
};

EditorDiagnostics.displayName = EDITOR_DIAGNOSTICS_NAME;

//
// Editor
//

export const Editor = {
  Root: EditorRoot,
  Toolbar: EditorToolbar,
  FloatingToolbar: EditorFloatingToolbar,
  SelectionToolbar: EditorSelectionToolbar,
  ToolbarMenu: EditorToolbarMenu,
  Content: EditorContent,
  View: EditorView,
  Blocks: EditorBlocks,
  BlockFrame: EditorBlockFrame,
  Diagnostics: EditorDiagnostics,
};

export type {
  EditorBlockFrameProps,
  EditorContentProps,
  EditorController,
  EditorFloatingToolbarProps,
  EditorRootProps,
  EditorSelectionToolbarProps,
  EditorToolbarMenuProps,
  EditorToolbarProps,
  EditorToolbarState,
  EditorViewProps,
};
