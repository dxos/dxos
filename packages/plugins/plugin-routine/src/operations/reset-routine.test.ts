//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, DXN, Feed, Filter, Obj, Ref, Type } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { invariant } from '@dxos/invariant';
import { Cursor } from '@dxos/link';
import { Source } from '@dxos/pipeline';

import { RoutineOperation } from '#types';

import { ensurePipelineCursor, makeRoutine } from '../util/index.ts';
import ResetRoutineHandler from './reset-routine.ts';

const PIPELINE = 'extract';

/** What the feed holds. */
const Item = Type.makeObject(DXN.make('com.example.type.item', '0.1.0'))(Schema.Struct({ text: Schema.String }));

type Reset = { trigger: string; remote: boolean; positionAtStart: boolean };

/**
 * Stands in for the aggregate manager, whose real implementation rewinds a `remote` trigger on EDGE over HTTP, and
 * records what it saw at each rewind: the trigger, and whether the position `watch` holds stood at the start then.
 */
const recordingManager = () => {
  const resets: Reset[] = [];
  const watch: { position?: Obj.Unknown } = {};
  const layer = Layer.succeed(Trigger.ManagerService, {
    triggers: Atom.make<readonly Trigger.State[]>([]),
    localDispatcherEnabled: false,
    invokeTrigger: () => Effect.void,
    resetTrigger: ({ trigger }) =>
      trigger.spec?.kind !== 'feed'
        ? Effect.fail(new Trigger.TriggerNotResettableError(trigger.id))
        : Effect.sync(() => {
            resets.push({
              trigger: trigger.id,
              remote: trigger.remote === true,
              positionAtStart: watch.position !== undefined && Source.cursor(watch.position) === Feed.START,
            });
          }),
    runPending: () => Effect.void,
  });
  return { resets, watch, layer };
};

const testLayer = (manager: Layer.Layer<Trigger.ManagerService>) =>
  AssistantTestLayer({
    operationHandlers: OperationHandlerSet.make(ResetRoutineHandler),
    types: [Routine.Routine, Trigger.Trigger, Script.Script, Feed.Feed, Cursor.Cursor, Item],
    disableLlmMemoization: true,
    // `ResetRoutine` declares `Capability.Service`; an empty manager discharges it (the handler never reads it).
    extraServices: Layer.mergeAll(
      Layer.succeed(Capability.Service, CapabilityManager.make({ registry: Registry.make() })),
      manager,
    ),
  });

/** Runs the routine's pipeline once, which moves its position past what the feed holds. */
const runPipeline = Effect.fnUntraced(function* (routine: Routine.Routine) {
  const feed = yield* feedOf(routine);
  yield* Source.feed(feed, { name: PIPELINE, cursor: routine.cursor, filter: Filter.type(Item) }, () => Effect.void);
});

/** The feed the routine's first trigger watches. */
const feedOf = Effect.fnUntraced(function* (routine: Routine.Routine) {
  const trigger = yield* Database.load(routine.triggers[0]);
  invariant(trigger.spec?.kind === 'feed' && trigger.spec.feed, 'The routine has no feed trigger.');
  return yield* Database.load(trigger.spec.feed);
});

const positionOf = Effect.fnUntraced(function* (routine: Routine.Routine) {
  invariant(routine.cursor, 'The routine has no position.');
  return yield* Database.load(routine.cursor);
});

describe('ResetRoutine', () => {
  for (const remote of [true, false]) {
    it.effect(
      `rewinds the routine's position before it hands a ${remote ? 'remote' : 'local'} feed trigger to the manager`,
      Effect.fnUntraced(function* ({ expect }) {
        const { resets, watch, layer } = recordingManager();
        yield* Effect.gen(function* () {
          const feed = yield* addFeed();
          const { routine, triggers } = yield* addPipeline(feed, remote, 1);
          const position = yield* positionOf(routine);
          watch.position = position;
          yield* runPipeline(routine);
          expect(Source.cursor(position)).not.toBe(Feed.START);

          yield* Operation.invoke(RoutineOperation.ResetRoutine, { routine: Ref.make(routine) });

          // EDGE replays as soon as the trigger is rewound, so the position must already be at the start.
          expect(resets).toEqual(triggers.map((trigger) => ({ trigger: trigger.id, remote, positionAtStart: true })));
        }).pipe(Effect.provide(testLayer(layer)));
      }, TestHelpers.provideTestContext),
    );
  }

  it.effect(
    "rewinds every trigger and only this routine's position, leaving another pipeline's over the same feed",
    Effect.fnUntraced(function* ({ expect }) {
      const { resets, watch, layer } = recordingManager();
      yield* Effect.gen(function* () {
        const feed = yield* addFeed();
        const first = yield* addPipeline(feed, false, 2);
        const second = yield* addPipeline(feed, false, 1);
        const firstPosition = yield* positionOf(first.routine);
        const secondPosition = yield* positionOf(second.routine);
        expect(Obj.getURI(firstPosition)).not.toBe(Obj.getURI(secondPosition));
        watch.position = firstPosition;
        yield* runPipeline(first.routine);
        yield* runPipeline(second.routine);
        const secondBefore = Source.cursor(secondPosition);
        expect(secondBefore).not.toBe(Feed.START);

        yield* Operation.invoke(RoutineOperation.ResetRoutine, { routine: Ref.make(first.routine) });

        expect(resets).toEqual(
          first.triggers.map((trigger) => ({ trigger: trigger.id, remote: false, positionAtStart: true })),
        );
        expect(Source.cursor(firstPosition)).toBe(Feed.START);
        expect(Source.cursor(secondPosition)).toBe(secondBefore);
      }).pipe(Effect.provide(testLayer(layer)));
    }, TestHelpers.provideTestContext),
  );

  it.effect(
    'refuses a routine whose trigger keeps no position',
    Effect.fnUntraced(function* ({ expect }) {
      const { resets, layer } = recordingManager();
      yield* Effect.gen(function* () {
        const script = yield* Database.add(Script.make({ name: 'Scan', source: 'return 1;' }));
        const trigger = Trigger.make({ enabled: true, spec: Trigger.specTimer('*/10 * * * *') });
        const routine = yield* Database.add(
          makeRoutine({ name: 'Timer', spec: { kind: 'runnable', runnable: Ref.make(script) }, trigger }),
        );
        yield* Database.flush();

        const exit = yield* Effect.exit(
          Operation.invoke(RoutineOperation.ResetRoutine, { routine: Ref.make(routine) }),
        );

        expect(exit._tag).toBe('Failure');
        expect(resets).toEqual([]);
      }).pipe(Effect.provide(testLayer(layer)));
    }, TestHelpers.provideTestContext),
  );
});

/** A feed that holds one item. */
const addFeed = Effect.fnUntraced(function* () {
  const feed = yield* Database.add(Feed.make());
  yield* Feed.append(feed, [Obj.make(Item, { text: 'Hello' })]);
  return feed;
});

/** A pipeline over the feed with `count` feed triggers, local or remote, and the position Cursor it owns. */
const addPipeline = Effect.fnUntraced(function* (feed: Feed.Feed, remote: boolean, count: number) {
  const script = yield* Database.add(Script.make({ name: 'Extract', source: 'return 1;' }));
  const triggers = Array.from({ length: count }, () =>
    Trigger.make({ enabled: true, remote, spec: Trigger.specFeed(feed) }),
  );
  const routine = yield* Database.add(
    makeRoutine({
      name: 'Pipeline',
      pipeline: true,
      spec: { kind: 'runnable', runnable: Ref.make(script) },
      triggers: triggers.map((trigger) => Ref.make(trigger)),
    }),
  );
  yield* ensurePipelineCursor(routine);
  yield* Database.flush({ indexes: true });
  return { routine, triggers };
});
