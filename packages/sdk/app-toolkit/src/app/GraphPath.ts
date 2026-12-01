//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Option from 'effect/Option';

import * as AppGraph from '@dxos/app-graph/AppGraph';
import { Entity, Key, Type } from '@dxos/echo';
import * as GraphNode from '@dxos/graph/GraphNode';
import { invariant } from '@dxos/invariant';
import { DXN, EID, type URI } from '@dxos/keys';

/**
 * Well-known local segment names for the canonical graph tree structure.
 */
export const Segments = {
  database: 'database',
  collections: 'collections',
} as const;

/**
 * Navtree section-group node `id` values, which double as path segments: a section (collections,
 * database, etc.) is nested under its group node in the graph, so its canonical path includes the
 * group segment. Kept in app-toolkit so any plugin can reference them without depending on
 * plugin-navtree.
 */
export const GroupSegments = {
  ai: 'ai',
  content: 'content',
  communications: 'communications',
  crm: 'crm',
  system: 'system',
  debug: 'debug',
} as const;

/**
 * Navtree section-group node `type` values. Co-located with {@link GroupSegments} so plugins can
 * match (via `AppNodeMatcher.whenNavTreeGroup`) and create group nodes without depending on
 * plugin-navtree.
 */
export const GroupTypes = {
  ai: 'org.dxos.navtree.group.ai',
  content: 'org.dxos.navtree.group.content',
  communications: 'org.dxos.navtree.group.communications',
  crm: 'org.dxos.navtree.group.crm',
  system: 'org.dxos.navtree.group.system',
  debug: 'org.dxos.navtree.group.debug',
} as const;

/**
 * Canonical qualified path to a space node.
 * Optional additional segments are appended (e.g. a section name for a well-known child node).
 */
export const getSpacePath = (spaceId: string, ...segments: string[]): string => {
  const base = `${GraphNode.RootId}/${spaceId}`;
  return segments.length > 0 ? `${base}/${segments.join('/')}` : base;
};

/**
 * Well-known local segment name for the per-space virtual Home node.
 */
export const SPACE_HOME_SEGMENT = 'home';

/**
 * Canonical qualified path to the virtual Home node of a space.
 */
export const getSpaceHomePath = (spaceId: string): string => getSpacePath(spaceId, SPACE_HOME_SEGMENT);

/**
 * The workspace token a qualified graph path sits under: the second segment of `root/<workspace>/…`.
 * Unlike {@link getSpaceIdFromPath} this does not require the workspace to be a space.
 */
export const getWorkspaceToken = (qualifiedPath: string): string | undefined =>
  qualifiedPath.split('/')[1] || undefined;

/**
 * Extract the space ID segment from a qualified graph path.
 */
export const getSpaceIdFromPath = (qualifiedPath: string) => {
  return qualifiedPath.split('/').find((segment) => Key.SpaceId.isValid(segment)) as Key.SpaceId | undefined;
};

/**
 * The object a qualified path names: its space and innermost entity id, or the space alone for a path that names no
 * object (the space's Home). Read off the path alone, so it holds for a plank whose node is not yet in the graph.
 */
export const getEidFromPath = (qualifiedPath: string): EID.EID | undefined => {
  const spaceId = getSpaceIdFromPath(qualifiedPath);
  if (!spaceId) {
    return undefined;
  }
  const entityId = qualifiedPath.split('/').findLast(Key.EntityId.isValid);
  return EID.make({ spaceId, entityId });
};

/**
 * Canonical qualified path to the database section of a space.
 * Optional additional segments are appended.
 */
export const getDatabasePath = (spaceId: string, ...segments: string[]): string => {
  const base = getSpacePath(spaceId, GroupSegments.system, Segments.database);
  return segments.length > 0 ? `${base}/${segments.join('/')}` : base;
};

/**
 * Slash- and colon-free slug identifying a type for use as a graph node id / path segment: a static
 * schema's typename, or — for a stored (database) schema — its entity id. A full type URI cannot be
 * used here because path segments are split on `/` and the type segment is resolved as a bare entity id.
 */
export const getTypeSlug = (entity: Type.AnyEntity): string =>
  Type.getDatabase(entity) != null ? entity.id : Type.getTypename(entity);

/**
 * Reduces a type URI to its slash- and colon-free path slug: an `echo:` EID to its entity id, a
 * `dxn:` DXN to its version-less name. The URI-boundary companion to {@link getTypeSlug} (e.g. a
 * view-target type resolved from a query AST). Returns the input unchanged if it is neither.
 */
export const getTypeSlugFromUri = (uri: URI.URI): string => {
  const eid = EID.tryParse(uri);
  if (eid) {
    return EID.getEntityId(eid) ?? uri;
  }
  const dxn = DXN.tryMake(uri);
  return dxn ? DXN.getName(dxn) : uri;
};

/**
 * Canonical qualified path to a specific type's subtree within a space.
 * Optional additional segments are appended (e.g. an object id for a view under that type).
 */
export const getTypePath = (spaceId: string, typename: string, ...segments: string[]): string =>
  getDatabasePath(spaceId, typename, ...segments);

/**
 * Canonical qualified path to a specific object node within a type's subtree.
 * The object is a (hidden) child of the type node directly; uses the ECHO-local object ID, not the full DXN.
 */
export const getObjectPath = (spaceId: string, typename: string, objectId: string): string =>
  getDatabasePath(spaceId, typename, objectId);

/**
 * Derive the canonical graph path for a reactive ECHO object.
 * Throws if the object has no database or type URI.
 */
export const getObjectPathFromObject = (object: Entity.Unknown): string => {
  const db = Entity.getDatabase(object);
  const typeUri = Entity.getTypeURI(object);
  invariant(db, 'Cannot derive graph path: object has no database.');
  invariant(typeUri, 'Cannot derive graph path: object has no type.');
  return getObjectPath(db.spaceId, getTypeSlugFromUri(typeUri), object.id);
};

/**
 * Canonical qualified path to the collections section of a space.
 * Optional additional segments are appended (e.g. an object id for a collection under that section).
 */
export const getCollectionsPath = (spaceId: string, ...segments: string[]): string =>
  getSpacePath(spaceId, GroupSegments.content, Segments.collections, ...segments);

/**
 * Qualified path to a child object within a collection node.
 * Appends the object ID to the collection's qualified path.
 */
export const getCollectionObjectPath = (collectionQualifiedId: string, objectId: string): string =>
  `${collectionQualifiedId}/${objectId}`;

/**
 * Structurally parse a qualified graph path into an ECHO EID: the SpaceId segment plus the trailing
 * EntityId-valid segment, regardless of what lies between them (a canonical database path, a
 * collection path, a custom type-section path, …). Lives in app-toolkit so this parsing has no plugin
 * dependency — used by `useNavigationPresence` and `plugin-deck`'s DXN dedup. `graph` gates
 * the result on the
 * path's workspace actually being a known node, so an arbitrary SpaceId-shaped substring in an
 * unrelated string can't be mistaken for a valid target.
 */
export const tryGetEid = (graph: AppGraph.ExpandableGraph, qualifiedId: string): Option.Option<EID.EID> => {
  const spaceId = getSpaceIdFromPath(qualifiedId);
  const segments = qualifiedId.split('/');
  const objectId = segments[segments.length - 1];
  if (!spaceId || !objectId || !Key.EntityId.isValid(objectId)) {
    return Option.none();
  }
  if (Option.isNone(AppGraph.getNode(graph, getSpacePath(spaceId)))) {
    return Option.none();
  }
  return Option.some(EID.make({ spaceId, entityId: objectId as Key.EntityId }));
};

/**
 * Every ECHO object a qualified path could be asking about, terminal segment first.
 *
 * The weaker question than {@link tryGetEid}'s "which object IS this node", which must stay strictly
 * terminal because it backs plank dedup — two views of one object are deliberately two planks. A node
 * addressed by a view discriminator (`sent`, `drafts`) carries its object id in an interior segment,
 * so an existence check that demands the terminal one 404s it.
 */
export const tryGetEidCandidates = (graph: AppGraph.ExpandableGraph, qualifiedId: string): EID.EID[] => {
  const spaceId = getSpaceIdFromPath(qualifiedId);
  if (!spaceId || Option.isNone(AppGraph.getNode(graph, getSpacePath(spaceId)))) {
    return [];
  }
  const segments = qualifiedId.split('/');
  const candidates: EID.EID[] = [];
  for (let index = segments.length - 1; index >= 0; index--) {
    const segment = segments[index];
    if (Key.EntityId.isValid(segment)) {
      candidates.push(EID.make({ spaceId, entityId: segment }));
    }
  }
  return candidates;
};

/**
 * Canonical qualified path to the custom type section node directly under a space.
 * This is the path used by sections created with {@link createTypeSectionExtension}.
 * Distinct from {@link getTypePath} which navigates to the plugin-space database subtree.
 */
const getTypeSectionPath = (spaceId: string, typename: string): string => getSpacePath(spaceId, typename);

/**
 * Canonical qualified path to a specific object within a custom type section.
 * Use this instead of {@link getObjectPath} when navigating to objects surfaced by
 * {@link createTypeSectionExtension}, so navigation lands in the custom section rather
 * than the database subtree.
 */
const getTypeSectionObjectPath = (spaceId: string, typename: string, objectId: string): string =>
  getSpacePath(spaceId, typename, objectId);

/**
 * Creates strongly-typed path helpers for a plugin's custom type section.
 *
 * Pass an ECHO schema; the typename is derived once and captured in the returned helpers.
 * Plugins destructure and re-export under their own names:
 *
 * ```ts
 * const { getSectionPath: getChatsPath, getObjectPath: getChatPath } =
 *   createTypeSectionPaths(Chat.Chat, { groupId: GraphPath.GroupSegments.ai });
 * export { getChatsPath, getChatPath };
 * ```
 *
 * Always use alongside {@link TypeSection.createTypeSectionExtension}, passing the same `groupId`
 * and `sectionUrlKey` to both.
 */
export const createTypeSectionPaths = (
  type: Type.AnyEntity,
  options?: { groupId?: string; sectionUrlKey?: string },
) => {
  const typename = Type.getTypename(type);
  invariant(typename, 'Schema must have a typename to create type section paths.');
  // A section with a URL key of its own is named by it, as `createTypeSectionExtension` names it.
  const section = options?.sectionUrlKey ?? typename;
  const baseSegments: string[] = options?.groupId ? [options.groupId, section] : [section];
  return {
    /** Canonical qualified path to the type's section node within a space. */
    getSectionPath: (spaceId: string): string => getSpacePath(spaceId, ...baseSegments),
    /** Canonical qualified path to a specific object within the type's section. */
    getObjectPath: (spaceId: string, objectId: string): string => getSpacePath(spaceId, ...baseSegments, objectId),
  };
};

/**
 * Derive the workspace qualified path from any qualified graph ID.
 * The workspace is the first two segments: `root/<workspace>`.
 * Returns `GraphNode.RootId` if the path has no workspace segment.
 */
export const getWorkspaceFromPath = (qualifiedId: string): string => {
  const firstSep = qualifiedId.indexOf('/');
  if (firstSep === -1) {
    return GraphNode.RootId;
  }
  const secondSep = qualifiedId.indexOf('/', firstSep + 1);
  if (secondSep === -1) {
    return qualifiedId;
  }
  return qualifiedId.slice(0, secondSep);
};
