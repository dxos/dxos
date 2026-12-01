//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type { Instruction } from '@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item';

export type { Instruction } from '@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item';
import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';

import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import { type Space } from '@dxos/client/echo';
import { Annotation, Collection, type Database, Entity, Obj, Ref, Registry, Type } from '@dxos/echo';
import * as GraphNode from '@dxos/graph/GraphNode';
import { Attention } from '@dxos/react-ui-attention/types';
import { type TreeData } from '@dxos/react-ui-list';
import { type ChromaticPalette } from '@dxos/ui-types';
import type * as Position from '@dxos/util/Position';

import { NotFound } from '../app/index.ts';
import { Translations } from '../app/index.ts';
import { AppAnnotation, TypeOptions } from '../echo/index.ts';
import * as ContainerModel from '../types/ContainerModel.ts';

//
//
// Companion types.
//

/** Plank-level companion panel node type. */
export const PLANK_COMPANION_TYPE = 'org.dxos.plugin.deck.plank-companion';

/** Deck-level (workspace-wide) companion panel node type. */
export const DECK_COMPANION_TYPE = 'org.dxos.plugin.deck.deck-companion';

//
// Caching infrastructure.
//

/** Creates a string-keyed memoized factory. Returns the same instance for the same key. */
export function createFactory<T>(create: (key: string) => T): (key: string) => T;
export function createFactory<TArgs extends any[], T>(
  create: (...args: TArgs) => T,
  keyFn: (...args: TArgs) => string,
): (...args: TArgs) => T;
export function createFactory<TArgs extends any[], T>(
  create: (...args: TArgs) => T,
  keyFn?: (...args: TArgs) => string,
): (...args: TArgs) => T {
  const cache = new Map<string, T>();
  return (...args: TArgs) => {
    const key = keyFn ? keyFn(...args) : String(args[0]);
    if (cache.has(key)) {
      return cache.get(key)!;
    }
    const value = create(...args);
    cache.set(key, value);
    return value;
  };
}

/** Dynamic label tuples keyed by composite key string. */
export const getDynamicLabel = createFactory(
  (key: string, ns: string, extra?: Record<string, any>): [string, Record<string, any>] => [key, { ns, ...extra }],
  (key: string, ns: string, extra?: Record<string, any>) => `${key}\0${ns}${extra ? `\0${JSON.stringify(extra)}` : ''}`,
);

//
// Constants and stable callbacks.
//

/**
 * Whether a workspace sits in the rail's pinned region rather than among the space tabs. Declared by
 * the workspace itself through its disposition, so any workspace opts in by placing itself there.
 */
export const isPinnedWorkspace = (node: Pick<AppGraphNode.Node, 'properties'>): boolean =>
  AppGraphNode.hasDisposition(node, ['pin-end', 'pin-start', 'user-account']);

export const CACHEABLE_PROPS: string[] = ['label', 'icon', 'role'];
export const ACCEPT_ECHO_CLASS: Set<string> = new Set(['echo']);

/** Stable Set instances keyed by spaceId. */
export const getAcceptPersistenceKey = createFactory((spaceId: string) => new Set([spaceId]));

export const CAN_DROP_OBJECT = (source: TreeData) =>
  AppGraphNode.isGraphNode(source.item) && TypeOptions.isUserEntity(source.item.data);

//
// Module-level caches.
//

const containerKey = (container: ContainerModel.Container): string =>
  `${Obj.getURI(container.object)}#${container.property}`;

const rearrangeCallback = createFactory(
  (container: ContainerModel.Container) => (nextOrder: unknown[]) =>
    ContainerModel.reorder({ container, objects: nextOrder.filter(TypeOptions.isUserEntity) }),
  containerKey,
);

const canDropInto = createFactory(
  (container: ContainerModel.Container) =>
    (source: TreeData): boolean =>
      AppGraphNode.isGraphNode(source.item) &&
      TypeOptions.isUserEntity(source.item.data) &&
      container.accepts?.(source.item.data) !== false,
  containerKey,
);

/** Node property: the container an item dropped onto the node joins. */
const DROP_INTO_PROPERTY = 'dropInto';

/** Node property: the container whose members are the node's children. */
const LIST_OF_PROPERTY = 'listOf';

const getDropInto = (node: AppGraphNode.Node | undefined): ContainerModel.Container | undefined =>
  node?.properties[DROP_INTO_PROPERTY];

export const getListOf = (node: AppGraphNode.Node | undefined): ContainerModel.Container | undefined =>
  node?.properties[LIST_OF_PROPERTY];

/** Partials for a node that items can be dropped onto to join `container`. */
export const getDropTargetPartials = createFactory(
  (container: ContainerModel.Container, db: Database.Database) => ({
    role: 'branch' as const,
    acceptPersistenceClass: ACCEPT_ECHO_CLASS,
    acceptPersistenceKey: getAcceptPersistenceKey(db.spaceId),
    moveScope: container.moveScope,
    canDrop: canDropInto(container),
    isLink: (child: AppGraphNode.Node<Entity.Unknown>, from?: AppGraphNode.Node) =>
      ContainerModel.wouldLink({ container, object: child.data, from: getListOf(from) }),
    onMoveIn: (child: AppGraphNode.Node<Entity.Unknown>, index?: number) =>
      ContainerModel.link({ container, object: child.data, index }),
    onLink: (child: AppGraphNode.Node<Entity.Unknown>, index?: number) =>
      ContainerModel.link({ container, object: child.data, index }),
    [DROP_INTO_PROPERTY]: container,
  }),
  containerKey,
);

/** Partials for a node whose children are `container`'s members; it is also a drop target for it. */
export const getListPartials = createFactory(
  (container: ContainerModel.Container, db: Database.Database) => ({
    ...getDropTargetPartials(container, db),
    onRearrange: rearrangeCallback(container),
    onMoveOut: (child: AppGraphNode.Node<Entity.Unknown>, destination: AppGraphNode.Node) =>
      ContainerModel.release({ container, object: child.data, to: getDropInto(destination) }),
    [LIST_OF_PROPERTY]: container,
  }),
  containerKey,
);

//
// makeObject.
//

/** Builds an app-graph node for an ECHO object. Uses the local object ID as the graph node ID. */
export const makeObject = ({
  get,
  db,
  object,
  disposition,
  draggable = true,
  droppable = true,
  navigable = false,
  dropInto,
  canDrop: canDropOverride,
  blockInstruction,
}: {
  /** Atom context from the enclosing connector — registers reactive subscriptions so property changes re-run the connector. */
  get: Atom.AtomContext;
  db: Database.Database;
  object: Entity.Unknown;
  disposition?: string | string[];
  draggable?: boolean;
  droppable?: boolean;
  navigable?: boolean;
  /** The container an object dropped onto the row joins. */
  dropInto?: ContainerModel.Container;
  /** Overrides the default {@link CAN_DROP_OBJECT} drop predicate (e.g. to restrict siblings to collection items). */
  canDrop?: (source: TreeData) => boolean;
  /** Blocks a drop instruction, for a row whose answer depends on the source. */
  blockInstruction?: (source: TreeData, instruction: Instruction) => boolean;
}) => {
  const typename = Entity.getTypename(object);
  if (!typename) {
    return null;
  }

  // Read through the atom because `Obj.getType` is a live but non-reactive lookup, so a node built
  // before its schema registered would keep the fallback icon.
  const registered = get(Registry.typeAtom(db.graph.registry, typename));
  // Obj.getType uses the stored type URI to look up the schema. For database-registered
  // (dynamic) schemas the stored TypeSchema jsonSchema.$id is the echo:/<objectId> EID, so an
  // id-based lookup can miss. Fall back to the typename-keyed registry entry, which matches
  // the TypeSchema.typename field.
  const type = Entity.getType(object) ?? registered;
  const schema = type && Type.getSchema(type);
  const staticIcon = schema ? Option.getOrUndefined(Annotation.IconAnnotation.get(schema)) : undefined;
  const iconFromRefProp = schema ? Option.getOrUndefined(Annotation.IconFromRefAnnotation.get(schema)) : undefined;
  // If the schema delegates its icon to a referenced sub-entity, resolve that ref's target
  // and use its schema's IconAnnotation. Falls back to the static icon if the ref is not yet loaded.
  const delegatedIcon = (() => {
    if (!iconFromRefProp) {
      return undefined;
    }
    const refValue = (object as any)?.[iconFromRefProp];
    const target = Ref.isRef(refValue) ? refValue.target : undefined;
    const targetType = target ? Obj.getType(target as Obj.Unknown) : undefined;
    return targetType ? Option.getOrUndefined(Annotation.IconAnnotation.get(Type.getSchema(targetType))) : undefined;
  })();
  const iconAnnotation = delegatedIcon ?? staticIcon;
  const graphProps = schema ? Option.getOrUndefined(AppAnnotation.GraphPropsAnnotation.get(schema)) : undefined;

  const containerProps = schema ? Option.getOrUndefined(AppAnnotation.ContainerAnnotation.get(schema)) : undefined;
  const partials = Obj.instanceOf(Collection.Collection, object)
    ? getListPartials(ContainerModel.collection(object), db)
    : containerProps && Obj.isObject(object)
      ? { ...graphProps, ...getListPartials({ object, ...containerProps }, db) }
      : graphProps;

  const label =
    get(Entity.labelAtom(object)) || getDynamicLabel('object-name.placeholder', typename, { defaultValue: 'New item' });

  const selectable =
    !Obj.instanceOf(Collection.Collection, object) || (navigable && Obj.instanceOf(Collection.Collection, object));

  const canDrop = droppable ? (canDropOverride ?? CAN_DROP_OBJECT) : undefined;

  return {
    id: object.id,
    type: typename,
    cacheable: CACHEABLE_PROPS,
    data: object,
    properties: {
      label,
      icon:
        type && Type.getDatabase(type) != null
          ? 'ph--cube--regular'
          : (iconAnnotation?.icon ?? 'ph--circle-dashed--regular'),
      iconHue: type && Type.getDatabase(type) != null ? 'neutral' : iconAnnotation?.hue,
      disposition,
      testId: 'spacePlugin.object',
      persistenceClass: 'echo',
      persistenceKey: db.spaceId,
      selectable,
      draggable: draggable ? undefined : false,
      droppable: droppable ? undefined : false,
      blockInstruction,
      canDrop,
      ...(dropInto && droppable ? getDropTargetPartials(dropInto, db) : {}),
      ...partials,
    },
  };
};

/** Node property naming what kind of thing a node is ("Message", "Task"), for nodes that are not ECHO objects. */
export const TYPE_LABEL_PROPERTY = 'typeLabel';

/** What kind of thing `node` is: its own {@link TYPE_LABEL_PROPERTY}, else its ECHO type's label. */
export const getTypeLabel = (node: Pick<AppGraphNode.Node, 'data' | 'properties'>): Translations.Label | undefined => {
  const declared: Translations.Label | undefined = node.properties[TYPE_LABEL_PROPERTY];
  if (declared) {
    return declared;
  }
  const typename = Obj.isObject(node.data) ? Obj.getTypename(node.data) : undefined;
  return typename ? ['typename.label', { ns: typename }] : undefined;
};

//
// Companion helpers.
//

/** The relation companions hang off their plank or the root through. */
export const companion: AppGraphNode.Relation = AppGraphNode.relation('companion');

/**
 * Build a plank-level companion panel node, addressed by its bare `variant` (e.g. `settings`). The id is
 * always the linked segment `~<variant>`, so the companion shares the plank's attention and is uniformly
 * addressable as `companion/<variant>` in the URL. Return it from an extension declared with
 * {@link companion}.
 */
export const makeCompanion = <TData = string>({
  variant,
  label,
  icon,
  data,
  position,
}: {
  variant: string;
  label: Translations.Label;
  icon: string;
  data: TData;
  position?: Position.Position;
}): AppGraphNode.NodeArg<TData> => ({
  id: Attention.linkedSegment(variant),
  type: PLANK_COMPANION_TYPE,
  data,
  properties: {
    label,
    icon,
    disposition: 'hidden',
    ...(position !== undefined && { position }),
  },
});

/**
 * When the deck mounts a companion's surface: `always`, only while it is the `selected` companion
 * (the default), or only while selected in an expanded sidebar (`open`).
 */
export type DeckCompanionMount = 'always' | 'selected' | 'open';

/** Build a deck-level (workspace-wide) companion panel node, returned from a root extension with {@link companion}. */
export const makeDeckCompanion = <TData = any>({
  id,
  label,
  icon,
  data,
  position,
  joyride,
  mount,
  badge,
  badgeHue,
}: {
  id: string;
  label: Translations.Label;
  icon: string;
  data: TData;
  position?: Position.Position;
  joyride?: string;
  mount?: DeckCompanionMount;
  /** Count shown on the companion's rail tab while greater than zero (e.g. unread items); `true` shows a dot. */
  badge?: Atom.Atom<number | true | undefined>;
  /** Palette hue the badge draws in, in place of the accent. */
  badgeHue?: ChromaticPalette;
}): AppGraphNode.NodeArg<TData> => ({
  id,
  type: DECK_COMPANION_TYPE,
  data,
  properties: {
    label,
    icon,
    disposition: 'hidden',
    ...(position !== undefined && { position }),
    ...(joyride !== undefined && { joyride }),
    ...(mount !== undefined && { mount }),
    ...(badge !== undefined && { badge }),
    ...(badgeHue !== undefined && { badgeHue }),
  },
});

//
// Group helpers.
//

/**
 * Build a navtree section-group node.
 * Group nodes render as a dense uppercase label with their children always
 * visible at the same visual level (disposition='group').  The space is stored
 * in properties so child connectors can retrieve it without an extra graph lookup.
 */
export const makeGroup = ({
  id,
  type,
  label,
  icon,
  space,
  position,
}: {
  id: string;
  type: string;
  label: Translations.Label;
  /** Mobile renders a group as a NavBranch list row (desktop shows only the dense label), so an
   * omitted icon falls back to a letter avatar there. */
  icon?: string;
  space: Space;
  position?: Position.Position;
}): AppGraphNode.NodeArg<null> => ({
  id,
  type,
  data: null,
  properties: {
    label,
    ...(icon !== undefined && { icon }),
    disposition: 'group',
    draggable: false,
    droppable: false,
    space,
    ...(position !== undefined && { position }),
  },
});

//
// Section helpers.
//

/** Build a virtual branch node for a space section (types, collections, mailboxes, etc.). */
export const makeSection = ({
  id,
  type,
  label,
  icon,
  iconHue = 'neutral',
  space,
  position,
  testId,
}: {
  id: string;
  type: string;
  label: Translations.Label;
  icon: string;
  iconHue?: string;
  space: Space;
  position?: Position.Position;
  testId?: string;
}): AppGraphNode.NodeArg<null> => ({
  id,
  type,
  data: null,
  properties: {
    label,
    icon,
    iconHue,
    role: 'branch',
    draggable: false,
    droppable: false,
    space,
    ...(position !== undefined && { position }),
    ...(testId !== undefined && { testId }),
  },
});

//
// Settings helpers.
//

/**
 * Build a plugin-contributed section node for the space settings panel.
 * @deprecated Use `makeSection` instead.
 */
export const makeSettingsPanel = ({
  id,
  type,
  label,
  icon,
  iconHue,
  position,
}: {
  id: string;
  type: string;
  label: Translations.Label;
  icon: string;
  /** Hue for the panel's icon. Omit to leave unset (default rendering). */
  iconHue?: string;
  position?: Position.Position;
}): AppGraphNode.NodeArg<string> => ({
  id,
  type,
  data: type,
  properties: {
    label,
    icon,
    ...(iconHue !== undefined && { iconHue }),
    ...(position !== undefined && { position }),
  },
});

//
// Toolbar action helpers.
//

// Mirrors `TOOLBAR_DISPOSITION`/`MenuSeparatorType` in `@dxos/react-ui-menu` — duplicated rather
// than imported so this foundational package doesn't gain a new dependency edge on a UI package.
const TOOLBAR_DISPOSITION = 'toolbar';
const MENU_SEPARATOR_TYPE = '@dxos/react-ui-toolbar/separator';

/**
 * Build a toolbar action node — a graph action that opts into the object toolbar
 * (`disposition: 'toolbar'`) instead of context-menu-only placement. Return these from a
 * `AppGraphBuilder.createExtension`/`createTypeExtension` `actions:` callback.
 *
 * @idiom org.dxos.app-toolkit.toolbarGraphAction
 *   applies: Contributing a toolbar action from an app-graph-builder extension
 *   instead-of: Hand-rolling `AppGraphNode.makeAction({ ..., properties: { disposition: 'toolbar', ... } })`
 *   uses: {@link makeToolbarAction}
 *   related: org.dxos.react-ui-menu.graphActionsToolbar
 */
export const makeToolbarAction = <R = never>({
  id,
  label,
  icon,
  data,
  disabled,
  testId,
  keyBinding,
}: {
  id: string;
  label: Translations.Label;
  icon?: string;
  data: AppGraphNode.ActionData<R>;
  disabled?: boolean;
  testId?: string;
  keyBinding?: string;
}): AppGraphNode.NodeArg<AppGraphNode.ActionData<R>> =>
  AppGraphNode.makeAction({
    id,
    data,
    properties: {
      label,
      disposition: TOOLBAR_DISPOSITION,
      // Always emitted, since a re-offered node merges over its previous properties and an omitted
      // `disabled` cannot clear an earlier `true`; the identity fields below never need clearing.
      disabled: disabled ?? false,
      ...(icon !== undefined && { icon }),
      ...(testId !== undefined && { testId }),
      ...(keyBinding !== undefined && { keyBinding }),
    },
  });

/**
 * Build a toolbar action-GROUP node (a dropdown of child actions) that opts into the object
 * toolbar. Unlike a flat {@link makeToolbarAction}, a group MUST be returned from a `connector:`
 * extension callback — not `actions:`, which always stamps `type: AppGraphNode.ActionType` on every
 * returned node and would clobber the group's type — with the extension's `relation` set to
 * `AppGraphNode.action` so `graph.actions(nodeId)` picks the group up as one of the node's
 * actions. The group's own nested `actions` are wired automatically by `@dxos/app-graph` (it
 * recurses into any `NodeArg.actions` field), so the children need no separate extension.
 */
export const makeToolbarActionGroup = ({
  id,
  label,
  icon,
  iconOnly = true,
  disabled,
  testId,
  actions,
}: {
  id: string;
  label: Translations.Label;
  icon?: string;
  /** Render the trigger as icon-only (label becomes tooltip/aria). Defaults to `true` for compact
   * toolbars; set `false` to show the label text next to the icon. */
  iconOnly?: boolean;
  /** Render the trigger disabled, so the toolbar can keep showing an affordance that currently has
   * nothing to offer (paired with an empty `actions`) rather than dropping the control entirely. */
  disabled?: boolean;
  /** Test id for the group's dropdown trigger. */
  testId?: string;
  actions: AppGraphNode.NodeArg<AppGraphNode.ActionData<any>>[];
}): AppGraphNode.NodeArg<typeof AppGraphNode.actionGroupSymbol> =>
  AppGraphNode.makeActionGroup({
    id,
    actions,
    properties: {
      label,
      // Without `variant: 'dropdownMenu'`, `Menu`/`ToolbarMenu` renders a group as a toggle-button
      // group (radio/checkbox semantics) instead of an actual dropdown — the group would render but
      // clicking it would do nothing, since toggle groups don't invoke arbitrary action callbacks.
      variant: 'dropdownMenu',
      iconOnly,
      disposition: TOOLBAR_DISPOSITION,
      // Always emitted, since a re-offered node merges over its previous properties (see `addNode`) and
      // an omitted `disabled` cannot clear an earlier `true`.
      disabled: disabled ?? false,
      ...(icon !== undefined && { icon }),
      ...(testId !== undefined && { testId }),
    },
  });

/** Build a separator node for a {@link makeToolbarActionGroup}'s `actions` list, e.g. between a
 * "reuse existing" section and a "connect new" section. Carries `disposition: 'toolbar'` so it
 * survives the `isToolbarAction` filter alongside the actions it separates. */
export const makeToolbarSeparator = (
  id: string,
  variant: 'gap' | 'line' = 'line',
): AppGraphNode.NodeArg<AppGraphNode.ActionData<any>> => ({
  id,
  type: MENU_SEPARATOR_TYPE,
  properties: { variant, disposition: TOOLBAR_DISPOSITION },
});

//
// Prompt helpers.
//

/** Type of the hidden node a text prompt reads its contributed actions from. */
export const PROMPT_TYPE = 'org.dxos.type.prompt';

/** Segment of a prompt node under its host. */
export const PROMPT_SEGMENT = 'prompt';

/**
 * The prompt node of a host (a chat, a companion, a space's home).
 * Keyed by the host rather than the chat it composes into, so it survives a draft chat being stored or replaced.
 */
export const getPromptId = (hostId: string): string => GraphNode.qualifyId(hostId, PROMPT_SEGMENT);

/**
 * Build the prompt node for a host. Contributors file actions on it with the `prompt` disposition, and
 * its id is the key a prompt's controls share (e.g. the dictation session).
 */
export const makePrompt = (): AppGraphNode.NodeArg<null> => ({
  id: PROMPT_SEGMENT,
  type: PROMPT_TYPE,
  data: null,
  properties: {
    label: ['prompt.label', { ns: 'org.dxos.i18n.os' }],
    icon: 'ph--chat-text--regular',
    disposition: 'hidden',
  },
});

//
// Not-found helpers.
//

/** Build the not-found sentinel node. */
export const makeNotFound = (): AppGraphNode.NodeArg<null> => ({
  id: NotFound.NOT_FOUND_NODE_ID,
  type: NotFound.NOT_FOUND_NODE_TYPE,
  data: null,
  properties: {
    label: ['not-found.heading', { ns: 'org.dxos.i18n.os' }],
    icon: 'ph--warning--regular',
    disposition: 'hidden',
  },
});

//
// Context menu.
//

/** Names the graph node an element shows, so right-clicking it opens that node's actions as the app's context menu. */
export const CONTEXT_MENU_ATTRIBUTE = 'data-dx-context';

/** The caller the context menu runs the node's actions as, so what they open (e.g. a rename popover) anchors here. */
export const CONTEXT_MENU_CALLER_ATTRIBUTE = 'data-dx-context-caller';

/**
 * Props that make an element open the context menu of the graph node `id`. `caller` is the one the element's own menu
 * passes its actions: a popover an action opens anchors to `${caller}:${id}`, which the element renders.
 */
export const contextMenuProps = (
  id: string,
  caller?: string,
): Partial<Record<typeof CONTEXT_MENU_ATTRIBUTE | typeof CONTEXT_MENU_CALLER_ATTRIBUTE, string>> => ({
  [CONTEXT_MENU_ATTRIBUTE]: id,
  ...(caller ? { [CONTEXT_MENU_CALLER_ATTRIBUTE]: caller } : {}),
});

/** One edit command a container offers its context menu, with whether it can run now. */
export type EditCommand = {
  run: () => void;
  enabled: () => boolean;
};

/**
 * The edit commands a container (an editor, a canvas) offers its context menu, run against the container's own state:
 * undo and redo always, and cut, copy and paste where they mean more than the browser's text clipboard (e.g. shapes).
 */
export type EditCommands = {
  undo: EditCommand;
  redo: EditCommand;
  cut?: EditCommand;
  copy?: EditCommand;
  paste?: EditCommand;
};

const editCommands = new WeakMap<Element, EditCommands>();

/** Offers `commands` to a right-click anywhere inside `element`; returns the call that withdraws them. */
export const registerEditCommands = (element: Element, commands: EditCommands): (() => void) => {
  editCommands.set(element, commands);
  return () => {
    if (editCommands.get(element) === commands) {
      editCommands.delete(element);
    }
  };
};

/** The edit commands of the innermost container around `target` that offers any. */
export const findEditCommands = (target: EventTarget | null): EditCommands | undefined => {
  for (let element = target instanceof Element ? target : null; element; element = element.parentElement) {
    const commands = editCommands.get(element);
    if (commands) {
      return commands;
    }
  }
};
