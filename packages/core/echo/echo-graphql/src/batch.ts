//
// Copyright 2026 DXOS.org
//

import { type FieldNode } from 'graphql';

import { type Database, type Entity, Obj, Query, Ref, Relation } from '@dxos/echo';

import { type Edge, type Model } from './model.ts';
import { type ListArgs, edgeQuery, pageOf } from './plan.ts';

/** The fewest objects a derived list field with a `limit` reads for all its parents together: a page of most sources. */
export const DEFAULT_BATCH_LIMIT = 100;

type Waiter = {
  parent: Entity.Unknown;
  resolve: (children: Entity.Unknown[]) => void;
  reject: (error: unknown) => void;
};

type Batch = {
  owner: Database.Database;
  edge: Edge;
  args: ListArgs;
  /** Every place of the result the field is asked at: a fragment gives one field several. */
  paths: Set<string>;
  waiters: Waiter[];
};

/**
 * Answers a derived list field for every parent that asks for it in one turn with one query, where a query for
 * each parent would cost a source one request for each.
 */
export type Batcher = {
  /** The children of `parent` along `edge`; `node` is the field asked for, which every parent of one list shares. */
  load(
    node: FieldNode,
    path: string,
    owner: Database.Database,
    edge: Edge,
    parent: Entity.Unknown,
    args: ListArgs,
  ): Promise<Entity.Unknown[]>;
  /** The fields whose list filled what was read for it, so that a parent may hold fewer children than it has. */
  readonly truncated: ReadonlySet<string>;
};

/** The id at the end of the address of a stored object, in a space and across spaces alike. */
const lastSegment = (uri: string): string => uri.slice(uri.lastIndexOf('/') + 1);

/** What a reference to `parent` may hold: its id, or its address where a source names it by a key of its own. */
const namesOf = (parent: Entity.Unknown): string[] => [
  parent.id,
  ...(Obj.isObject(parent) ? [String(Ref.make(parent).uri)] : []),
];

const refNames = (value: unknown): string[] => {
  if (Ref.isRef(value)) {
    const uri = String(value.uri);
    return [uri, lastSegment(uri)];
  }
  return Array.isArray(value) ? value.flatMap(refNames) : [];
};

/** The names of the parents a child belongs to: the end of a relation, or what its reference names. */
const parentsOf = (edge: Edge, child: Entity.Unknown): string[] => {
  if (edge.kind === 'incoming') {
    return refNames(Reflect.get(child, edge.property));
  }
  if (!Relation.isRelation(child)) {
    return [];
  }
  return [(edge.direction === 'outgoing' ? Relation.getSource(child) : Relation.getTarget(child)).id];
};

export const makeBatcher = (model: Model, limit: number = DEFAULT_BATCH_LIMIT): Batcher => {
  const pending = new Map<FieldNode, Map<Database.Database, Batch>>();
  const truncated = new Set<string>();
  let scheduled = false;

  const run = async ({ owner, edge, args, paths, waiters }: Batch): Promise<void> => {
    const parents = new Map(waiters.map(({ parent }) => [parent.id, parent]));
    const ids = [...parents.keys()];
    const { offset = 0, limit: size } = pageOf(args);
    // One parent keeps its own offset and limit in the query, where a source can stop early.
    const alone = ids.length === 1;
    // A list with no limit is read whole, as it is for one parent.
    const most = size === undefined ? undefined : Math.max(ids.length * (offset + size), limit);
    const query = edgeQuery(model, edge, ids, alone ? args : { ...args, offset: undefined, limit: most });
    if (!query) {
      waiters.forEach(({ resolve }) => resolve([]));
      return;
    }
    const read = await owner.query(Query.fromAst(query)).run();
    if (alone) {
      waiters.forEach(({ resolve }) => resolve(read));
      return;
    }
    if (most !== undefined && read.length >= most) {
      paths.forEach((path) => truncated.add(path));
    }
    const groups = new Map<string, Entity.Unknown[]>();
    for (const child of read) {
      for (const name of new Set(parentsOf(edge, child))) {
        const group = groups.get(name);
        if (group) {
          group.push(child);
        } else {
          groups.set(name, [child]);
        }
      }
    }
    for (const { parent, resolve } of waiters) {
      const children = namesOf(parent).flatMap((name) => groups.get(name) ?? []);
      resolve([...new Set(children)].slice(offset, size === undefined ? undefined : offset + size));
    }
  };

  const flush = (): void => {
    scheduled = false;
    const batches = [...pending.values()].flatMap((byOwner) => [...byOwner.values()]);
    pending.clear();
    for (const batch of batches) {
      run(batch).catch((error) => batch.waiters.forEach(({ reject }) => reject(error)));
    }
  };

  return {
    truncated,
    load: (node, path, owner, edge, parent, args) =>
      new Promise((resolve, reject) => {
        const byOwner = pending.get(node) ?? new Map<Database.Database, Batch>();
        pending.set(node, byOwner);
        const batch = byOwner.get(owner) ?? { owner, edge, args, paths: new Set<string>(), waiters: [] };
        byOwner.set(owner, batch);
        batch.paths.add(path);
        batch.waiters.push({ parent, resolve, reject });
        if (!scheduled) {
          scheduled = true;
          // After the executor has asked for every parent of the list, which it does over several microtasks.
          setTimeout(flush, 0);
        }
      }),
  };
};
