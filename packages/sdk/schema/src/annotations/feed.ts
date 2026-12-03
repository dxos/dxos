//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';

import { Annotation, Entity, Feed, Filter, Obj, Order, Query, Ref, Scope, Type } from '@dxos/echo';

/**
 * Identifies a schema as an object that owns a canonical feed, naming the property that holds the
 * `Ref<Feed>`. Carrying the property name (rather than a bare `true`) is what lets a generic host
 * resolve the feed without hardcoding `.feed` — see {@link getFeedRef}.
 */
export const FeedAnnotation = Annotation.make({
  id: 'org.dxos.annotation.feed',
  schema: Schema.Struct({
    /** Name of the property holding the canonical `Ref<Feed>`. */
    property: Schema.String,
  }),
});

/** @returns True if the schema is annotated as a feed owner. */
export const isFeedOwnerSchema = (schema: Type.AnyEntity): boolean =>
  Option.isSome(FeedAnnotation.get(Type.getSchema(schema)));

/**
 * The canonical feed reference of a feed-owning object, resolved through the property named by
 * {@link FeedAnnotation}. Undefined when the object's schema is unannotated or the property is empty.
 */
export const getFeedRef = (obj: Obj.Unknown): Ref.Unknown | undefined => {
  const type = Obj.getType(obj);
  if (!type) {
    return undefined;
  }

  const annotation = FeedAnnotation.get(Type.getSchema(type));
  if (Option.isNone(annotation)) {
    return undefined;
  }

  const candidate: unknown = Obj.getValue(obj, [annotation.value.property]);
  return Ref.isRef(candidate) ? candidate : undefined;
};

/**
 * Set on a feed to the position of the newest item a view has shown. One value for the space, so a feed one member
 * has read is read for everyone. A concurrent write can leave a lower position, which shows read items as unread
 * until a view catches up, never the reverse. A feed no view has opened has none and is never unread.
 */
export const FeedReadAnnotation = Annotation.make({
  id: 'org.dxos.annotation.feed-read',
  schema: Schema.Number,
});

/** Stands for "nothing positioned yet" in {@link FeedReadAnnotation}. */
const NONE_READ = -1;

/** How many of a feed's newest items {@link feedHeadPositionAtom} reads first, past local writes still pending. */
const PENDING_WINDOW = 16;

/**
 * The position of the feed's newest positioned item on any branch, or -1 while it has none. EDGE stamps a position onto
 * an item after it is written, which changes the item but not which item is newest, so this follows the items as well
 * as the query. Local writes wait for a position, so this reads the newest few items and takes the highest position
 * among them, reading eight times as many while every item read is pending. While a wider read loads, it keeps the
 * last position it had.
 */
export const feedHeadPositionAtom = Atom.family((feed: Feed.Feed): Atom.Atom<number> => {
  const db = Obj.getDatabase(feed);
  if (!db) {
    return Atom.make(NONE_READ);
  }
  const scope = Scope.feed(Obj.getURI(feed, { prefer: 'absolute' }).toString(), { walk: { branch: 'all' } });
  const windows: ReturnType<typeof db.query>[] = [];
  const newest = (index: number) =>
    (windows[index] ??= db.query(
      Query.select(Filter.everything())
        .from(scope)
        .orderBy(Order.natural('desc'))
        .limit(PENDING_WINDOW * 8 ** index),
    ));
  return Atom.make((get) => {
    for (let index = 0; ; index++) {
      const items = get(newest(index).atom);
      const positions = items.map((item) => Feed.getPosition(get(Entity.atom(item)))).filter(Number.isFinite);
      if (positions.length > 0) {
        return Math.max(...positions);
      }
      if (items.length < PENDING_WINDOW * 8 ** index) {
        return Option.getOrElse(get.self<number>(), () => NONE_READ);
      }
    }
  });
});

/**
 * Records that a view has shown the feed up to `position`, from {@link feedHeadPositionAtom}. Only moves forward, and
 * starts tracking a feed nobody has viewed.
 */
export const markFeedRead = (feed: Feed.Feed, position: number): void => {
  const read = Option.getOrUndefined(Annotation.get(feed, FeedReadAnnotation));
  if (read === undefined || position > read) {
    Obj.update(feed, (feed) => Annotation.set(feed, FeedReadAnnotation, position));
  }
};

/** Whether the feed has a positioned item past what a view has shown. */
export const feedUnreadAtom = Atom.family((feed: Feed.Feed): Atom.Atom<boolean> =>
  Atom.make((get) => {
    const read = Option.getOrUndefined(get(Annotation.atom(feed, FeedReadAnnotation)));
    return read !== undefined && get(feedHeadPositionAtom(feed)) > read;
  }),
);
