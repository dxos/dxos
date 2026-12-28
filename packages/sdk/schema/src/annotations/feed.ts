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
 * Set on a feed to the cursor of the newest item a view has shown. One value for the space, so a feed one member has
 * read is read for everyone. A concurrent write can leave an earlier cursor, which shows read items as unread until a
 * view catches up, never the reverse. A feed no view has opened has none and is never unread.
 */
export const FeedReadAnnotation = Annotation.make({
  id: 'org.dxos.annotation.feed-read',
  schema: Feed.Cursor,
});

/** The later of two cursors in append order. */
const laterCursor = (left: Feed.Cursor, right: Feed.Cursor): Feed.Cursor =>
  Feed.compareCursors(left, right) >= 0 ? left : right;

/**
 * The greatest position any item of the feed holds, on any branch, or {@link Feed.START} while none has one. An edit
 * moves its item to the position the edit gets, and a deletion takes its item out, each once it has a position. Local
 * writes wait for EDGE to give them one, so this asks only for positioned items: however many are pending, it reads the
 * same few blocks.
 */
export const feedHeadCursorAtom = Atom.family((feed: Feed.Feed): Atom.Atom<Feed.Cursor> => {
  const db = Obj.getDatabase(feed);
  if (!db) {
    return Atom.make(Feed.START);
  }
  const newest = db.query(
    Query.select(Filter.feedCursor({ positions: 'edge' }))
      .from(Scope.feed(Obj.getURI(feed, { prefer: 'absolute' }).toString(), { walk: { branch: 'all' } }))
      .orderBy(Order.natural('desc'))
      .limit(1),
  );
  return Atom.make((get) => {
    const items = get(newest.atom);
    // The object can hold a newer block than the query read, one still without a position, so both are asked.
    const read = newest.entries.flatMap(({ resolution }) =>
      resolution?.version?.kind === 'feed' ? [Feed.Cursor.make(String(resolution.version.insertionId))] : [],
    );
    const held = items.flatMap((item) => Feed.getCursor(get(Entity.atom(item))) ?? []);
    const cursors = [...read, ...held];
    return cursors.length > 0
      ? cursors.reduce(laterCursor)
      : Option.getOrElse(get.self<Feed.Cursor>(), () => Feed.START);
  });
});

/**
 * Records that a view has shown the feed up to `cursor`, from {@link feedHeadCursorAtom}. Only moves forward, and starts
 * tracking a feed nobody has viewed.
 */
export const markFeedRead = (feed: Feed.Feed, cursor: Feed.Cursor): void => {
  const read = Option.getOrUndefined(Annotation.get(feed, FeedReadAnnotation));
  if (read === undefined || Feed.compareCursors(cursor, read) > 0) {
    Obj.update(feed, (feed) => Annotation.set(feed, FeedReadAnnotation, cursor));
  }
};

/** Whether the feed has a positioned item past what a view has shown. */
export const feedUnreadAtom = Atom.family((feed: Feed.Feed): Atom.Atom<boolean> =>
  Atom.make((get) => {
    const read = Option.getOrUndefined(get(Annotation.atom(feed, FeedReadAnnotation)));
    return read !== undefined && Feed.compareCursors(get(feedHeadCursorAtom(feed)), read) > 0;
  }),
);
