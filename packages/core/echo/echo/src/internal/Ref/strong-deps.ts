//
// Copyright 2026 DXOS.org
//

import { EID, type SpaceId, type URI } from '@dxos/keys';

import { type AnyEntityKind, EntityKind } from '../common/types/entity.ts';
import { MetaId, RelationSourceDXNId, RelationTargetDXNId } from '../common/types/model-symbols.ts';
import { ParentId, TypeId } from '../common/types/typename.ts';
import { getObjectEchoUri } from '../Entity/util.ts';

/**
 * Normalized view of the references that make up an entity's strong-dependency set, store-agnostic
 * so it can be filled from an {@link ObjectCore} (db) or a decoded entity (queue item / snapshot).
 */
export interface StrongDepRefs {
  /** Entity kind — relations additionally depend on their source/target. */
  kind: AnyEntityKind;
  /** Type reference URI (`echo:` for a persisted stored schema, `dxn:` for a static/registry type). */
  type?: URI.URI;
  /** Relation source reference URI. */
  source?: URI.URI;
  /** Relation target reference URI. */
  target?: URI.URI;
  /** Parent reference URI. */
  parent?: URI.URI;
  /** Reference URIs of the {@link Tag}s in `meta.tags`. */
  tags?: readonly URI.URI[];
}

/**
 * Direct strong-dependency URIs of an entity: the schema (only when stored as an object), the
 * relation source/target, the parent, and the tags. Returns URIs (cross-space `echo:` EIDs and queue-item
 * EIDs included); a persisted schema is an `echo:` URI, a static/registry type is a `dxn:` URI.
 *
 * A static/registry type (`dxn:`) is intentionally NOT a strong dep: it is always synchronously
 * available through the registry, so gating on it would needlessly delay surfacing. Only a
 * persisted (db-backed) schema, addressed by an `echo:` URI, must load before its instances.
 */
export const getStrongDependencyUris = (refs: StrongDepRefs, owningSpaceId?: SpaceId): URI.URI[] => {
  const res: URI.URI[] = [];

  if (refs.type != null && EID.tryParse(refs.type) != null) {
    res.push(qualifyToSpace(refs.type, owningSpaceId));
  }

  if (refs.kind === EntityKind.Relation) {
    if (refs.source != null) {
      res.push(qualifyToSpace(refs.source, owningSpaceId));
    }
    if (refs.target != null) {
      res.push(qualifyToSpace(refs.target, owningSpaceId));
    }
  }

  if (refs.parent != null) {
    res.push(qualifyToSpace(refs.parent, owningSpaceId));
  }

  for (const tag of refs.tags ?? []) {
    res.push(qualifyToSpace(tag, owningSpaceId));
  }

  return res;
};

/**
 * Qualifies a space-less (relative) `echo:` dependency URI with the space of the entity that owns it.
 * Same-space references are persisted relative; resolution needs them absolute to route to a single
 * space. Already-qualified URIs (cross-space) and non-`echo:` URIs (registry `dxn:`) pass through.
 */
const qualifyToSpace = (uri: URI.URI, owningSpaceId: SpaceId | undefined): URI.URI => {
  if (owningSpaceId == null) {
    return uri;
  }
  const eid = EID.tryParse(uri);
  if (eid == null || !EID.isLocal(eid)) {
    return uri;
  }
  const entityId = EID.getEntityId(eid);
  return entityId != null ? EID.make({ spaceId: owningSpaceId, entityId }) : uri;
};

/** URIs of the tags a decoded entity's meta holds, which are resolved entities like its parent. */
const getTagUris = (meta: unknown): URI.URI[] => {
  const tags = meta != null && typeof meta === 'object' ? Reflect.get(meta, 'tags') : undefined;
  if (!Array.isArray(tags)) {
    return [];
  }
  return tags.flatMap((tag) => {
    const uri = getObjectEchoUri(tag);
    return uri != null ? [uri] : [];
  });
};

/**
 * Direct strong-dependency URIs of a live (decoded) entity — a queue item, cross-space proxy, or
 * snapshot. Reads the reference URIs off the entity's hidden model symbols. ECHO db cores compute
 * the same set from their raw encoded references via {@link getStrongDependencyUris}.
 */
export const getStrongDependencies = (entity: unknown): URI.URI[] => {
  if (entity == null || typeof entity !== 'object') {
    return [];
  }
  const props = entity as Record<symbol, unknown>;
  const kind =
    props[RelationSourceDXNId] != null || props[RelationTargetDXNId] != null ? EntityKind.Relation : EntityKind.Object;
  const parent = props[ParentId];

  // The entity's own space qualifies any relative dependency URIs it carries.
  const selfUri = getObjectEchoUri(entity);
  const owningSpaceId = selfUri != null ? EID.getSpaceId(selfUri) : undefined;

  return getStrongDependencyUris(
    {
      kind,
      type: typeof props[TypeId] === 'string' ? (props[TypeId] as URI.URI) : undefined,
      source: props[RelationSourceDXNId] as URI.URI | undefined,
      target: props[RelationTargetDXNId] as URI.URI | undefined,
      // A parent is held as the resolved entity; derive its absolute URI for the dependency edge.
      parent: parent != null ? getObjectEchoUri(parent) : undefined,
      tags: getTagUris(props[MetaId]),
    },
    owningSpaceId,
  );
};
