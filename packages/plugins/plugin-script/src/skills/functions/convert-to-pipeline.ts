//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Database, Feed, Obj, QueryAST, Ref, URI } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

import { ConvertToPipeline } from './definitions.ts';
import { resolveFeed } from './feed.ts';

export default ConvertToPipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ routine: routineRef, source: sourceRef }) {
      const routine = yield* Database.load(routineRef);
      const runnable = Routine.runnableRef(routine);
      const script = runnable ? yield* Database.load(runnable) : undefined;
      if (!Obj.instanceOf(Script.Script, script)) {
        return yield* Effect.die(
          new Error('This routine does not run a Script, which is the only kind this tool can convert.'),
        );
      }
      if (routine.triggers.length > 1) {
        return yield* Effect.die(new Error('This routine has more than one trigger; a pipeline has one.'));
      }
      const trigger = routine.triggers.length === 1 ? yield* Database.load(routine.triggers[0]) : undefined;
      const spec = trigger?.spec;
      if (spec !== undefined && spec.kind !== 'subscription' && spec.kind !== 'feed') {
        return yield* Effect.die(
          new Error(
            `This routine runs on a ${spec.kind} trigger, which is not a feed's items; a pipeline reads a feed.`,
          ),
        );
      }

      const feed = sourceRef
        ? yield* resolveFeed(yield* Database.load(sourceRef))
        : spec?.kind === 'feed' && spec.feed
          ? yield* Database.load(spec.feed)
          : spec?.kind === 'subscription'
            ? yield* subscribedFeed(spec)
            : undefined;
      if (feed === undefined) {
        return yield* Effect.die(
          new Error(
            "The routine's trigger names no single feed; pass the feed, or the mailbox that holds it, as source.",
          ),
        );
      }

      // A feed trigger keeps a cursor, so the pipeline knows how far it has read and can be reset to the start.
      const feedSpec = Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE });
      const previousFeed = spec?.kind === 'feed' && spec.feed ? yield* Database.load(spec.feed) : undefined;
      if (trigger !== undefined) {
        // The trigger is rewritten, not replaced: the routine's history is read by its trigger's id.
        Obj.update(trigger, (trigger) => {
          trigger.spec = feedSpec;
          // A cursor is a position in one feed, so another feed is read from its start.
          if (previousFeed !== undefined && previousFeed.id !== feed.id) {
            Annotation.set(trigger, Feed.CursorAnnotation, Feed.START);
          }
        });
      }
      // Disabled when new: nothing ran this routine by itself before, so nothing does until the user deploys it.
      const added =
        trigger === undefined
          ? Trigger.make({ runnable: Ref.make(script), spec: feedSpec, enabled: false })
          : undefined;
      Obj.update(routine, (routine) => {
        routine.pipeline = true;
        if (added !== undefined) {
          routine.triggers = [Ref.make(added)];
        }
      });
      yield* Wire.ensurePipelineCursor(routine);
      return { routine: Obj.getURI(routine), script: Obj.getURI(script) };
    }),
  ),
);

/** The one feed a subscription's query reads from; none when it reads a space, or more than one feed. */
const subscribedFeed = Effect.fn(function* (spec: Trigger.SubscriptionSpec) {
  const uris = new Set<string>();
  QueryAST.visit(spec.query.ast, (node) => {
    if (node.type === 'from' && node.from._tag === 'scope') {
      for (const scope of node.from.scopes) {
        if (scope._tag === 'feed') {
          uris.add(scope.feedUri);
        }
      }
    }
  });
  const [uri] = uris;
  if (uris.size !== 1) {
    return undefined;
  }
  // A ref made by the database, since one made from a bare URI has nothing to load it with.
  const feed = yield* Database.load(yield* Database.makeRef(URI.make(uri)));
  return Obj.instanceOf(Feed.Feed, feed) ? feed : undefined;
});
