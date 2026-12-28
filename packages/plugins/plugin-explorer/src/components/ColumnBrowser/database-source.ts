//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import * as Schedule from 'effect/Schedule';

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
  Tag,
  Type,
  URI,
} from '@dxos/echo';
import { log } from '@dxos/log';
import { Tagging, TagIndex } from '@dxos/schema';

import { getEntityTitle } from '../ObjectCard/index.ts';
import { type SchemaRef, findType, getTypeRefs, readRefTargets, readSecrets } from '../SchemaDiagram/index.ts';
import {
  type BrowserAnchor,
  type BrowserPage,
  type BrowserPageAtom,
  type BrowserPageOptions,
  type BrowserSource,
  type BrowserStars,
} from './browser-source.ts';

const EMPTY_PAGE: BrowserPage = { entities: [], truncated: false };
const FAILED_PAGE: BrowserPage = { ...EMPTY_PAGE, failed: true };

/** How often a query that has yet to be answered is asked whether it is; asking costs no request. */
const SETTLE_INTERVAL = '50 millis';

export type DatabaseSourceOptions = {
  /**
   * Finds the ids of the rows that addresses of a mounted source name, by address. The database reads a row by its
   * address alone, one request each, but many by their ids in one; so this reads each row unless told a cheaper way.
   */
  resolveAddresses?: (addresses: readonly string[]) => Effect.Effect<ReadonlyMap<string, string>>;
};

/** Reads the objects of a space, and the rows mounted into it, from its database. Every page is a live query. */
export const createDatabaseSource = (
  db: Database.Database,
  types: readonly Type.AnyEntity[],
  { resolveAddresses = loadAddresses(db) }: DatabaseSourceOptions = {},
): BrowserSource => {
  // A query made inside an atom that recomputes must be the same one each time, or each run leaks a subscription.
  const byIds = Atom.family((key: string): Atom.Atom<Answer | undefined> =>
    live(db.query(Query.select(Filter.id(...key.split(',').filter((id) => Obj.ID.isValid(id)))))),
  );
  const resolve = (ids: readonly string[]) => byIds(ids.join(','));

  const byAddresses = Atom.family((key: string) => Atom.make(resolveAddresses(key.split(' '))));

  /** The id each URI names, without those of nothing known; undefined until all are looked up. */
  const readIds = (get: Atom.AtomContext, uris: readonly string[]): ReadonlyMap<string, string> | undefined => {
    const local = uris.flatMap((uri): [string, string][] => {
      const id = localIdOf(db, uri);
      return id ? [[uri, id]] : [];
    });
    const addresses = uris.filter((uri) => !localIdOf(db, uri));
    if (addresses.length === 0) {
      return new Map(local);
    }
    const result = get(byAddresses(addresses.join(' ')));
    return AsyncResult.isSuccess(result)
      ? new Map([...local, ...result.value])
      : AsyncResult.isFailure(result)
        ? new Map(local)
        : undefined;
  };

  const refsOf = (entity: Entity.Unknown): SchemaRef[] => {
    const type = Entity.getType(entity);
    return type ? getTypeRefs(type, types) : [];
  };

  return {
    types,

    stars: createStars(db),

    counts: countTypes(db),

    query: (typename, options) => {
      const type = findType(types, typename);
      return type ? searchPage(db, type, options) : Atom.make(EMPTY_PAGE);
    },

    targets: (anchors, path, options) =>
      Atom.make((get) => {
        const owners = get(resolve(anchors.map(({ id }) => id)));
        if (!owners) {
          return undefined;
        }
        const uris = inOrder(
          owners.entities,
          anchors.map(({ id }) => id),
        ).flatMap((entity) => {
          const snapshot = get(Entity.atom(entity));
          return refsOf(entity)
            .filter((ref) => ref.path === path)
            .flatMap((ref) => readRefTargets(ref, snapshot))
            .map(({ ref }): string => ref.uri);
        });
        const unique = [...new Set(uris)];
        if (unique.length === 0) {
          return owners.failed ? { ...FAILED_PAGE, ...(owners.reason && { reason: owners.reason }) } : EMPTY_PAGE;
        }
        // Each target is a row to fetch, so those past the page are not asked for.
        const wanted = unique.slice(0, options.limit);
        const ids = readIds(get, wanted);
        if (!ids) {
          return undefined;
        }
        const known = [...new Set(wanted.flatMap((uri) => ids.get(uri) ?? []))];
        const found = known.length > 0 ? get(resolve(known)) : NO_ANSWER;
        if (!found) {
          return undefined;
        }
        const missing = wanted.filter((uri) => !ids.has(uri)).length + known.length - found.entities.length;
        return {
          // An owner that was not read may hold targets too; a target that was not is counted as missing instead.
          ...matchAnswer(
            {
              entities: inOrder(found.entities, known),
              cut: unique.length > wanted.length || owners.entities.length < new Set(anchors.map(({ id }) => id)).size,
              failed: owners.failed || found.failed,
              reason: owners.reason ?? found.reason,
            },
            options,
            get,
          ),
          ...(missing > 0 && { missing }),
        };
      }),

    incoming: (anchors, typename, path, options) => {
      const type = findType(types, typename);
      const ref = type && getTypeRefs(type, types).find((ref) => ref.path === path);
      if (!type || !ref) {
        return Atom.make(EMPTY_PAGE);
      }
      const local = anchors.filter(({ uri }) => localIdOf(db, uri));
      const mounted = anchors.filter(({ uri }) => !localIdOf(db, uri));
      return unionPages(
        [
          ...(local.length > 0 ? [localReferrers(db, type, ref, local, options)] : []),
          ...(mounted.length > 0 ? [mountedReferrers(db, type, ref, mounted, options)] : []),
        ],
        options.limit,
      );
    },

    relations: (anchors, typename, end, options) => {
      const type = findType(types, typename);
      if (!type) {
        return Atom.make(EMPTY_PAGE);
      }
      const selection = selectAnchors(anchors);
      const uri = Type.getURI(type);
      return pageOf(db, end === 'source' ? selection.sourceOf(uri) : selection.targetOf(uri), options);
    },

    titles: (entities) =>
      Atom.make((get) => {
        const uris = entities.flatMap((entity) => {
          const snapshot = get(Entity.atom(entity));
          return refsOf(entity)
            .filter(({ many }) => !many)
            .flatMap((ref) => readRefTargets(ref, snapshot))
            .map(({ ref }): string => ref.uri);
        });
        const unique = [...new Set(uris)].toSorted();
        const ids = unique.length > 0 ? readIds(get, unique) : undefined;
        if (!ids || ids.size === 0) {
          return {};
        }
        const targets = get(resolve([...new Set(ids.values())]))?.entities ?? [];
        const byId = new Map(targets.map((target) => [target.id, target]));
        return Object.fromEntries(
          [...ids].flatMap(([uri, id]) => {
            const target = byId.get(id);
            const type = target && Entity.getType(target);
            return type ? [[uri, getEntityTitle(type, get(Entity.atom(target)), types)]] : [];
          }),
        );
      }),
  };
};

/**
 * How many objects the space holds of each type, by typename, or by the type's address for a type the space stores;
 * the rows a query source mounts are not among them.
 */
export const countTypes = (db: Database.Database): Atom.Atom<Readonly<Record<string, number>>> =>
  Atom.map(
    db.query(Query.select(Filter.everything()).aggregate({ type: Aggregate.type(), count: Aggregate.count() })).atom,
    (records) => {
      const counts: Record<string, number> = {};
      for (const { type, count } of records) {
        // A type that the space stores is named by its address, and one in code by its name over every version.
        const key = type && DXN.isDXN(type) ? DXN.getName(type) : type ? String(type) : undefined;
        if (key) {
          counts[key] = (counts[key] ?? 0) + count;
        }
      }
      return counts;
    },
  );

/** How many rows are read by their address at once. */
const ADDRESS_CONCURRENCY = 8;

/** The id of each row the database can read by its address; one it cannot read is left out, and counted as missing. */
const loadAddresses =
  (db: Database.Database) =>
  (addresses: readonly string[]): Effect.Effect<ReadonlyMap<string, string>> =>
    Effect.forEach(
      addresses,
      (address) =>
        URI.isURI(address)
          ? Effect.tryPromise(() => db.makeRef(address).load()).pipe(
              Effect.map((entity): [string, string][] => [[address, entity.id]]),
              Effect.orElseSucceed((): [string, string][] => []),
            )
          : Effect.succeed([]),
      { concurrency: ADDRESS_CONCURRENCY },
    ).pipe(Effect.map((entries) => new Map(entries.flat())));

/**
 * The id of the object of the database's space that a URI names; undefined for one held elsewhere, such as a mounted
 * row or an object of another space, which an object here with the same id must not stand in for.
 */
const localIdOf = (db: Database.Database, uri: string): string | undefined => {
  if (!EID.isEID(uri)) {
    return undefined;
  }
  const spaceId = EID.getSpaceId(uri);
  return spaceId === undefined || spaceId === db.spaceId ? EID.getEntityId(uri) : undefined;
};

const selectAnchors = (anchors: readonly BrowserAnchor[]) =>
  Query.select(Filter.id(...anchors.map(({ id }) => id).filter((id) => Obj.ID.isValid(id))));

/** What refers to objects of the space, which its index finds at any path. */
const localReferrers = (
  db: Database.Database,
  type: Type.AnyEntity,
  ref: SchemaRef,
  anchors: readonly BrowserAnchor[],
  options: BrowserPageOptions,
): BrowserPageAtom => {
  const selection = selectAnchors(anchors);
  if (!ref.keyed) {
    // By AST, since `referencedBy` types the path by the properties of a type known when compiling.
    const query = Query.fromAst({
      type: 'incoming-references',
      anchor: selection.ast,
      property: ref.path,
      typename: Type.getURI(type),
    });
    return pageOf(db, query, options);
  }
  // The path of a ref in a map has its key in it, which a query on the path does not match.
  const ids = new Set(anchors.map(({ id }) => id));
  const referrers = live(db.query(selection.referencedBy(Type.getURI(type))));
  return Atom.make((get) => {
    const answer = get(referrers);
    return (
      answer &&
      matchAnswer(
        {
          ...answer,
          entities: answer.entities.filter((entity) =>
            readRefTargets(ref, get(Entity.atom(entity))).some(({ ref }) => ids.has(localIdOf(db, ref.uri) ?? '')),
          ),
        },
        options,
        get,
      )
    );
  });
};

/**
 * What refers to rows of a mounted source. A filter on the ref names a row by its address, which a web API also takes,
 * while no web API follows a ref back; and it reads no row of the anchor's source.
 */
const mountedReferrers = (
  db: Database.Database,
  type: Type.AnyEntity,
  ref: SchemaRef,
  anchors: readonly BrowserAnchor[],
  options: BrowserPageOptions,
): BrowserPageAtom => {
  // A filter names properties of the object itself, so it cannot say this of a ref inside a struct.
  if (ref.properties.length !== 1 || ref.keyed) {
    return Atom.make(FAILED_PAGE);
  }
  const typeUri = Type.getURI(type);
  const filters = anchors.map(({ uri }) => {
    const target = Ref.fromURI(uri);
    return Filter.type(typeUri, { [ref.path]: ref.many ? Filter.contains(target.noInline().encode()) : target });
  });
  return searchPage(db, type, options, filters.length === 1 ? filters[0] : Filter.or(...filters));
};

/** What a query has answered with so far. */
type Answer = {
  entities: Entity.Unknown[];
  /** A source cut its answer. */
  cut: boolean;
  /** A source refused the query or did not answer. */
  failed: boolean;
  /** What the source that failed said went wrong. */
  reason?: string;
};

/** How much larger each read of the hits of a search is than the one before it. */
const SEARCH_WINDOW_GROWTH = 4;

/** The most hits a search reads to fill a page, in pages. */
const MAX_SEARCH_WINDOW = 64;

const NO_ANSWER: Answer = { entities: [], cut: false, failed: false };

/** A page of the objects of a type that pass a filter, in which each source searches by itself. */
const searchPage = (
  db: Database.Database,
  type: Type.AnyEntity,
  { filter, limit }: BrowserPageOptions,
  condition?: Filter.Any,
): BrowserPageAtom => {
  // The index looks for each word of a text and a mounted source for the text as it is, but the index takes only one text.
  const text = wordsOf(filter).join(' ');
  // The index finds a text only beside the type, and takes alternatives only after them.
  const found = Query.select(
    text ? Filter.and(Filter.type(type), Filter.text(text, { type: 'full-text' })) : Filter.type(type),
  );
  const query = condition ? found.select(condition) : found;
  const words = wordsOf(filter);
  if (words.length === 0) {
    return Atom.map(live(db.query(query.limit(limit + 1))), (answer) => answer && toPage(answer, { limit }));
  }

  // A hit may be dropped below, so more hits are read while those kept leave the page short.
  const windows = new Map<number, Atom.Atom<Answer | undefined>>();
  const windowOf = (size: number) => {
    const made = windows.get(size) ?? live(db.query(query.limit(size)));
    windows.set(size, made);
    return made;
  };
  return Atom.make((get) => {
    let page: BrowserPage | undefined;
    for (let size = limit + 1; ; size *= SEARCH_WINDOW_GROWTH) {
      const answer = get(windowOf(size));
      if (!answer) {
        // What the window before this one gave is shown while this one is read.
        return page && { ...page, truncated: true };
      }
      // The index holds a password as it does any text, and a card that masks one must not be found by it.
      const entities = answer.entities.filter((entity) => {
        const type = Entity.getType(entity);
        const snapshot = get(Entity.atom(entity));
        const secrets = type ? readSecrets(type, snapshot) : NO_SECRETS;
        return secrets.size === 0 || matches(snapshot, words, secrets);
      });
      const isFull = answer.entities.length >= size;
      page = toPage({ ...answer, entities }, { limit });
      if (entities.length > limit || !isFull) {
        return page;
      }
      if (size * SEARCH_WINDOW_GROWTH > limit * MAX_SEARCH_WINDOW) {
        return { ...page, truncated: true };
      }
    }
  });
};

/** A page of what leads on from objects of the space. The index matches text over all objects, so here it is matched in memory. */
const pageOf = (
  db: Database.Database,
  query: Query.Query<Entity.Unknown>,
  options: BrowserPageOptions,
): BrowserPageAtom => {
  const answers = live(db.query(options.filter.trim() ? query : query.limit(options.limit + 1)));
  return Atom.make((get) => {
    const answer = get(answers);
    return answer && matchAnswer(answer, options, get);
  });
};

const STARRED_KEY = { source: Tag.CANONICAL_ORIGIN, id: 'starred' };

/** Stars are memberships of the space's tag index, by the id of the object, so a mounted row can have one. */
const createStars = (db: Database.Database): BrowserStars => {
  const indexes = db.query(Query.select(Filter.type(TagIndex.TagIndex))).atom;
  const tags = db.query(Query.select(Filter.foreignKeys(Tag.Tag, [STARRED_KEY]))).atom;
  // Its subscriptions end with its last reader, so a card that leaves holds none.
  const starred = Atom.family((id: string) =>
    Atom.make<boolean>((get) => {
      // Two members who each star first make a tag and an index each, so a star is in any of them.
      const uris = get(tags).map((tag) => Obj.getURI(tag).toString());
      const all = spaceIndexes(get(indexes));
      if (!Obj.ID.isValid(id)) {
        return false;
      }
      const read = () => all.some((index) => uris.some((uri) => TagIndex.bind(index).objects(uri).includes(id)));
      let previous = read();
      for (const index of all) {
        get.addFinalizer(
          Obj.subscribe(index, () => {
            const next = read();
            if (next !== previous) {
              previous = next;
              get.setSelf(next);
            }
          }),
        );
      }
      return previous;
    }),
  );

  // The index and the tag are made by the first star, so a space that is only read gets neither.
  const set = async (entity: Entity.Unknown, value: boolean) => {
    if (!Obj.isObject(entity)) {
      return;
    }
    const { all, uris } = await (preparing ??= prepare().finally(() => (preparing = undefined)));
    if (value) {
      Tagging.set(entity, uris[0], { index: all[0] });
    } else {
      all.forEach((index) => uris.forEach((uri) => Tagging.unset(entity, uri, { index })));
    }
  };

  /** One for the stars set at the same time, so that the first of them makes one index and one tag. */
  let preparing: Promise<{ all: TagIndex.TagIndex[]; uris: string[] }> | undefined;
  const prepare = async () => {
    const found = spaceIndexes(await db.query(Query.select(Filter.type(TagIndex.TagIndex))).run());
    const all = found.length > 0 ? found : [db.add(TagIndex.make())];
    const made = await Tag.findOrCreate(db, { key: STARRED_KEY, label: 'Starred', hue: 'amber' });
    const others = await db.query(Query.select(Filter.foreignKeys(Tag.Tag, [STARRED_KEY]))).run();
    return { all, uris: [...new Set([made, ...others].map((tag) => Obj.getURI(tag).toString()))] };
  };

  return {
    starred,
    set: (entity, value) => {
      set(entity, value).catch((error) => log.catch(error));
    },
  };
};

/** The indexes the space owns: one with a parent, as a mailbox's, is deleted with that parent. */
const spaceIndexes = (indexes: readonly TagIndex.TagIndex[]): TagIndex.TagIndex[] =>
  indexes.filter((index) => Obj.getParent(index) === undefined);

const unionPages = (pages: BrowserPageAtom[], limit: number): BrowserPageAtom => {
  const [only] = pages;
  if (pages.length === 1) {
    return only;
  }
  return Atom.make((get) => {
    const read = pages.map((page) => get(page));
    const known = read.filter((page) => page !== undefined);
    if (known.length < read.length) {
      return undefined;
    }
    const byId = new Map(known.flatMap(({ entities }) => entities).map((entity) => [entity.id, entity]));
    return {
      entities: [...byId.values()].slice(0, limit),
      truncated: byId.size > limit || known.some(({ truncated }) => truncated),
      ...(known.some(({ failed }) => failed) && { failed: true }),
      ...reasonOf(known.find(({ reason }) => reason)?.reason),
    };
  });
};

/**
 * What a query answers with; undefined until it has some results, or every source is known to have none. The query's
 * own atom tells neither that a source is still being asked nor that one failed.
 */
const live = (query: QueryResult.QueryResult<Entity.Unknown>): Atom.Atom<Answer | undefined> =>
  Atom.make((get) => {
    let started = false;
    let current: Answer | undefined;
    const isPending = () => query.sources.some(({ state }) => state === 'pending');
    const read = () => {
      const entities = query.runSync();
      const pending = isPending();
      const next: Answer | undefined =
        pending && entities.length === 0
          ? undefined
          : {
              entities,
              // Of a query whose sources have all answered, this says that one left rows out.
              cut: !pending && query.completeness === 'merged',
              failed: query.sources.some(({ state }) => state === 'failed'),
              reason: query.sources.find(({ state, message }) => state === 'failed' && message)?.message,
            };
      if (
        next?.entities === current?.entities &&
        next?.cut === current?.cut &&
        next?.failed === current?.failed &&
        next?.reason === current?.reason
      ) {
        return;
      }
      if (next?.failed && !current?.failed) {
        log.warn('a source did not answer a column', { reason: next.reason });
      }
      current = next;
      if (started) {
        get.setSelf(current);
      }
    };
    get.addFinalizer(query.subscribe(read, { fire: true }));
    // Subscribers hear of new results alone, and not of a source that answers with none or fails.
    const cancel = Effect.runCallback(
      Effect.sync(() => {
        read();
        return isPending();
      }).pipe(
        Effect.delay(SETTLE_INTERVAL),
        Effect.repeat({ while: (pending) => pending, schedule: Schedule.forever }),
      ),
    );
    get.addFinalizer(() => cancel());
    started = true;
    return current;
  });

const reasonOf = (reason: string | undefined): Pick<BrowserPage, 'reason'> => (reason ? { reason } : {});

const toPage = (
  { entities, cut, failed, reason }: Answer,
  { limit }: Pick<BrowserPageOptions, 'limit'>,
): BrowserPage => ({
  entities: entities.slice(0, limit),
  truncated: cut || entities.length > limit,
  ...(failed && { failed }),
  ...reasonOf(reason),
});

/**
 * The page of an answer whose text is searched in memory. It keeps what the answer says of its sources, and reads each
 * object through its atom, so that a change to its text is a change to the page.
 */
const matchAnswer = (
  { entities, cut, failed, reason }: Answer,
  { filter, limit }: BrowserPageOptions,
  get: Atom.AtomContext,
): BrowserPage => {
  const words = wordsOf(filter);
  const isMatch = (entity: Entity.Unknown) => {
    const snapshot = get(Entity.atom(entity));
    const type = Entity.getType(entity);
    // A card masks a password, so a search must not tell what it is either.
    return matches(snapshot, words, type ? readSecrets(type, snapshot) : NO_SECRETS);
  };
  const matching = words.length > 0 ? entities.filter(isMatch) : entities;
  return {
    entities: matching.slice(0, limit),
    truncated: cut || matching.length > limit,
    ...(cut && words.length > 0 && { searchedFirst: true }),
    ...(failed && { failed: true }),
    ...reasonOf(reason),
  };
};

const inOrder = (entities: readonly Entity.Unknown[], ids: readonly string[]): Entity.Unknown[] => {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

const wordsOf = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether each word is somewhere in the object's text, as the index has it. */
const matches = (entity: Entity.Snapshot, words: string[], secrets: ReadonlySet<string>): boolean => {
  const text = textsOf(entity, secrets).join('\n').toLowerCase();
  return words.every((word) => text.includes(word));
};

const NO_SECRETS: ReadonlySet<string> = new Set();

const textsOf = (value: unknown, secrets: ReadonlySet<string>): string[] => {
  if (typeof value === 'string') {
    return secrets.has(value) ? [] : [value];
  }
  return typeof value === 'object' && value !== null && !Ref.isRef(value)
    ? Object.entries(value).flatMap(([key, part]) => (key === 'id' ? [] : textsOf(part, secrets)))
    : [];
};
