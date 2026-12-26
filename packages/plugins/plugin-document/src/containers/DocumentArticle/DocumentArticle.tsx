//
// Copyright 2024 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import React, { forwardRef, useCallback, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as SettingsOperation from '@dxos/app-toolkit/SettingsOperation';
import * as UrlResolution from '@dxos/app-toolkit/UrlResolution';
import { Obj } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useIdentity } from '@dxos/halo-react';
import { log } from '@dxos/log';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { ViewState } from '@dxos/react-ui-attention';
import {
  Editor,
  type EditorMenuGroup,
  type ViewModeItem,
  defaultViewModeItems,
  useEditorContext,
} from '@dxos/react-ui-editor';
import { graphActions, isToolbarAction } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { Text } from '@dxos/schema';
import { Merge } from '@dxos/util';

import { DocumentMenu, MarkdownEditor, MarkdownEditorProvider, type MarkdownEditorProviderProps } from '#components';
import { useContextMenuActions, useGrammarChecker, useLinkQuery, useProofing } from '#hooks';
import { Markdown, MarkdownCapabilities } from '#types';

import { mergeConflicts, pluginFences } from '../../extensions/index.ts';
import { proofing } from '../../extensions/proofing/index.ts';
import { MarkdownNamespace } from '../../namespace.ts';

// Stands in for the enabled set outside a plugin manager (stories, tests), where nothing can be offered.
const noPlugins = Atom.make<readonly string[]>([]);

/**
 * Built-in binding when no {@link MarkdownCapabilities.EditorBindingHook} is contributed: bind the
 * object directly, no review affordances. The review mode is kept locally so contributed view-mode
 * entries (e.g. Suggesting) still toggle without a versioning host.
 */
const useDefaultEditorBinding: MarkdownCapabilities.UseEditorBinding = ({ object, viewMode, onViewModeChange }) => {
  const text = useResolveRef(
    Obj.instanceOf(Markdown.Document, object) ? object.content : Obj.instanceOf(Text.Text, object) ? object : undefined,
  );
  // Contributed review modes have no host here; remember the active one so its entry still checks.
  const [activeReviewMode, setActiveReviewMode] = useState<MarkdownCapabilities.ReviewMode | undefined>(undefined);
  const selectViewMode = useCallback(
    (selection: MarkdownCapabilities.ViewModeSelection) => {
      if (selection.kind === 'builtin') {
        setActiveReviewMode(undefined);
        onViewModeChange?.(selection.viewMode);
      } else {
        setActiveReviewMode(selection.reviewMode);
        // Contributed modes are editable postures: step off a stale readonly view mode (mirrors
        // `applyViewModeSelection` in the review binding) or the mode reads active but cannot type.
        if (viewMode === 'readonly') {
          onViewModeChange?.('source');
        }
      }
    },
    [onViewModeChange, viewMode],
  );
  return {
    subject: object,
    initialValue: text?.content,
    key: 'current',
    viewMode,
    loading: false,
    ambient: true,
    selectViewMode,
    activeReviewMode,
  };
};

/**
 * Calls the (single) binding hook through a component boundary so a change in which hook is
 * contributed remounts the boundary rather than violating the rules of hooks.
 */
// TODO(burdon): Review this mechanism.
const BindingBoundary = ({
  useBinding,
  props,
  children,
}: {
  useBinding: MarkdownCapabilities.UseEditorBinding;
  props: Parameters<MarkdownCapabilities.UseEditorBinding>[0];
  children: (binding: MarkdownCapabilities.EditorBinding) => React.ReactNode;
}) => <>{children(useBinding(props))}</>;

// Mints a stable boundary key per hook identity: a REPLACED contribution (not just added/removed)
// must also remount the boundary, or the new hook would run against the old hook's state order.
const bindingKeys = new WeakMap<MarkdownCapabilities.UseEditorBinding, number>();
let nextBindingKey = 0;
const bindingKeyOf = (hook: MarkdownCapabilities.UseEditorBinding): string => {
  let key = bindingKeys.get(hook);
  if (key === undefined) {
    key = ++nextBindingKey;
    bindingKeys.set(hook, key);
  }
  return `binding-${key}`;
};

export type DocumentArticleProps = AppSurface.ObjectArticleProps<
  Markdown.Document | Text.Text,
  Merge<
    {
      id: string;
      settings: Markdown.Settings;
      viewState?: ViewState.Manager;
      /** Overrides the default navigation when an internal link resolves to a node. */
      onSelectObject?: (objectId: string) => void;
    },
    Pick<MarkdownCapabilities.MarkdownPluginState, 'extensionProviders'>,
    Pick<MarkdownEditorProviderProps, 'viewMode' | 'onViewModeChange' | 'editorStateStore'>
  >
>;

export const DocumentArticle = forwardRef<HTMLDivElement, DocumentArticleProps>((props, forwardedRef) => {
  const { subject: object, id, settings, viewMode } = props;
  // At most one contributed binding hook is honored; the boundary key remounts the subtree
  // whenever the effective hook's identity changes, keeping hook order legal.
  const bindingHooks = Hooks.useCapabilities(MarkdownCapabilities.EditorBindingHook);
  if (bindingHooks.length > 1) {
    log.warn('multiple EditorBindingHook contributions; only the first is honored', {
      count: bindingHooks.length,
    });
  }
  const useBinding = bindingHooks.length > 0 ? bindingHooks[0] : useDefaultEditorBinding;
  const { onViewModeChange } = props;
  const bindingProps = useMemo(
    () => ({ object, id, viewMode, onViewModeChange, diffView: settings.diffView }),
    [object, id, viewMode, onViewModeChange, settings.diffView],
  );

  return (
    <BindingBoundary key={bindingKeyOf(useBinding)} useBinding={useBinding} props={bindingProps}>
      {(binding) => <DocumentArticleImpl {...props} binding={binding} ref={forwardedRef} />}
    </BindingBoundary>
  );
});

DocumentArticle.displayName = 'DocumentArticle';

const DocumentArticleImpl = forwardRef<
  HTMLDivElement,
  DocumentArticleProps & { binding: MarkdownCapabilities.EditorBinding }
>(
  (
    {
      role,
      subject: object,
      id,
      attendableId,
      settings,
      extensionProviders,
      onSelectObject,
      viewMode,
      onViewModeChange,
      binding,
      ...props
    },
    forwardedRef,
  ) => {
    const db = Obj.isObject(object) ? Obj.getDatabase(object) : undefined;

    // Local identity (collaboration awareness).
    const identity = useIdentity();

    // Extensions from other plugins, given the binding's review context.
    const otherExtensionProviders = Hooks.useCapabilities(MarkdownCapabilities.ExtensionProvider);
    const extensionProps = binding.extensionProps;
    const extensions = useMemo<Extension[]>(() => {
      if (!Obj.instanceOf(Markdown.Document, object) && !Obj.instanceOf(Text.Text, object)) {
        return [];
      }

      const document = Obj.instanceOf(Markdown.Document, object) ? object : undefined;
      return [...(otherExtensionProviders ?? []), ...(extensionProviders ?? [])]
        .flat()
        .reduce((acc: Extension[], provider) => {
          const extension =
            typeof provider === 'function'
              ? provider({ document, viewMode, showComments: true, ...extensionProps })
              : provider;
          if (extension) {
            acc.push(extension);
          }

          return acc;
        }, []);
    }, [extensionProviders, otherExtensionProviders, object, viewMode, extensionProps]);

    // Fences rendered by a disabled plugin offer the registry, filtered by the fence's language.
    const { t } = UiHooks.useTranslation(MarkdownNamespace.key);
    const { invokePromise } = Hooks.useOperationInvoker();
    const manager = PluginManagerProvider.useOptionalPluginManager();
    const enabled = useAtomValue(manager?.enabled ?? noPlugins);
    const fenceExtension = useMemo<Extension>(() => {
      if (!manager || !SettingsOperation.isPluginRegistryAvailable(enabled)) {
        return [];
      }
      const names = new Map(
        manager
          .getPlugins()
          .map((plugin) => [plugin.meta.profile.key, plugin.meta.profile.name ?? plugin.meta.profile.key]),
      );
      return pluginFences({
        canEnable: (pluginId) => names.has(pluginId) && !enabled.includes(pluginId),
        onSelect: ({ language }) => void invokePromise(SettingsOperation.OpenPluginRegistry, { filter: language }),
        label: t('enable-plugin.label'),
        tooltip: t('enable-plugin.tooltip'),
      });
    }, [manager, enabled, invokePromise, t]);

    // The menus open only in the article, while the document is editable: a card or a preview has nothing to edit;
    // the settings and the document turn off checks, not the right-click menu.
    const document = Obj.instanceOf(Markdown.Document, object) ? object : undefined;
    const [spellcheck] = useObject(document, 'spellcheck');
    const [grammarCheck] = useObject(document, 'grammarCheck');
    const grammar = useGrammarChecker(settings.grammar, db?.spaceId);
    const proofingState = useProofing({
      db,
      checks: Markdown.getChecks({ spellcheck, grammarCheck }, settings),
      grammar,
    });
    const contextMenuActions = useContextMenuActions({
      subject: attendableId ?? id,
      document: Obj.isObject(object) ? Obj.getURI(object) : undefined,
      spaceId: db?.spaceId,
    });
    const menuEnabled = role === AppSurface.Article.role && (binding.viewMode ?? viewMode) !== 'readonly';
    const proofingExtension = useMemo<Extension>(
      () => (menuEnabled ? proofing(proofingState.options) : []),
      [menuEnabled, proofingState.options],
    );

    // The binding's extensions (review overlays/compartments) are stable across keystrokes by
    // construction — recreating this array remounts nothing but recreates the editor state config.
    const combinedExtensions = useMemo<Extension[]>(
      () => [...extensions, mergeConflicts(), fenceExtension, proofingExtension, ...(binding.extensions ?? [])],
      [extensions, fenceExtension, proofingExtension, binding.extensions],
    );

    // Toolbar actions from the app graph. Branch selection / suggest / return-to-main live in the
    // History companion (the advanced path); the ambient review mode (incl. Suggesting) is surfaced in
    // the editor view-mode dropdown below.
    const builder = ToolkitHooks.useAppGraph();
    const { graph } = builder;
    const runAction = GraphHooks.useActionRunner();
    const customActions = useMemo(
      () => Atom.make((get) => graphActions(graph, get, attendableId ?? id, { filter: isToolbarAction })),
      [graph, attendableId, id],
    );

    // View-mode dropdown entries: the built-in editor modes plus any contributed review modes (e.g.
    // Suggesting from plugin-review). Each entry forwards ONE selection to the binding, which owns
    // what it means — the article does no mode arithmetic, so the review posture and the editor view
    // mode can never be updated out of step here. Off the ambient path (an explicit branch/checkpoint
    // is selected) the review mode has no effect, so only the built-in editor modes are shown.
    const { ambient, activeReviewMode, selectViewMode } = binding;
    const viewModeExtensions = Hooks.useCapabilities(MarkdownCapabilities.ViewModeExtension);

    // Bumped on every dropdown selection: the menu returns focus to its trigger on close, so the
    // editor must be handed the focus back (the caret survives in editor state) — see RefocusEditor.
    const [focusRequest, setFocusRequest] = useState(0);
    const viewModes = useMemo<ViewModeItem[]>(() => {
      const current = viewMode ?? 'source';
      const contributed: ViewModeItem[] = ambient
        ? [...viewModeExtensions]
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((extension) => ({
              id: extension.id,
              icon: extension.icon,
              label: extension.label,
              checked: activeReviewMode === extension.reviewMode,
              onSelect: () => {
                selectViewMode({ kind: 'contributed', reviewMode: extension.reviewMode });
                setFocusRequest((count) => count + 1);
              },
            }))
        : [];
      const contributedActive = contributed.some((item) => item.checked);
      const builtin: ViewModeItem[] = defaultViewModeItems.map((item) => ({
        ...item,
        // A contributed mode owns the single checked slot when active;
        // otherwise the built-in matching the current editor view mode is checked.
        checked: !contributedActive && item.id === current,
        onSelect: () => {
          selectViewMode({ kind: 'builtin', viewMode: item.id });
          setFocusRequest((count) => count + 1);
        },
      }));
      return [...builtin, ...contributed];
    }, [viewMode, ambient, activeReviewMode, selectViewMode, viewModeExtensions]);

    // File upload.
    const [upload] = Hooks.useCapabilities(AppCapabilities.FileUploader);
    const handleFileUpload = useMemo(() => {
      if (!db || !upload) {
        return undefined;
      }

      return async (file: File) => upload(db, file);
    }, [db, upload]);

    // Query for @ refs.
    const handleLinkQuery = useLinkQuery(db, Obj.isObject(object) ? object : undefined);

    // Open linked objects.
    // Contributed slash-menu commands, one group per contributing plugin. Each entry names an
    // operation; selecting it hands the operation the surface and the offset the trigger was
    // consumed at, and the handler reaches the live view through `EditorViews`.
    const menuExtensions = Hooks.useCapabilities(MarkdownCapabilities.MenuExtension);
    const slashCommandGroups = useMemo<EditorMenuGroup[]>(() => {
      const groups = new Map<string, EditorMenuGroup>();
      for (const extension of [...menuExtensions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
        const group = groups.get(extension.group.id) ?? {
          id: extension.group.id,
          label: extension.group.label,
          items: [],
        };
        group.items.push({
          id: extension.id,
          label: extension.label,
          icon: extension.icon,
          onSelect: ({ head }) => void invokePromise?.(extension.operation, { subject: attendableId ?? id, head }),
        });
        groups.set(extension.group.id, group);
      }
      return [...groups.values()];
    }, [menuExtensions, attendableId, id, invokePromise]);
    const handleSelectObject = useCallback(
      (targetId: string, modifiers?: { shift: boolean }) => {
        if (onSelectObject) {
          onSelectObject(targetId);
        } else {
          void invokePromise?.(LayoutOperation.Open, {
            subject: [targetId],
            pivotId: attendableId,
            disposition: 'auto',
            modifiers: { shift: modifiers?.shift },
            // TODO(wittjosiah): This should probably pre-validate.
            navigation: 'immediate',
          });
        }
      },
      [onSelectObject, invokePromise, attendableId],
    );

    // An internal link carries only a URL pathname; resolving it walks the graph, so it is async and
    // no-ops when the link does not name an existing node.
    const handleSelectLink = useCallback(
      async (pathname: string, modifiers?: { shift: boolean }) => {
        const nodeId = await EffectEx.runPromise(UrlResolution.resolveInternalLink(builder, pathname));
        if (Option.isNone(nodeId)) {
          log.warn('internal link did not resolve to a node', { pathname });
          return;
        }

        handleSelectObject(nodeId.value, modifiers);
      },
      [builder, handleSelectObject],
    );

    if (binding.loading) {
      return <Panel.Root role={role} ref={forwardedRef} />;
    }

    return (
      <MarkdownEditorProvider
        key={binding.key}
        id={id}
        attendableId={attendableId}
        object={binding.subject}
        compact={role !== AppSurface.Article.role}
        extensions={combinedExtensions}
        settings={settings}
        viewMode={binding.viewMode ?? viewMode}
        identity={identity}
        onAction={runAction}
        onFileUpload={handleFileUpload}
        onLinkQuery={handleLinkQuery}
        onSelectLink={handleSelectLink}
        slashCommandGroups={slashCommandGroups}
        onViewModeChange={onViewModeChange}
        {...props}
      >
        {(editorRootProps) => (
          <Editor.Root {...editorRootProps}>
            <RegisterEditorView id={id} attendableId={attendableId} />
            <RefocusEditor request={focusRequest} />
            {menuEnabled && <Editor.SelectionToolbar />}
            <DocumentMenu
              menu={proofingState.menu}
              checker={proofingState.checker}
              actions={contextMenuActions}
              isIgnored={proofingState.isIgnored}
              onUnignore={proofingState.unignore}
              onClose={proofingState.onClose}
            />
            {binding.overlays}
            <Panel.Root role={role} ref={forwardedRef}>
              {settings.toolbar && (
                <Panel.Header>
                  <MarkdownEditor.Toolbar
                    classNames='dx-document'
                    customActions={customActions}
                    viewModes={viewModes}
                  />
                </Panel.Header>
              )}
              <Panel.Body classNames='flex flex-col'>
                {binding.banner}
                <MarkdownEditor.Content initialValue={binding.initialValue} />
                <Editor.Blocks />
                {/* Developer diagnostics panel (live editor state), gated behind the debug setting. */}
                {settings.debug && <Editor.Diagnostics />}
              </Panel.Body>
            </Panel.Root>
          </Editor.Root>
        )}
      </MarkdownEditorProvider>
    );
  },
);

DocumentArticleImpl.displayName = 'DocumentArticleImpl';

/**
 * Registers the mounted editor view in the shared `EditorViews` registry so operations (e.g.
 * `ScrollToAnchor` from comments/navigation) can target it by id. Must render inside `Editor.Root`.
 */
/**
 * Hands focus back to the editor after a view-mode dropdown selection: the menu returns focus to its
 * trigger on close, which strands the caret (still intact in editor state) until the user clicks.
 * The menu's own focus return can land after close animations, so a single deferred focus loses the
 * race — retry over a short bounded window instead, stopping as soon as the editor holds focus.
 * Gated on the explicit selection counter so the editor never steals focus on ambient changes.
 */
const RefocusEditor = ({ request }: { request: number }) => {
  const { controller } = useEditorContext('DocumentArticle.RefocusEditor');
  const view = controller?.view;
  useEffect(() => {
    if (request === 0 || !view) {
      return;
    }
    const deadline = Date.now() + 500;
    const interval = setInterval(() => {
      if (view.hasFocus || Date.now() > deadline) {
        clearInterval(interval);
        return;
      }
      view.focus();
    }, 50);
    return () => clearInterval(interval);
  }, [request, view]);

  return null;
};

const RegisterEditorView = ({ id, attendableId }: { id: string; attendableId?: string }) => {
  const { controller } = useEditorContext('DocumentArticle.RegisterEditorView');
  const [editorViews] = Hooks.useCapabilities(MarkdownCapabilities.EditorViews);
  const view = controller?.view;
  useEffect(() => {
    // Boot-waterfall milestone (once per page): the first editor can accept input from here —
    // the "time to first meaningful action" anchor for the returning-user entry path. Marked on
    // the view alone: the EditorViews registry is an optional capability and must not gate it.
    if (view && performance.getEntriesByName('milestone:first-editor-interactive').length === 0) {
      performance.mark('milestone:first-editor-interactive');
    }
    if (view && editorViews) {
      editorViews.register(attendableId ?? id, view, id);
      return () => editorViews.unregister(attendableId ?? id);
    }
  }, [view, editorViews, attendableId, id]);

  return null;
};
