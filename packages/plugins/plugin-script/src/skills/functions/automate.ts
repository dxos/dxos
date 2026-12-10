//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';

import { AutomateScript } from './definitions.ts';
import { resolveFeed } from './feed.ts';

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
