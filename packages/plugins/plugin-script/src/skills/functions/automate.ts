//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';

import { AutomateScript } from './definitions.ts';

/** The feed `source` names: the object itself, or the feed it holds (a Mailbox's `feed`). */
const resolveFeed = Effect.fn(function* (source: Obj.Unknown) {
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

export default AutomateScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: scriptRef, source: sourceRef, name }) {
      const script = yield* Database.load(scriptRef);
      const feed = yield* resolveFeed(yield* Database.load(sourceRef));
      // The trigger fires the script itself: a `Script` is an operation, so no registry record stands between. It
      // subscribes to the feed's items rather than being a `feed` trigger, which dispatches only items EDGE has
      // sequenced, so the script also runs on mail that has not reached EDGE yet.
      const trigger = Trigger.make({
        runnable: Ref.make(script),
        spec: Trigger.specSubscription(Query.select(Filter.everything()).from(feed)),
        enabled: true,
      });
      const routine = Routine.make({
        name: name ?? `${script.name ?? 'Script'} on new items`,
        spec: { kind: 'runnable', runnable: Ref.make(script) },
        triggers: [Ref.make(trigger)],
      });
      yield* Database.add(routine);
      return { routine: Obj.getURI(routine) };
    }),
  ),
);
