//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Feed, Obj, Ref } from '@dxos/echo';

/** The feed `source` names: the object itself, or the feed it holds (a Mailbox's `feed`). */
export const resolveFeed = Effect.fn(function* (source: Obj.Unknown) {
  if (Obj.instanceOf(Feed.Feed, source)) {
    return source;
  }
  const feedRef = 'feed' in source ? source.feed : undefined;
  if (Ref.isRef(feedRef)) {
    const feed = yield* Database.load(feedRef);
    if (Obj.instanceOf(Feed.Feed, feed)) {
      return feed;
    }
  }
  return yield* Effect.die(new Error('The source is not a feed and holds none.'));
});
