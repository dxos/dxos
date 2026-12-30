//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type * as Atom from 'effect/reactivity/Atom';
import type { ReactNode } from 'react';

import type * as Operation from '@dxos/compute/Operation';
import type { Database, Obj } from '@dxos/echo';
import type { Doc } from '@dxos/echo-doc';
import type { CommentsOptions } from '@dxos/react-ui-document';
import type { ViewModeItem } from '@dxos/react-ui-editor';
import type * as Theme from '@dxos/react-ui/Theme';
import type { Text } from '@dxos/schema';
import type { EditorStateStore } from '@dxos/ui-editor';
import type { EditorViewMode } from '@dxos/ui-editor/types';

import { MarkdownNamespace } from '../namespace.ts';
import type * as Markdown from './Markdown.ts';

export type EditorViewEntry = { view: EditorView; documentId: string };

export type EditorViewRegistry = {
  register: (attendableId: string, view: EditorView, documentId: string) => void;
  unregister: (attendableId: string) => void;
  get: (attendableId: string) => EditorViewEntry | undefined;
  /** Look up by document id (the object URI), independent of the attendable-id key used to register. */
  getByDocumentId: (documentId: string) => EditorViewEntry | undefined;
};

export const Settings = MarkdownNamespace.makeSingleton<Atom.Writable<Markdown.Settings>>()('settings');

/** Editor state store for cursor positions, scroll state, etc. */
export const EditorState = MarkdownNamespace.makeSingleton<EditorStateStore>()('editorState');

/** Registry of active EditorView instances keyed by attendable ID. */
export const EditorViews = MarkdownNamespace.makeSingleton<EditorViewRegistry>()('editorViews');

/** A rich text document's live editor; it acts on itself so callers (operations bundled for EDGE) need no editor code. */
export type RichEditorEntry = {
  documentId: string;
  /** Reveals a comment thread's range (by the thread's object id), else the `from:to` cursor anchor. */
  reveal: (target: { anchor: string; thread?: string }, options: { focus: boolean }) => boolean;
  /** Comments on the selection; false when nothing is selected or comments are unavailable. */
  createComment: () => boolean;
};

export type RichEditorRegistry = {
  register: (attendableId: string, entry: RichEditorEntry) => void;
  unregister: (attendableId: string) => void;
  get: (attendableId: string) => RichEditorEntry | undefined;
  /** Look up by document id (the object URI), independent of the attendable-id key used to register. */
  getByDocumentId: (documentId: string) => RichEditorEntry | undefined;
};

/** Registry of the rich text editors open, keyed by attendable ID, as {@link EditorViews} is for markdown. */
export const RichEditors = MarkdownNamespace.makeSingleton<RichEditorRegistry>()('richEditors');

/** A rich text document's comments, which its editor draws; anchors are cursors into `accessor`. */
export type RichCommentSource = Omit<CommentsOptions, 'accessor'>;

export type RichCommentProvider = (props: {
  document: Markdown.Document;
  accessor: Doc.Accessor;
}) => RichCommentSource | undefined;

// Multi capability: each contributing plugin provides one batch (array) of comment providers.
export const RichCommentProvider = MarkdownNamespace.make<RichCommentProvider[]>()('richComments');

export type ObjectEmbedsOptions = {
  /** The database the links resolve against. */
  db?: Database.Database;
  /** The editor's attendable id; each embed nests under it as `<attendableId>/<object id>`. */
  attendableId?: string;
};

/** An editor's object links, chips and embeds, as Markdown documents draw them; for editors of other text, such as a spec's. */
export const ObjectEmbeds =
  MarkdownNamespace.makeSingleton<(options: ObjectEmbedsOptions) => Extension>()('objectEmbeds');

// TODO(burdon): Move to ./types (external API)?
// Multi capability: each contributing plugin provides one batch (array) of extension providers.
export const ExtensionProvider = MarkdownNamespace.make<MarkdownExtensionProvider[]>()('extensions');

/**
 * Read-only decorations safe to mount in any rendered markdown, not only in an editing session — an assistant
 * chat's messages, for one. Unlike {@link ExtensionProvider}, which is handed an edited document and may add
 * editing affordances, a contribution here only decorates the text it is given, such as pills for a
 * plugin's links.
 */
export const RenderExtension = MarkdownNamespace.make<RenderExtensionProvider>()('renderExtension');

/** Builds a {@link RenderExtension} for one rendering. */
export type RenderExtensionProvider = (context: RenderExtensionContext) => Extension;

/** Where the rendered markdown lives. */
export type RenderExtensionContext = {
  /** The space's database, which a decoration reads what a link names from; absent when none is known. */
  db?: Database.Database;
};

/**
 * Hook-shaped contribution computing the editor's subject binding and review affordances (see
 * {@link UseEditorBinding}). Absent, the article binds the object directly with no review
 * affordances. Contributions are app-lifetime: replacing the hook remounts the article (scroll and
 * selection reset), so contributors must register once at activation, not per render.
 */
export const EditorBindingHook = MarkdownNamespace.make<UseEditorBinding>()('editorBinding');

/**
 * A contributed entry for the editor's view-mode dropdown: surfaces a per-document review mode (e.g.
 * "Suggesting") as a view-mode option beside the built-in preview/source/readonly. Selecting it sets
 * the document's review mode to {@link reviewMode}; it is checked when that mode is active. Contributed
 * by plugin-review (which owns the suggestion/review feature) and consumed by the markdown toolbar,
 * so the option appears only when that plugin is present.
 */
export type ViewModeExtension = {
  /** Stable id, unique across contributions (e.g. `'suggesting'`). */
  id: string;
  icon: string;
  label: ViewModeItem['label'];
  /** The per-document review mode this entry activates and is checked against. */
  reviewMode: ReviewMode;
  /** Sort order among view-mode entries (the built-in modes occupy 0..2). */
  order?: number;
};

export const ViewModeExtension = MarkdownNamespace.make<ViewModeExtension>()('viewModeExtension');

/**
 * A contributed entry for the editor's slash-command popup.
 *
 * The entry names an {@link Operation} rather than carrying a callback, so a contributed command is
 * the same thing everywhere else in the app: listed by `composer.operations()`, invocable from a
 * skill, the debug port or a QA flow, and typed at its boundary. A closure would be none of those.
 *
 * The operation is invoked with {@link MarkdownOperation.EditorCommandInput} — the attendable id of
 * the surface and the offset the trigger was consumed at — and reaches the live view through
 * {@link EditorViews}, as `scrollToAnchor` does.
 */
export type MenuExtension = {
  /** Stable id, unique across contributions. */
  id: string;
  label: Theme.Label;
  icon?: string;
  /**
   * Group heading. One group per contributing plugin: pass the plugin's own key and name, and
   * several commands from one plugin merge under a single heading rather than each growing its own.
   */
  group: { id: string; label: Theme.Label };
  /** Sort order within the group. */
  order?: number;
  /** Invoked on select, with {@link MarkdownOperation.EditorCommandInput}. */
  operation: Operation.Definition.Any;
};

export const MenuExtension = MarkdownNamespace.make<MenuExtension>()('menuExtension');

/**
 * A contributed action for the editor's right-click menu, which opens on the word under the pointer or the
 * selection it is inside. Like {@link MenuExtension} it names an operation, invoked with
 * {@link MarkdownOperation.EditorContextInput}; an output `replace` ({@link MarkdownOperation.EditorContextOutput})
 * replaces the word or selection, in a markdown or a rich text document alike.
 */
export type ContextMenuExtension = {
  /** Stable id, unique across contributions. */
  id: string;
  label: Theme.Label;
  icon?: string;
  /** Group heading; one group per contributing plugin, as for {@link MenuExtension}. */
  group: { id: string; label: Theme.Label };
  /** Sort order within the group. */
  order?: number;
  /** `selection` shows the action only for a selection; by default it shows for a word too. */
  target?: 'any' | 'selection';
  operation: Operation.Definition.Any;
};

export const ContextMenuExtension = MarkdownNamespace.make<ContextMenuExtension>()('contextMenuExtension');

/** Per-document editing posture (Google-Docs-style); the review semantics are owned by contributors. */
export type ReviewMode = 'editing' | 'suggesting' | 'viewing';

export type MarkdownExtensionProvider = (props: {
  document?: Markdown.Document;
  /**
   * The object whose text the editor edits when it is not a markdown document — an outline, a task
   * set — so a contribution that resolves against the object's project (a `#123` reference) can.
   */
  subject?: Obj.Unknown;
  /**
   * The string the editor is live-bound to when it is not a markdown document's content: a field of `subject` (a
   * feature's name), or the text `subject` references (a spec's document). Anchors such as comments resolve against it.
   */
  binding?: { object: Obj.Unknown; path: Doc.KeyPath };
  viewMode?: EditorViewMode;
  /** The core branch the editor is currently showing (the branch under review); undefined = main. */
  reviewBranch?: string;
  /**
   * The branch content Text the editor is bound to when editing a branch directly (Branch view);
   * undefined on main or in the diff/suggest overlay. Anchors (e.g. comment cursors) resolve
   * against it so they match the document the editor produced them from.
   */
  branchText?: Text.Text;
  /** True when the active branch is a per-user suggestion branch (comment creation is prohibited). */
  suggestionBranch?: boolean;
  /**
   * Whether comment affordances should render, per the contributed review policy. Defaults to
   * `true`; a policy override may hide comments
   * (e.g. a distraction-free reading mode) without changing the default Viewing behaviour.
   */
  showComments?: boolean;
}) => Extension | undefined;

export type MarkdownPluginState = {
  /** Codemirror extensions provided by other plugins. */
  extensionProviders?: MarkdownExtensionProvider[];

  /** View mode per document. */
  viewMode: Record<string, EditorViewMode>;
};

/** Inputs the article hands a contributed editor-binding hook. */
export type EditorBindingProps = {
  object: Markdown.Document | Text.Text;
  /** Stable surface id; snapshot binding keys derive from it. */
  id: string;
  viewMode?: EditorViewMode;
  /** Applies a built-in view-mode change; the binding drives it from {@link EditorBinding.selectViewMode}. */
  onViewModeChange?: (mode: EditorViewMode) => void;
  /** The `Settings.diffView` value; semantics are owned by the contributor. */
  diffView?: 'inline' | 'sideBySide' | 'gutter' | 'suggest';
};

/**
 * What the editor binds to and the review affordances that ride along, computed per render by a
 * contributed {@link UseEditorBinding} hook (versioning) or the built-in default (bind the object).
 */
export type EditorBinding = {
  /** The subject the editor binds to: the object itself, a substitute Text, or a read-only snapshot stand-in. */
  subject: Markdown.Document | Text.Text | { id: string; text: string };
  initialValue?: string;
  /** Remount key: must change exactly when the bound document changes (an automerge rebind loses scroll/selection). */
  key: string;
  /** Overrides the requested view mode (e.g. forces `readonly` for snapshots). */
  viewMode?: EditorViewMode;
  /** True while a binding resolves; the editor must not mount (edits could land on the wrong document). */
  loading: boolean;
  /** True when no explicit version/branch is selected — gates the review-mode entries in the view-mode dropdown. */
  ambient: boolean;
  /**
   * One entry point for the view-mode dropdown: a built-in editor mode or a contributed review mode.
   * The binding owns what a selection means — both the review posture and the editor view mode are
   * decided together, so the two can never be stored in contradiction (a stale readonly view mode
   * surviving into Suggesting was exactly that bug).
   */
  selectViewMode: (selection: ViewModeSelection) => void;
  /** The contributed entry currently active (checked in the dropdown); undefined ⇒ a built-in is active. */
  activeReviewMode?: ReviewMode;
  /** Extra props forwarded to every {@link MarkdownExtensionProvider} call. */
  extensionProps?: Pick<
    Parameters<MarkdownExtensionProvider>[0],
    'reviewBranch' | 'branchText' | 'suggestionBranch' | 'showComments'
  >;
  /** Extensions owned by the binding (review overlays baked into the mount). */
  extensions?: Extension[];
  /** Rendered inside `Editor.Root` (live overlay reconfiguration against the mounted view). */
  overlays?: ReactNode;
  /** Rendered above the editor content (e.g. the version banner strip). */
  banner?: ReactNode;
};

/**
 * Hook-shaped contribution computing the editor binding. At most one is honored; the article calls
 * it through a host component keyed by contribution identity, so hook order stays legal.
 */
/** A view-mode dropdown selection, forwarded verbatim to {@link EditorBinding.selectViewMode}. */
export type ViewModeSelection =
  | { kind: 'builtin'; viewMode: EditorViewMode }
  | { kind: 'contributed'; reviewMode: ReviewMode };

export type UseEditorBinding = (props: EditorBindingProps) => EditorBinding;
