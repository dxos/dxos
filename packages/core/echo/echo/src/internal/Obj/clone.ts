//
// Copyright 2026 DXOS.org
//

import { invariant } from '@dxos/invariant';
import { assumeType, deepMapValues } from '@dxos/util';

import type * as Obj from '../../Obj.ts';
import { makeObject } from '../common/proxy/index.ts';
import { ParentId, getSchema, getStaticTypeSchema, getType } from '../common/types/index.ts';
import { getMeta } from '../common/types/meta.ts';
import { type InternalObjectProps } from '../Entity/model.ts';
import { Ref } from '../Ref/index.ts';

/**
 * Clones an object or relation.
 * By default this does not clone referenced objects, only the properties in the object; pass `opts.deep`
 * to recurse into refs (see {@link Obj.CloneOptions}).
 * @returns A new object with the same schema and properties.
 */
export const clone = <T extends Obj.Any>(obj: T, opts?: Obj.CloneOptions): T =>
  cloneInner(obj, opts, obj, new Map(), new Set());

/**
 * Recursive clone worker threaded with two cycle-guard structures:
 * - `cache`: id → already-finished clone; reused when the same object appears more than once in a DAG.
 * - `inProgress`: ids of objects whose clone is currently being computed; a ref back into this set means
 *   a true cycle — the original ref is kept rather than recursing forever.
 */
const cloneInner = <T extends Obj.Any>(
  obj: T,
  opts: Obj.CloneOptions | undefined,
  root: Obj.Any,
  cache: Map<string, Obj.Any>,
  inProgress: Set<string>,
): T => {
  if (cache.has(obj.id)) {
    return cache.get(obj.id) as T;
  }
  inProgress.add(obj.id);

  const { id, ...data } = obj;
  // Prefer cloning through the type entity so the cloned instance preserves
  // `Obj.getType` identity. Falls back to the raw schema for older instances
  // that don't have a type-entity back-reference set (e.g. deserialized).
  const typeEntity = getType(obj);
  const schema = typeEntity != null ? getStaticTypeSchema(typeEntity) : getSchema(obj);
  invariant(schema != null, 'Object should have a type or schema');

  const mapRef = (value: unknown, recurse: (value: unknown) => unknown): unknown => {
    if (Ref.isRef(value)) {
      // A ref by URI alone (a registry entity's DXN) has nothing to resolve it here, so it is kept as it is.
      const target = value.isAvailable ? value.target : undefined;
      // A ref back to an in-progress object means a cycle — keep the original ref to break it.
      if (
        target != null &&
        !inProgress.has(target.id) &&
        (opts?.deep === 'all' || (opts?.deep === 'parent' && isChildOf(target, root)))
      ) {
        return Ref.make(cloneInner(target, opts, root, cache, inProgress));
      }
      return value;
    }
    return recurse(value);
  };

  const props: any = deepMapValues(data, mapRef);
  if (opts?.retainId) {
    props.id = id;
  }
  const meta = deepMapValues(getMeta(obj), mapRef);
  const result = makeObject(schema, props, meta, typeEntity as object | undefined);

  inProgress.delete(obj.id);
  cache.set(obj.id, result);
  return result;
};

/**
 * Whether `entity`'s parent chain reaches `root` — i.e. it is an owned descendant that cascade-deletes with
 * the root. Walks the `ParentId` back-links (a finite tree); guarded against cycles defensively.
 */
const isChildOf = (entity: unknown, root: Obj.Any): boolean => {
  const seen = new Set<InternalObjectProps>();
  assumeType<InternalObjectProps>(entity);
  let parent = entity[ParentId];
  while (parent != null && !seen.has(parent)) {
    if (parent.id === root.id) {
      return true;
    }
    seen.add(parent);
    parent = parent[ParentId];
  }
  return false;
};
