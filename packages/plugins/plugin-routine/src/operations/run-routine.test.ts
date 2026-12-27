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
import { ScriptRunner } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, DXN, Feed, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { Cursor } from '@dxos/link';

import { RoutineOperation } from '#types';

import { makeRoutine } from '../util/index.ts';
import RunRoutineHandler from './run-routine.ts';

/** Captures the input each run receives so the test can assert on it after the invocation. */
const received: unknown[] = [];

/** Trigger ids the monitor was asked to invoke — the seam a `remote` trigger must reach instead of running here. */
const monitorInvocations: string[] = [];

/** Trigger ids the monitor was asked to run on their pending items — where a pipeline's run by hand must go. */
const pendingRuns: string[] = [];

/** Stands in for the aggregate monitor, whose real implementation routes `remote` triggers to EDGE over HTTP. */
const TestMonitor = Layer.succeed(Trigger.ManagerService, {
  triggers: Atom.make<readonly Trigger.State[]>([]),
  localDispatcherEnabled: false,
  invokeTrigger: ({ trigger }) => Effect.sync(() => void monitorInvocations.push(trigger.id)),
  resetTrigger: () => Effect.void,
  runPending: ({ trigger }) => Effect.sync(() => void pendingRuns.push(trigger.id)),
});

/** The inputs each script run is handed, by a runner that evaluates nothing. */
const scriptInputs: unknown[] = [];

const TestScriptRunner = ScriptRunner.layer({
  run: (request) => Effect.sync(() => void scriptInputs.push(request.input)),
});

/**
 * Stand-in for a connector's sync operation: like `GoogleOperation.GoogleMailSync` it destructures a
 * required input, so a run that supplies none throws before the handler body.
 */
const TestRunnable = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.runnable'), name: 'Test Runnable' },
  input: Schema.Struct({ label: Schema.Any }),
  output: Schema.Void,
});

const TestLayer = AssistantTestLayer({
  operationHandlers: OperationHandlerSet.make(
    RunRoutineHandler,
    TestRunnable.pipe(
      Operation.withHandler(({ label }) => {
        received.push(label);
        return Effect.void;
      }),
    ),
  ),
  types: [Routine.Routine, Trigger.Trigger, Operation.PersistentOperation, Script.Script, Feed.Feed, Cursor.Cursor],
  disableLlmMemoization: true,
  // `RunRoutine` declares `Capability.Service`; an empty manager discharges it (the handler never reads it).
  extraServices: Layer.mergeAll(
    Layer.succeed(Capability.Service, CapabilityManager.make({ registry: Registry.make() })),
    TestMonitor,
    TestScriptRunner,
  ),
});

describe('RunRoutine', () => {
  it.effect(
    'passes the trigger input to the runnable',
    Effect.fnUntraced(
      function* ({ expect }) {
        received.length = 0;
        const { routine } = yield* addRoutine({ label: 'from-trigger' });

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        expect(received).toEqual(['from-trigger']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'resolves an event template against the synthetic run event',
    Effect.fnUntraced(
      function* ({ expect }) {
        received.length = 0;
        const { routine } = yield* addRoutine({ label: '{{event.tick}}' });

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        expect(received).toHaveLength(1);
        expect(received[0]).toBeTypeOf('number');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'routes a remote trigger to the monitor instead of running the runnable locally',
    Effect.fnUntraced(
      function* ({ expect }) {
        received.length = 0;
        monitorInvocations.length = 0;
        const { routine, trigger } = yield* addRoutine({ label: 'on-edge' }, true);

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        // The monitor sends it to the EDGE dispatcher; nothing runs in this process.
        expect(monitorInvocations).toEqual([trigger.id]);
        expect(received).toEqual([]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'runs a local trigger in-process without touching the monitor',
    Effect.fnUntraced(
      function* ({ expect }) {
        received.length = 0;
        monitorInvocations.length = 0;
        const { routine } = yield* addRoutine({ label: 'on-client' });

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        expect(received).toEqual(['on-client']);
        expect(monitorInvocations).toEqual([]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'runs a routine whose runnable is a script',
    Effect.fnUntraced(
      function* ({ expect }) {
        scriptInputs.length = 0;
        const script = yield* Database.add(Script.make({ name: 'Scan', source: 'return 1;' }));
        const trigger = Trigger.make({ enabled: true, spec: Trigger.specTimer('*/10 * * * *'), input: { label: 'x' } });
        const routine = yield* Database.add(
          makeRoutine({ name: 'Scripted', spec: { kind: 'runnable', runnable: Ref.make(script) }, trigger }),
        );
        yield* Database.flush();

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        expect(scriptInputs).toEqual([{ label: 'x' }]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'hands a pipeline to the monitor to run on the next batch of its feed',
    Effect.fnUntraced(
      function* ({ expect }) {
        scriptInputs.length = 0;
        pendingRuns.length = 0;
        const feed = yield* Database.add(Feed.make());
        const script = yield* Database.add(Script.make({ name: 'Extract', source: 'return 1;' }));
        // Switched off, as a pipeline is until it is enabled: a run by hand still goes to the dispatcher.
        const trigger = Trigger.make({ enabled: false, spec: Trigger.specFeed(feed) });
        const routine = yield* Database.add(
          makeRoutine({
            name: 'Pipeline',
            pipeline: true,
            spec: { kind: 'runnable', runnable: Ref.make(script) },
            trigger,
          }),
        );
        yield* Database.flush();

        yield* Operation.invoke(RoutineOperation.RunRoutine, { routine: Ref.make(routine) });

        // The dispatcher reads the batch and moves the cursor; invoking the script here would do neither.
        expect(pendingRuns).toEqual([trigger.id]);
        expect(scriptInputs).toEqual([]);
        // A pipeline made without a position is given one, which its trigger hands the script as `cursor`.
        const cursor = routine.cursor ? yield* Database.load(routine.cursor) : undefined;
        expect(cursor?.spec.source.uri).toBe(Ref.make(feed).uri);
        const bound = trigger.input?.cursor;
        expect(Ref.isRef(bound) ? bound.uri : undefined).toBe(cursor ? Ref.make(cursor).uri : undefined);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/**
 * A routine whose action is `TestRunnable`, with the runnable's input carried on its timer trigger.
 * Returns the trigger alongside so assertions can name its id without re-deriving it from the ref.
 */
const addRoutine = Effect.fnUntraced(function* (input: Record<string, unknown>, remote?: boolean) {
  const operation = yield* Database.add(Operation.serialize(TestRunnable));
  const trigger = Trigger.make({ enabled: true, remote, spec: Trigger.specTimer('*/10 * * * *'), input });
  const routine = makeRoutine({
    name: 'Test',
    spec: { kind: 'runnable', runnable: Ref.make(operation) },
    trigger,
  });
  yield* Database.add(routine);
  yield* Database.flush();
  return { routine, trigger };
});
