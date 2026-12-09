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
import { Source } from '@dxos/pipeline';

import { RoutineOperation } from '#types';

import { makeRoutine } from '../util/index.ts';
import ResetRoutineHandler from './reset-routine.ts';

const PIPELINE = 'extract';

/** What the feed holds. */
const Item = Type.makeObject(DXN.make('com.example.type.item', '0.1.0'))(Schema.Struct({ text: Schema.String }));

/** What the manager saw at each rewind: the trigger, and where the script's own position on the feed stood then. */
const resets: { trigger: string; remote: boolean; scriptAtStart: boolean }[] = [];

/** The feed whose script position the manager reads when it is asked to rewind. */
let observed: Feed.Feed | undefined;

/** Stands in for the aggregate manager, whose real implementation rewinds a `remote` trigger on EDGE over HTTP. */
const TestManager = Layer.succeed(Trigger.ManagerService, {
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
            scriptAtStart: observed !== undefined && Source.cursor(observed, PIPELINE) === Feed.START,
          });
        }),
  runPending: () => Effect.void,
});

const TestLayer = AssistantTestLayer({
  operationHandlers: OperationHandlerSet.make(ResetRoutineHandler),
  types: [Routine.Routine, Trigger.Trigger, Script.Script, Feed.Feed, Item],
  disableLlmMemoization: true,
  // `ResetRoutine` declares `Capability.Service`; an empty manager discharges it (the handler never reads it).
  extraServices: Layer.mergeAll(
    Layer.succeed(Capability.Service, CapabilityManager.make({ registry: Registry.make() })),
    TestManager,
  ),
});

describe('ResetRoutine', () => {
  for (const remote of [true, false]) {
    it.effect(
      `rewinds the script's position before it hands a ${remote ? 'remote' : 'local'} feed trigger to the manager`,
      Effect.fnUntraced(
        function* ({ expect }) {
          resets.length = 0;
          const { routine, trigger, feed } = yield* addPipeline(remote);
          observed = feed;
          // A run moves the script's own position past what it read.
          yield* Source.feed(feed, { name: PIPELINE, filter: Filter.type(Item) }, () => Effect.void);
          expect(Source.cursor(feed, PIPELINE)).not.toBe(Feed.START);

          yield* Operation.invoke(RoutineOperation.ResetRoutine, { routine: Ref.make(routine) });

          // EDGE replays as soon as the trigger is rewound, so the script's position must already be at the start.
          expect(resets).toEqual([{ trigger: trigger.id, remote, scriptAtStart: true }]);
        },
        Effect.provide(TestLayer),
        TestHelpers.provideTestContext,
      ),
    );
  }

  it.effect(
    'refuses a routine whose trigger keeps no position',
    Effect.fnUntraced(
      function* ({ expect }) {
        resets.length = 0;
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
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/** A pipeline over a feed that holds one item, with its feed trigger local or remote. */
const addPipeline = Effect.fnUntraced(function* (remote: boolean) {
  const feed = yield* Database.add(Feed.make());
  yield* Feed.append(feed, [Obj.make(Item, { text: 'Hello' })]);
  const script = yield* Database.add(Script.make({ name: 'Extract', source: 'return 1;' }));
  const trigger = Trigger.make({ enabled: true, remote, spec: Trigger.specFeed(feed) });
  const routine = yield* Database.add(
    makeRoutine({ name: 'Pipeline', pipeline: true, spec: { kind: 'runnable', runnable: Ref.make(script) }, trigger }),
  );
  yield* Database.flush({ indexes: true });
  return { routine, trigger, feed };
});
