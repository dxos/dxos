//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';

import {
  Aggregate,
  type Database,
  DXN,
  EID,
  Entity,
  Filter,
  Obj,
  Query,
  type QueryResult,
  Ref,
  Type,
} from '@dxos/echo';

import { getEntityTitle } from '../ObjectCard/index.ts';
import { type SchemaRef, findType, getTypeRefs, readRefTargets } from '../SchemaDiagram/index.ts';
import {
  type BrowserPage,
  type BrowserPageAtom,
  type BrowserPageOptions,
  type BrowserSource,
} from './browser-source.ts';

const EMPTY_PAGE: BrowserPage = { entities: [], truncated: false };

/** Reads the objects of a space from its database. Every page is a live query. */
export const createDatabaseSource = (db: Database.Database, types: readonly Type.AnyEntity[]): BrowserSource => {
  // A query made inside an atom that recomputes must be the same one each time, or each run leaks a subscription.
  const byIds = Atom.family((key: string): Atom.Atom<Entity.Unknown[] | undefined> =>
    live(db.query(Query.select(Filter.id(...key.split(',').filter((id) => Obj.ID.isValid(id)))))),
  );
  const resolve = (ids: readonly string[]) => byIds(ids.join(','));

  const refsOf = (entity: Entity.Unknown): SchemaRef[] => {
    const type = Entity.getType(entity);
    return type ? getTypeRefs(type, types) : [];
  };

  return {
    types,

    counts: Atom.map(
      db.query(Query.select(Filter.everything()).aggregate({ type: Aggregate.type(), count: Aggregate.count() })).atom,
      (records) => {
        const counts: Record<string, number> = {};
        for (const { type, count } of records) {
          const typename = type && DXN.isDXN(type) ? DXN.getName(type) : undefined;
          if (typename) {
            counts[typename] = (counts[typename] ?? 0) + count;
          }
        }
        return counts;
      },
    ),

    query: (typename, { filter, limit }) => {
      const type = findType(types, typename);
      if (!type) {
        return Atom.make(EMPTY_PAGE);
      }
      const words = wordsOf(filter);
      const selection = words.length
        ? Filter.and(Filter.type(type), Filter.text(filter, { type: 'full-text' }))
        : Filter.type(type);
      return Atom.map(
        live(db.query(Query.select(selection).limit(limit + 1))),
        (entities) => entities && toPage(entities, limit),
      );
    },

    targets: (ids, path, options) =>
      Atom.make((get) => {
        const owners = get(resolve(ids));
        if (!owners) {
          return undefined;
        }
        const targets = inOrder(owners, ids).flatMap((entity) => {
          const snapshot = get(Entity.atom(entity));
          return refsOf(entity)
            .filter((ref) => ref.path === path)
            .flatMap((ref) => readRefTargets(ref, snapshot))
            .flatMap(({ ref }) => entityIdOf(ref) ?? []);
        });
        const unique = [...new Set(targets)];
        if (unique.length === 0) {
          return EMPTY_PAGE;
        }
        const found = get(resolve(unique));
        return found && filterPage(inOrder(found, unique), options);
      }),

    incoming: (ids, typename, path, options) => {
      const type = findType(types, typename);
      const ref = type && getTypeRefs(type, types).find((ref) => ref.path === path);
      if (!type || !ref) {
        return Atom.make(EMPTY_PAGE);
      }
      const anchors = Query.select(Filter.id(...ids.filter((id) => Obj.ID.isValid(id))));
      if (!ref.keyed) {
        // By AST, since `referencedBy` types the path by the properties of a type known when compiling.
        const query = Query.fromAst({
          type: 'incoming-references',
          anchor: anchors.ast,
          property: path,
          typename: Type.getURI(type),
        });
        return pageOf(db, query, options);
      }
      // The path of a ref in a map has its key in it, which a query on the path does not match.
      const referrers = live(db.query(anchors.referencedBy(Type.getURI(type))));
      return Atom.make((get) => {
        const entities = get(referrers)?.filter((entity) =>
          readRefTargets(ref, get(Entity.atom(entity))).some(({ ref }) => ids.includes(entityIdOf(ref) ?? '')),
        );
        return entities && filterPage(entities, options);
      });
    },

    relations: (ids, typename, end, options) => {
      const type = findType(types, typename);
      if (!type) {
        return Atom.make(EMPTY_PAGE);
      }
      const anchors = Query.select(Filter.id(...ids.filter((id) => Obj.ID.isValid(id))));
      const uri = Type.getURI(type);
      return pageOf(db, end === 'source' ? anchors.sourceOf(uri) : anchors.targetOf(uri), options);
    },

    titles: (entities) =>
      Atom.make((get) => {
        const ids = entities.flatMap((entity) => {
          const snapshot = get(Entity.atom(entity));
          return refsOf(entity)
            .filter(({ many }) => !many)
            .flatMap((ref) => readRefTargets(ref, snapshot))
            .flatMap(({ ref }) => entityIdOf(ref) ?? []);
        });
        const targets = (ids.length > 0 && get(resolve([...new Set(ids)].toSorted()))) || [];
        return Object.fromEntries(
          targets.map((target) => {
            const type = Entity.getType(target);
            return [target.id, type ? getEntityTitle(type, get(Entity.atom(target)), types) : ''];
          }),
        );
      }),
  };
};

/** The id of the object a ref points at, unless something other than an object of a space. */
export const entityIdOf = (ref: Ref.Unknown): string | undefined =>
  EID.isEID(ref.uri) ? EID.getEntityId(ref.uri) : undefined;

/** A page of what leads on from a selection. The index matches text over all objects, so here it is matched in memory. */
const pageOf = (
  db: Database.Database,
  query: Query.Query<Entity.Unknown>,
  options: BrowserPageOptions,
): BrowserPageAtom =>
  Atom.map(
    live(db.query(options.filter.trim() ? query : query.limit(options.limit + 1))),
    (entities) => entities && filterPage(entities, options),
  );

/** The results of a query, undefined until it has some or is known to have none, which its own atom does not tell. */
const live = <T>(query: QueryResult.QueryResult<T>): Atom.Atom<T[] | undefined> =>
  Atom.make((get) => {
    let results: T[] | undefined;
    let started = false;
    const unsubscribe = query.subscribe(
      () => {
        results = query.runSync();
        if (started) {
          get.setSelf(results);
        }
      },
      { fire: true },
    );
    get.addFinalizer(unsubscribe);
    started = true;
    return results;
  });

const filterPage = (entities: readonly Entity.Unknown[], { filter, limit }: BrowserPageOptions): BrowserPage => {
  const words = wordsOf(filter);
  return toPage(words.length ? entities.filter((entity) => matches(entity, words)) : entities, limit);
};

const toPage = (entities: readonly Entity.Unknown[], limit: number): BrowserPage => ({
  entities: entities.slice(0, limit),
  truncated: entities.length > limit,
});

const inOrder = (entities: readonly Entity.Unknown[], ids: readonly string[]): Entity.Unknown[] => {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

const wordsOf = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether each word is somewhere in the object's text, as the index has it. */
const matches = (entity: Entity.Unknown, words: string[]): boolean => {
  const text = textsOf(entity).join('\n').toLowerCase();
  return words.every((word) => text.includes(word));
};

const textsOf = (value: unknown): string[] => {
  if (typeof value === 'string') {
    return [value];
  }
  return typeof value === 'object' && value !== null && !Ref.isRef(value)
    ? Object.entries(value).flatMap(([key, part]) => (key === 'id' ? [] : textsOf(part)))
    : [];
};
