//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';

import { TrajectoryStore } from '@dxos/assistant';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as SqlService from '@dxos/compute/SqlService';
import { Database, Feed, Filter, Obj, Order, Query, Scope } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type URI } from '@dxos/keys';

import { EMPTY_VIEW, type TrajectoryView, loadViewBase, makeCachedTrajectoryView } from './trajectory-view.ts';

/** What {@link TrajectoryView} folds: the agent's events and the records older chats hold. */
const trajectoryItems = Filter.or(...TrajectoryStore.types.map((type) => Filter.type(type)));

/** The feed's items a trajectory is folded from, live and in local order: those after `cursor`, or all without one. */
export const trajectoryItemsAtom = (
  db: Database.Database,
  feedUri: URI.URI,
  cursor?: Feed.LocalCursor,
): Atom.Atom<readonly Obj.Unknown[]> =>
  db.query(
    Query.select(
      cursor === undefined ? trajectoryItems : Filter.and(trajectoryItems, Filter.feedCursor({ begin: cursor })),
    )
      .from(Scope.feed(feedUri.toString(), { walk: { branch: 'all' } }))
      .orderBy(Order.natural('asc')),
  ).atom;

/**
 * The feed of a chat folded into what the chat renders, live; empty while the feed is not stored. `store` holds the
 * checkpoints the view starts from; without it, or when it does not resolve, only this process's own are used.
 */
export const makeFeedTrajectory = (
  feed: Feed.Feed,
  store?: Layer.Layer<SqlService.SqlService, ServiceBroker.ServiceNotAvailableError>,
): Atom.Atom<TrajectoryView> => {
  const db = Obj.getDatabase(feed);
  const feedUri = Feed.getFeedUri(feed);
  if (!db || !feedUri) {
    return Atom.make(EMPTY_VIEW);
  }
  return makeCachedTrajectoryView({
    load: () => {
      const load = loadViewBase(feed).pipe(Effect.provide(Database.layer(db)));
      return EffectEx.runPromise(
        store
          ? load.pipe(
              Effect.provide(store),
              Effect.catch(() => load),
            )
          : load,
      );
    },
    // Held until the view loads its checkpoints again: a query's atom is memoized per result, so the query must be too.
    follow: (cursor) => trajectoryItemsAtom(db, feedUri, cursor),
  });
};

/**
 * How long a registry keeps a view after the last chat that showed it closes: long enough to move between chats, and
 * bounded because a kept view holds every message of its chat and a live query on the feed.
 */
const KEPT = Duration.minutes(5);

const keptTrajectory = Atom.family(([feed, broker]: readonly [Feed.Feed, ServiceBroker.ServiceBroker]) => {
  const spaceId = Obj.getDatabase(feed)?.spaceId;
  const store =
    spaceId &&
    ServiceBroker.provide({ space: spaceId }, SqlService.SqlService).pipe(
      Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, broker)),
    );
  return makeFeedTrajectory(feed, store).pipe(Atom.setIdleTTL(KEPT));
});

/**
 * {@link makeFeedTrajectory}, shared by every chat that shows `feed` and kept for a while after the last one closes, so
 * coming back to a long chat does not load its checkpoints and build each of its messages again.
 */
export const feedTrajectory = (feed: Feed.Feed, broker: ServiceBroker.ServiceBroker): Atom.Atom<TrajectoryView> =>
  // A feed that is not stored yet is not kept, or the chat would stay empty once it is.
  Obj.getDatabase(feed) ? keptTrajectory([feed, broker]) : makeFeedTrajectory(feed);
