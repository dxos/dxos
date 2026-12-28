//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as PubSub from 'effect/PubSub';
import * as Queue from 'effect/Queue';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Result from 'effect/Result';
import * as Rpc from 'effect/rpc/Rpc';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';
import * as Tracer from 'effect/Tracer';

import * as Cancellation from '@dxos/compute/Cancellation';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, DXN, Key } from '@dxos/echo';
import * as SpanAttributes from '@dxos/effect/SpanAttributes';
import { makeRecordingTracer } from '@dxos/effect/testing';
import { invariant } from '@dxos/invariant';
import { type LogEntry, LogLevel, type LogProcessor, log } from '@dxos/log';
import { Grant, Permission, Principal, Requirement, Subject } from '@dxos/permission';
import { Organization } from '@dxos/types';

import * as OperationProcess from './OperationProcess.ts';
import { ProcessStore } from './process-store.ts';
import * as ProcessManager from './ProcessManager.ts';
import * as ProcessOperationInvoker from './ProcessOperationInvoker.ts';
import type * as RemoteOperationInvoker from './RemoteOperationInvoker.ts';
import * as RemoteProcessManager from './RemoteProcessManager.ts';
import * as RemoteTraceMonitor from './RemoteTraceMonitor.ts';
import { TestDatabaseLayer } from './testing/index.ts';
import * as UnifiedProcessManager from './UnifiedProcessManager.ts';
import * as Verifier from './Verifier.ts';

//
// Test services (for unit tests without full ECHO stack).
//

//
// Operation definitions.
//

/** Spawns a plain operation as a process. */
const spawnOperation = <I, O>(
  op: Operation.Definition<I, O>,
  input: I,
  options?: Process.SpawnOptions & Process.LocationOptions,
) => Process.spawn(OperationProcess.make(op), input, options);

const Double = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.double'), name: 'Double' },
  input: Schema.Struct({ value: Schema.Number }),
  output: Schema.Number,
});

const Traced = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.traced'), name: 'Traced' },
  input: Schema.Void,
  output: Schema.Void,
});

const WhoAmI = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.whoAmI'), name: 'WhoAmI' },
  input: Schema.Void,
  output: Schema.Struct({ pid: Schema.optional(Schema.String), space: Schema.optional(Schema.String) }),
});

const Failing = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.failing'), name: 'Failing' },
  input: Schema.Void,
  output: Schema.Void,
});

const RunAgain = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.runAgain'), name: 'RunAgain' },
  input: Schema.Void,
  output: Schema.Void,
});

// Carries an arbitrary live reference (e.g. a model/handle) that is not JSON-serializable.
const WithLiveRef = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.withLiveRef'), name: 'WithLiveRef' },
  input: Schema.Struct({ ref: Schema.Any }),
  output: Schema.Number,
});

/**
 * Child used by {@link ParentInvoker} to exercise the parent-child SUCCEEDED state invariant.
 */
const ChildPassthrough = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.childPassthrough'), name: 'ChildPassthrough' },
  input: Schema.Number,
  output: Schema.Number,
});

/**
 * Parent that invokes {@link ChildPassthrough} via `Operation.invoke` (blocking await).
 * Used to reproduce the DX-999 race where a late child-exit notification can clobber
 * a parent's SUCCEEDED status.
 */
const ParentInvoker = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.parentInvoker'), name: 'ParentInvoker' },
  input: Schema.Number,
  output: Schema.Number,
});

/**
 * Per-test gate for {@link SlowChild}; set in the repro test before spawning the parent.
 */
const SlowChildGate = {
  taskSignal: undefined as Queue.Queue<void> | undefined,
  completeDeferred: undefined as Deferred.Deferred<void> | undefined,
  alarmStarted: undefined as Deferred.Deferred<void> | undefined,
  alarmResume: undefined as Deferred.Deferred<void> | undefined,
  alarmHandlerFinished: undefined as Deferred.Deferred<void> | undefined,
};

/** Holds `Gated` until its test releases it. */
const GatedGate: { gate?: Deferred.Deferred<void>; finished?: Deferred.Deferred<void> } = {};

const Gated = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.gated'), name: 'Gated' },
  input: Schema.Void,
  output: Schema.Void,
});

const SlowChild = Operation.make({
  meta: { key: DXN.make('com.example.operation.test.slowChild'), name: 'SlowChild' },
  input: Schema.Struct({ value: Schema.Number }),
  output: Schema.Number,
});

const handlers = OperationHandlerSet.make(
  Gated.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const { gate, finished } = GatedGate;
        invariant(gate && finished, 'GatedGate not armed');
        yield* Deferred.await(gate);
        yield* Deferred.succeed(finished, undefined);
      }),
    ),
  ),
  Double.pipe(
    Operation.withHandler(
      Effect.fn(function* (input) {
        return input.value * 2;
      }),
    ),
  ),
  Traced.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        yield* Effect.void.pipe(Effect.withSpan('Handler.span'));
      }),
    ),
  ),
  WhoAmI.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const current = yield* Process.CurrentProcess;
        return Option.match(current, {
          onNone: () => ({}),
          onSome: ({ pid, environment }) => ({ pid, space: environment.space }),
        });
      }),
    ),
  ),
  Failing.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        return yield* Effect.die('Test Error');
      }),
    ),
  ),
  RunAgain.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        return yield* Operation.runAgain();
      }),
    ),
  ),
  WithLiveRef.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ ref }) {
        return ref.value;
      }),
    ),
  ),
  SlowChild.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ value }) {
        if (SlowChildGate.taskSignal === undefined || SlowChildGate.completeDeferred === undefined) {
          return yield* Effect.die('SlowChild gate not initialized');
        }
        yield* Queue.offer(SlowChildGate.taskSignal, undefined);
        yield* Deferred.await(SlowChildGate.completeDeferred);
        return value;
      }),
    ),
  ),
  ChildPassthrough.pipe(
    Operation.withHandler(
      Effect.fn(function* (input) {
        return input;
      }),
    ),
  ),
  ParentInvoker.pipe(
    Operation.withHandler(
      Effect.fn(function* (input) {
        return yield* Operation.invoke(ChildPassthrough, input);
      }),
    ),
  ),
);

/**
 * Parent whose alarm handler invokes {@link SlowChild} and blocks until it completes.
 * Mirrors agent-process awaiting an async tool call during shutdown.
 */
const makeParentAwaitingChild = () =>
  Operation.makeDurable({
    key: 'test.parent-awaiting-child',
    input: Schema.Void,
    output: Schema.Void,
    services: [Process.ManagerService, OperationHandlerSet.OperationHandlerProvider],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () => Effect.void,
        onInput: () => ctx.setAlarm(0),
        onAlarm: () =>
          Effect.gen(function* () {
            const { alarmStarted, alarmResume, alarmHandlerFinished } = SlowChildGate;
            if (alarmStarted === undefined || alarmResume === undefined || alarmHandlerFinished === undefined) {
              return yield* Effect.die('SlowChildGate alarm fields not initialized');
            }
            // Detach child invocation so the alarm handler can block on external completion,
            // matching agent-process awaiting an async tool call at shutdown.
            yield* Deferred.succeed(alarmStarted, undefined);
            yield* Effect.forkChild(spawnOperation(SlowChild, { value: 1 }).pipe(Effect.asVoid));
            yield* Deferred.await(alarmResume);
            yield* Deferred.succeed(alarmHandlerFinished, undefined);
            ctx.succeed();
          }),
        onChildEvent: () => Effect.void,
      }),
    ),
  );

/**
 * Never exits keeps adding numbers to the accumulator.
 */
const makeSumAggregator = () =>
  Operation.makeDurable({
    key: 'test.sum-aggregator',
    input: Schema.Number,
    output: Schema.Number,
    services: [StorageService.StorageService],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () =>
          Effect.gen(function* () {
            yield* StorageService.set(Schema.NumberFromString, 'acc', 0);
          }),
        onInput: (input: number) =>
          Effect.gen(function* () {
            let acc = yield* StorageService.get(Schema.NumberFromString, 'acc').pipe(
              Effect.flatMap((value) => Effect.fromOption(value)),
              Effect.orDie,
            );
            acc += input;
            yield* StorageService.set(Schema.NumberFromString, 'acc', acc);
            ctx.submitOutput(acc);
          }),
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
      }),
    ),
  );

/** A service no test resolver provides. */
class Unavailable extends Context.Service<Unavailable, {}>()('@dxos/compute-runtime/test/Unavailable') {}

/** Outputs which of its optional services it was given. */
const makeOptionalServicesExecutable = () =>
  Operation.makeDurable({
    key: 'test.optional-services',
    input: Schema.Void,
    output: Schema.Array(Schema.Boolean),
    services: [],
    optionalServices: [Database.Service, Unavailable],
  }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () => Effect.void,
        onInput: () =>
          Effect.gen(function* () {
            const database = yield* Effect.serviceOption(Database.Service);
            const unavailable = yield* Effect.serviceOption(Unavailable);
            ctx.submitOutput([Option.isSome(database), Option.isSome(unavailable)]);
            ctx.succeed();
          }),
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
      }),
    ),
  );

/** Succeeds on its first input without producing an output. */
const makeSucceedingExecutable = () =>
  Operation.makeDurable({ key: 'test.succeeding', input: Schema.Void, output: Schema.Void, services: [] }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () => Effect.void,
        onInput: () => Effect.sync(() => ctx.succeed()),
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
      }),
    ),
  );

/**
 * Waits for 500ms and then exits.
 */
const makeWaitingExecutable = () =>
  Operation.makeDurable({ key: 'test.waiting', input: Schema.Void, output: Schema.Void, services: [] }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () =>
          Effect.gen(function* () {
            yield* ctx.setAlarm(500);
          }),
        onInput: () => Effect.void,
        onAlarm: () =>
          Effect.gen(function* () {
            ctx.succeed();
          }),
        onChildEvent: () => Effect.void,
      }),
    ),
  );

/**
 * A process whose input handler ignores interruption. Terminating it leaves the scope pinned open —
 * the mid-turn cancel where the in-flight turn does not unwind — so the handle stays observable in
 * the window between "finished" and "torn down", which is where the wedged-chat bug lived.
 */
const makeStallingProcess = Effect.fnUntraced(function* () {
  const release = yield* Deferred.make<void>();
  const started = yield* Deferred.make<void>();
  let inputs = 0;
  const executable = Operation.makeDurable({
    key: 'test.stalling',
    input: Schema.Void,
    output: Schema.Void,
    services: [],
  }).pipe(
    Operation.withDurableHandler(() =>
      Effect.succeed({
        onSpawn: () => Effect.void,
        onInput: () =>
          Effect.gen(function* () {
            inputs++;
            yield* Deferred.succeed(started, undefined);
            yield* Deferred.await(release).pipe(Effect.uninterruptible);
          }),
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
      }),
    ),
  );

  return { executable, release, started, inputs: () => inputs };
});

const rpcs = RpcGroup.make(
  Rpc.make('getValue', {
    success: Schema.Number,
  }),
  Rpc.make('setValue', {
    payload: Schema.Struct({ value: Schema.Number }),
    success: Schema.Void,
  }),
);

const ProcessWithRpcs = Operation.makeDurable({
  key: 'test.process-with-rpcs',
  input: Schema.Void,
  output: Schema.Void,
  services: [],
  rpcs,
}).pipe(
  Operation.withDurableHandler((ctx) =>
    Effect.gen(function* () {
      const storage = yield* StorageService.StorageService;
      return {
        rpcHandlers: yield* rpcs.toHandlers({
          getValue: Effect.fn(function* () {
            return yield* storage.get(Schema.NumberFromString, 'acc').pipe(Effect.map(Option.getOrElse(() => 0)));
          }),
          setValue: Effect.fn(function* ({ value }) {
            yield* storage.set(Schema.NumberFromString, 'acc', value);
          }),
        }),
      };
    }),
  ),
);

const TestLayer = ProcessOperationInvoker.layer.pipe(Layer.provideMerge(UnifiedProcessManager.layer)).pipe(
  Layer.provideMerge(
    ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
  ),
  Layer.provideMerge(RemoteProcessManager.layerNoop),
  Layer.provideMerge(RemoteTraceMonitor.layerNoop),
  Layer.provide(ServiceBroker.layerRequirements(Database.Service)),
  Layer.provide(
    TestDatabaseLayer({
      types: [Organization.Organization],
    }),
  ),
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provideMerge(OperationHandlerSet.provide(handlers)),
  Layer.provideMerge(Registry.layer),
  Layer.provide(Trace.layerNoop),
);

// Trace messages captured by {@link CapturingTraceTestLayer}. Cleared at the start of each test that
// uses it (the sink closure holds this stable reference, so it must be mutated in place, not reassigned).
const capturedTraceMessages: Trace.Message[] = [];

// Variant of {@link TestLayer} whose {@link Trace.TraceSink} records every message for assertions.
const CapturingTraceTestLayer = ProcessOperationInvoker.layer.pipe(
  Layer.provideMerge(UnifiedProcessManager.layer),
  Layer.provideMerge(
    ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
  ),
  Layer.provideMerge(RemoteProcessManager.layerNoop),
  Layer.provideMerge(RemoteTraceMonitor.layerNoop),
  Layer.provide(ServiceBroker.layerRequirements(Database.Service)),
  Layer.provide(TestDatabaseLayer({ types: [Organization.Organization] })),
  Layer.provide(KeyValueStore.layerMemory),
  Layer.provideMerge(OperationHandlerSet.provide(handlers)),
  Layer.provideMerge(Registry.layer),
  Layer.provide(Layer.succeed(Trace.TraceSink, { write: (message) => capturedTraceMessages.push(message) })),
);

/** Sets an alarm on input (or at spawn, when `atSpawn` is given) and opens a span when it fires. */
const makeTracedAlarmExecutable = (options: { atSpawn?: number; scheduleInSpan?: string } = {}) =>
  Operation.makeDurable({ key: 'test.traced-alarm', input: Schema.Void, output: Schema.Void, services: [] }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () => (options.atSpawn !== undefined ? ctx.setAlarm(options.atSpawn) : Effect.void),
        onInput: () =>
          options.scheduleInSpan ? ctx.setAlarm(0).pipe(Effect.withSpan(options.scheduleInSpan)) : ctx.setAlarm(0),
        onAlarm: () =>
          Effect.void.pipe(
            Effect.withSpan('Alarm.handler'),
            Effect.tap(() => Effect.sync(() => ctx.succeed())),
          ),
        onChildEvent: () => Effect.void,
      }),
    ),
  );

const recordedSpans: Tracer.Span[] = [];
const spaceSpans: Tracer.Span[] = [];
const alarmSpans: Tracer.Span[] = [];
const rearmSpans: Tracer.Span[] = [];
const runtimeSpans: Tracer.Span[] = [];
const callerSpans: Tracer.Span[] = [];
const unusedRuntimeSpans: Tracer.Span[] = [];

/** Running a command in the sandbox. */
const SandboxExec = Permission.define({ command: '/sandbox/exec', name: 'Run sandbox commands' });

describe('ManagerImpl', () => {
  it.effect(
    'spawns a process and produces output',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;

      const executable = OperationProcess.make(Double);

      const handle = yield* manager.spawn(executable);
      expect(handle.pid).toBeDefined();

      const outputFiber = yield* Stream.runCollect(handle.subscribeOutputs()).pipe(Effect.forkChild);

      yield* handle.submitInput({ value: 5 });

      const outputs = yield* Fiber.join(outputFiber);
      expect(outputs).toEqual([10]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'a process reads itself from Process.CurrentProcess',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const space = Key.SpaceId.random();
      const handle = yield* manager.spawn(OperationProcess.make(WhoAmI), { environment: { space } });
      const outputs = yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([{ pid: handle.pid, space }]);

      // Outside a process the reference reads as none.
      expect(Option.isNone(yield* Process.CurrentProcess)).toBe(true);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runs process handlers under the ambient tracer',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const handle = yield* manager.spawn(OperationProcess.make(Traced));
        yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect);
        expect(recordedSpans.map(({ name }) => name)).toContain('Handler.span');
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(recordedSpans)))),
    ),
  );

  it.effect(
    'stamps the process space on every span a handler opens',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const handle = yield* manager.spawn(OperationProcess.make(Traced), {
          environment: { space: 'B7777777777777777777777777' as any },
        });
        yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect);

        const span = spaceSpans.find(({ name }) => name === 'Handler.span');
        expect(span?.attributes.get('spaceId')).toEqual('B7777777777777777777777777');
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(spaceSpans)))),
    ),
  );

  it.effect(
    'runs an alarm handler outside the span that scheduled it',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const handle = yield* manager.spawn(makeTracedAlarmExecutable({ scheduleInSpan: 'Input.span' }));
        yield* handle.submitInput(undefined);
        yield* handle.runToCompletion();

        expect(alarmSpans.some(({ name }) => name === 'Input.span')).toEqual(true);
        // The dispatch span is the root of the alarm's trace: nothing above it, so the scheduling
        // span cannot be an ancestor.
        const ancestry: string[] = [];
        let span: Tracer.AnySpan | undefined = alarmSpans.find(({ name }) => name === 'Alarm.handler');
        while (span?._tag === 'Span') {
          ancestry.push(span.name);
          span = Option.getOrUndefined(span.parent);
        }
        expect(span).toBeUndefined();
        expect(ancestry).toEqual(['Alarm.handler', 'Process.alarm']);
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(alarmSpans)))),
    ),
  );

  it.effect(
    'runs alarm-dispatched handlers under the ambient tracer',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const handle = yield* manager.spawn(makeTracedAlarmExecutable());
        yield* handle.submitInput(undefined);
        yield* handle.runToCompletion();

        expect(recordedSpans.map(({ name }) => name)).toContain('Alarm.handler');
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(recordedSpans)))),
    ),
  );

  it.effect(
    'wraps each handler dispatch in a Process span carrying the process identity',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const executable = makeTracedAlarmExecutable();
        const handle = yield* manager.spawn(executable);
        yield* handle.submitInput(undefined);
        yield* handle.runToCompletion();

        const dispatch = recordedSpans.find(
          ({ name, attributes }) =>
            name === 'Process.alarm' && attributes.get(SpanAttributes.PROCESS.id) === handle.pid,
        );
        expect(dispatch?.attributes.get(SpanAttributes.PROCESS.key)).toEqual(executable.key);
        const handler = recordedSpans.find(
          ({ name, parent }) =>
            name === 'Alarm.handler' && Option.exists(parent, ({ spanId }) => spanId === dispatch?.spanId),
        );
        expect(handler).toBeDefined();
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(recordedSpans)))),
    ),
  );

  it.effect(
    'runs child-event handlers under the ambient tracer',
    Effect.fn(
      function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const childExited = yield* Deferred.make<void>();
        const parent = yield* manager.spawn(
          Operation.makeDurable({
            key: 'test.traced-parent',
            input: Schema.Void,
            output: Schema.Void,
            services: [],
          }).pipe(
            Operation.withDurableHandler(() =>
              Effect.succeed({
                onChildEvent: () =>
                  Effect.void.pipe(
                    Effect.withSpan('ChildEvent.handler'),
                    Effect.andThen(Deferred.succeed(childExited, undefined)),
                  ),
              }),
            ),
          ),
        );
        const child = yield* manager.spawn(OperationProcess.make(Double), {
          parentProcessId: parent.pid,
        });
        yield* child.runAndExit({ inputs: [{ value: 1 }] }).pipe(Stream.runCollect);
        yield* Deferred.await(childExited);

        expect(recordedSpans.map(({ name }) => name)).toContain('ChildEvent.handler');
        yield* parent.terminate();
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(recordedSpans)))),
    ),
  );

  it.effect(
    "traces an operation invoked through the promise entry point on the runtime's tracer",
    Effect.fn(
      function* ({ expect }) {
        const invoker = yield* ProcessOperationInvoker.Service;
        const { error } = yield* Effect.promise(() => invoker.invokePromise(Traced, undefined));
        expect(error).toBeUndefined();

        expect(spanNamesToRoot(runtimeSpans, 'Handler.span')).toEqual([
          'Handler.span',
          Traced.meta.key.toString(),
          'Process.input',
          'ProcessOperationInvoker.invoke',
        ]);
      },
      Effect.provide(Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(runtimeSpans)))),
    ),
  );

  it.effect(
    "nests an operation invoked from a fiber under that fiber's span",
    Effect.fn(
      function* ({ expect }) {
        const invoker = yield* ProcessOperationInvoker.Service;
        yield* invoker
          .invoke(Traced, undefined)
          .pipe(Effect.withSpan('Caller.span'), Effect.provideService(Tracer.Tracer, makeRecordingTracer(callerSpans)));

        expect(spanNamesToRoot(callerSpans, 'Handler.span')).toEqual([
          'Handler.span',
          Traced.meta.key.toString(),
          'Process.input',
          'ProcessOperationInvoker.invoke',
          'Caller.span',
        ]);
        expect(unusedRuntimeSpans).toEqual([]);
      },
      Effect.provide(
        Layer.provideMerge(TestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(unusedRuntimeSpans))),
      ),
    ),
  );

  it.effect(
    'runAndExit submits inputs and completes the stream at IDLE or SUCCEEDED',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(OperationProcess.make(Double));
      const outputs = yield* handle.runAndExit({ inputs: [{ value: 7 }] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([14]);
      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'a process gets the optional services that resolve and runs without the rest',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeOptionalServicesExecutable());
      const outputs = yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([[true, false]]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runAndExit completes at IDLE for processes that stay alive after output',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeSumAggregator());
      const outputs = yield* handle.runAndExit({ inputs: [4] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([4]);
      expect(handle.status.state).toEqual(Process.State.IDLE);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runAndExit fails when the process is TERMINATED',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeSumAggregator());
      yield* handle.terminate();
      const exit = yield* handle.runAndExit({ inputs: [1] }).pipe(Stream.runCollect, Effect.exit);
      expect(Exit.isFailure(exit)).toEqual(true);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'operation invoker spawns a process and produces output',
    Effect.fn(function* ({ expect }) {
      const result = yield* Operation.invoke(Double, { value: 5 });
      expect(result).toEqual(10);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'invokes an operation whose input is not JSON-serializable',
    Effect.fn(function* ({ expect }) {
      // Operations may carry live references in their input (e.g. a model or handle).
      // The durable process store JSON-serializes the input event; a non-serializable
      // value (here, a cycle) must not fail the invocation. The handler still runs with
      // the original value — persistence degrades to a best-effort null.
      const ref: { value: number; self?: unknown } = { value: 42 };
      ref.self = ref;
      const result = yield* Operation.invoke(WithLiveRef, { ref });
      expect(result).toEqual(42);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'alarms',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeWaitingExecutable());
      expect(handle.status.state).toEqual(Process.State.HYBERNATING);

      // Alarms are scheduled on the ambient `Clock`, so advancing the TestClock fires them
      // deterministically (no real-time wait).
      yield* TestClock.adjust(Duration.millis(500));
      yield* handle.runToCompletion();
      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'work scheduled after a handler asked to finish still runs',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const finishing = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      let alarms = 0;
      const executable = Operation.makeDurable({
        key: 'test.input-while-finishing',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () => ctx.setAlarm(0),
            onAlarm: () =>
              Effect.gen(function* () {
                alarms++;
                ctx.succeed();
                yield* Deferred.succeed(finishing, undefined);
                yield* Deferred.await(release);
              }),
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const handle = yield* manager.spawn(executable);
      yield* handle.submitInput(undefined);
      yield* Deferred.await(finishing);
      // Accepted while the first alarm's handler is still returning, so the process owes it a turn.
      yield* handle.submitInput(undefined);
      yield* Deferred.succeed(release, undefined);
      yield* handle.runUntilSettled();

      expect(alarms).toEqual(2);
      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runUntilSettled waits for a future alarm only when asked to',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = Operation.makeDurable({
        key: 'test.future-alarm',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () => ctx.setAlarm(60_000),
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const handle = yield* manager.spawn(executable);
      yield* handle.submitInput(undefined);
      // The alarm lies a minute out, so a caller that does not wait for future alarms is released now.
      yield* handle.runUntilSettled({ waitForFutureAlarms: false });
      expect(handle.status.state).toEqual(Process.State.HYBERNATING);
      expect(handle.alarmDueAt).not.toBeNull();

      const waiting = yield* Effect.forkChild(handle.runUntilSettled());
      yield* Effect.yieldNow;
      expect(waiting.pollUnsafe()).toBeUndefined();
      yield* handle.terminate();
      yield* Fiber.join(waiting);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'termination',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeWaitingExecutable());
      {
        yield* handle.terminate();
        expect(handle.status.state).toEqual(Process.State.TERMINATED);
      }
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'terminate settles the handle even when a handler holds the process scope open',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const { executable, release, started } = yield* makeStallingProcess();

      const handle = yield* manager.spawn(executable);
      yield* handle.submitInput(undefined);
      yield* Deferred.await(started);
      const terminating = yield* Effect.forkChild(handle.terminate());
      yield* Effect.yieldNow;

      // The terminal state is visible while teardown is still blocked; a handle stuck in TERMINATING
      // reads as live and gets adopted by the next session, which then never receives a turn.
      expect(handle.status.state).toEqual(Process.State.TERMINATED);
      // ...and a caller waiting on the stop is released rather than held for the process's lifetime.
      yield* handle.runUntilSettled();

      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(terminating);
    }, Effect.provide(TestLayer)),
  );

  // The rest of the contract a stalled teardown has to keep. Each assertion is a state some consumer
  // reads while `terminate` is still blocked, and getting any of them wrong strands the caller
  // silently rather than failing it.
  it.effect(
    'a process stalled in teardown is not adoptable, and drops further input',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const { executable, release, started, inputs } = yield* makeStallingProcess();

      const handle = yield* manager.spawn(executable);
      yield* handle.submitInput(undefined);
      yield* Deferred.await(started);
      const terminating = yield* Effect.forkChild(handle.terminate());
      yield* Effect.yieldNow;

      // A remount lookup adopts the first process it finds in a non-terminal state. While teardown
      // blocks, this handle must not be that process.
      const listed = yield* manager.list({ key: 'test.stalling' });
      expect(listed.map((process) => process.status.state)).toEqual([Process.State.TERMINATED]);

      // Input after the stop is refused outright. Queueing it would be worse than dropping it: the
      // handler never runs again, so the caller would wait on a turn that cannot come.
      yield* handle.submitInput(undefined);
      expect(inputs()).toEqual(1);

      // Stopping twice returns rather than joining the blocked teardown behind the first caller.
      yield* handle.terminate();

      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(terminating);

      // Teardown completing neither revives the handle nor replays the dropped input.
      expect(handle.status.state).toEqual(Process.State.TERMINATED);
      expect(inputs()).toEqual(1);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'terminating a process cascades to its non-terminal children but not its terminated ones',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const parent = yield* manager.spawn(makeWaitingExecutable());
      const runningChild = yield* manager.spawn(makeWaitingExecutable(), { parentProcessId: parent.pid });
      const finishedChild = yield* manager.spawn(makeWaitingExecutable(), { parentProcessId: parent.pid });
      yield* finishedChild.terminate();
      expect(finishedChild.status.state).toEqual(Process.State.TERMINATED);

      yield* parent.terminate();
      expect(parent.status.state).toEqual(Process.State.TERMINATED);
      expect(runningChild.status.state).toEqual(Process.State.TERMINATED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'terminate fires the run Cancellation signal',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const captured = yield* Deferred.make<AbortSignal>();
      const executable = Operation.makeDurable({
        key: 'test.cancellation',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () =>
              Effect.gen(function* () {
                yield* Deferred.succeed(captured, yield* Cancellation.signal);
              }),
            onInput: () => Effect.void,
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );
      const handle = yield* manager.spawn(executable);
      const signal = yield* Deferred.await(captured);
      expect(signal.aborted).toEqual(false);
      yield* handle.terminate();
      expect(signal.aborted).toEqual(true);
      expect(handle.status.state).toEqual(Process.State.TERMINATED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'stateful',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeSumAggregator());
      // Forked before either input is submitted, so `Stream.take(2)` collects exactly the two outputs produced below.
      const outputsFiber = yield* handle.subscribeOutputs().pipe(Stream.take(2), Stream.runCollect, Effect.forkChild);
      {
        yield* handle.runToCompletion();
        expect(handle.status.state).toEqual(Process.State.IDLE);
      }
      {
        yield* handle.submitInput(1);
        yield* handle.submitInput(2);
        yield* handle.runToCompletion();
        expect(handle.status.state).toEqual(Process.State.IDLE);
        const outputs = yield* Fiber.join(outputsFiber);
        expect(outputs).toEqual([1, 3]);
      }
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'lists spawned processes',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeWaitingExecutable();

      const handle1 = yield* manager.spawn(executable);
      const handle2 = yield* manager.spawn(executable);

      const handles = yield* manager.list();
      expect(handles).toHaveLength(2);
      expect(handles.map((handle) => handle.pid)).toContain(handle1.pid);
      expect(handles.map((handle) => handle.pid)).toContain(handle2.pid);
      yield* handle1.terminate();
      yield* handle2.terminate();
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'filters listed processes by parentProcessId, state, and target',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeWaitingExecutable();
      const target = Key.URI.make('echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTTARGET000000000000');

      const parent = yield* manager.spawn(executable);
      const child = yield* manager.spawn(executable, { parentProcessId: parent.pid });
      const targeted = yield* manager.spawn(executable, { target });

      const childrenOfParent = yield* manager.list({ parentProcessId: parent.pid });
      expect(childrenOfParent.map((handle) => handle.pid)).toEqual([child.pid]);

      const hibernating = yield* manager.list({ state: Process.State.HYBERNATING });
      expect(new Set(hibernating.map((handle) => handle.pid))).toEqual(new Set([parent.pid, child.pid, targeted.pid]));
      const succeeded = yield* manager.list({ state: Process.State.SUCCEEDED });
      expect(succeeded).toEqual([]);

      const byTarget = yield* manager.list({ target });
      expect(byTarget.map((handle) => handle.pid)).toEqual([targeted.pid]);

      yield* parent.terminate();
      yield* child.terminate();
      yield* targeted.terminate();
    }, Effect.provide(TestLayer)),
  );

  describe('UnifiedProcessManager', () => {
    it.effect(
      'spawn and handles default to the local runtime',
      Effect.fn(function* ({ expect }) {
        const manager = yield* Process.ManagerService;

        const executable = makeWaitingExecutable();
        const handle = yield* manager.spawn(executable);
        const handles = yield* manager.handles({ key: executable.key });
        expect(handles.map((listed) => listed.pid)).toEqual([handle.pid]);

        yield* handle.terminate();
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'an edge location dies when the remote manager offers no process control',
      Effect.fn(function* ({ expect }) {
        const manager = yield* Process.ManagerService;
        const location: Process.Location = { kind: 'edge', space: Key.SpaceId.random() };

        const spawned = yield* Effect.exit(manager.spawn(makeWaitingExecutable(), { location }));
        expect(Exit.hasDies(spawned)).toBe(true);
        const listed = yield* Effect.exit(manager.handles({ location }));
        expect(Exit.hasDies(listed)).toBe(true);
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'processTree lists spawned process with expected pid and state',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const monitor = yield* Process.ManagerService;

        const handle = yield* manager.spawn(makeWaitingExecutable());

        const tree = yield* monitor.processTree;
        expect(tree).toHaveLength(1);
        const [info] = tree;
        invariant(info);
        expect(info.pid).toEqual(handle.pid);
        expect(info.parentPid).toBeNull();
        expect(info.state).toEqual(Process.State.HYBERNATING);

        yield* handle.terminate();
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'a finished process is released, leaving its summary in processTree, an attachable handle and nothing in the registry',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const monitor = yield* Process.ManagerService;
        const registry = yield* Registry.AtomRegistry;

        const handle = yield* manager.spawn(makeWaitingExecutable());
        yield* handle.terminate();

        const tree = yield* monitor.processTree;
        expect(tree.map((info) => [info.pid, info.state])).toEqual([[handle.pid, Process.State.TERMINATED]]);
        const attached = yield* manager.attach(handle.pid);
        expect(attached.status.state).toEqual(Process.State.TERMINATED);

        yield* Effect.promise(() => new Promise<void>((resolve) => setImmediate(resolve)));
        expect(registry.getNodes().has(handle.statusAtom)).toBe(false);
        expect(registry.get(handle.statusAtom).state).toEqual(Process.State.TERMINATED);
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'processTree records parentPid for child processes',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const monitor = yield* Process.ManagerService;

        const parent = yield* manager.spawn(makeWaitingExecutable());
        const child = yield* manager.spawn(makeWaitingExecutable(), { parentProcessId: parent.pid });

        const tree = yield* monitor.processTree;
        expect(tree).toHaveLength(2);

        const parentInfo = tree.find((node) => node.pid === parent.pid);
        const childInfo = tree.find((node) => node.pid === child.pid);
        expect(parentInfo?.parentPid).toBeNull();
        expect(childInfo?.parentPid).toEqual(parent.pid);

        yield* parent.terminate();
        yield* child.terminate();
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'processTree exposes input, output, and wall-time metrics',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const monitor = yield* Process.ManagerService;

        const handle = yield* manager.spawn(makeSumAggregator());
        yield* handle.submitInput(1);
        yield* handle.runToCompletion();

        log('get tree');
        const tree = yield* monitor.processTree;
        const info = tree.find((node) => node.pid === handle.pid);
        expect(info?.metrics.inputCount).toEqual(1);
        expect(info?.metrics.outputCount).toEqual(1);
        expect(info?.metrics.wallTime).toBeGreaterThanOrEqual(0);

        const pretty = Process.prettyProcessTree(tree);
        expect(pretty).toContain('[in:1 out:1 wall:');

        yield* handle.terminate();
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'processTree serializes a FAILED process error from the underlying Error object',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const monitor = yield* Process.ManagerService;
        const executable = Operation.makeDurable({
          key: 'test.explicit-fail',
          input: Schema.Void,
          output: Schema.Void,
          services: [],
        }).pipe(
          Operation.withDurableHandler((ctx) =>
            Effect.succeed({
              onSpawn: () => Effect.sync(() => ctx.fail(new Error('boom failure'))),
              onInput: () => Effect.void,
              onAlarm: () => Effect.void,
              onChildEvent: () => Effect.void,
            }),
          ),
        );

        const handle = yield* manager.spawn(executable);
        expect(handle.status.state).toEqual(Process.State.FAILED);

        const tree = yield* monitor.processTree;
        const info = tree.find((node) => node.pid === handle.pid);
        expect(info?.error?.name).toEqual('Error');
        expect(info?.error?.message).toEqual('boom failure');
        expect(info?.error?.stack).toContain('boom failure');
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'a crashed process reports the failure at error level, with the failing error (DX-1250)',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const executable = Operation.makeDurable({
          key: 'test.explicit-fail',
          input: Schema.Void,
          output: Schema.Void,
          services: [],
        }).pipe(
          Operation.withDurableHandler((ctx) =>
            Effect.succeed({
              onSpawn: () => Effect.sync(() => ctx.fail(new Error('boom failure'))),
              onInput: () => Effect.void,
              onAlarm: () => Effect.void,
              onChildEvent: () => Effect.void,
            }),
          ),
        );

        const entries = yield* captureLogEntries(() => manager.spawn(executable));
        const failures = entries.filter((entry) => entry.message === 'lifecycle: failed');
        expect(failures).toHaveLength(1);
        expect(failures[0].level).toEqual(LogLevel.ERROR);
        // `e` carries the failing Error itself, so a bundle keeps the message and stack rather than
        // only the outermost pretty-printed reason.
        expect(failures[0].computedError).toContain('boom failure');
        expect(failures[0].computedContext.key).toEqual('test.explicit-fail');
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'a died handler reports the failure at error level too (DX-1250)',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const entries = yield* captureLogEntries(() =>
          Effect.gen(function* () {
            const handle = yield* manager.spawn(OperationProcess.make(Failing));
            yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect, Effect.exit);
          }),
        );
        const failures = entries.filter((entry) => entry.message === 'lifecycle: failed');
        expect(failures.length).toBeGreaterThanOrEqual(1);
        expect(failures.every((entry) => entry.level === LogLevel.ERROR)).toBe(true);
        expect(failures[0].computedError).toContain('Test Error');
      }, Effect.provide(TestLayer)),
    );

    /** The two messages a settled FAILED transition reports under, so the debug lifecycle chatter is ignored. */
    const LIFECYCLE_OUTCOMES = new Set(['lifecycle: failed', 'lifecycle: cancelled']);

    it.effect(
      'a user-dismissed prompt reports below error level (DX-1281)',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const dismissed = new Error('No passkey was presented', {
          cause: new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'),
        });

        const entries = yield* captureLogEntries(() => manager.spawn(failWith('test.dismissed', dismissed)));
        const reports = entries.filter((entry) => LIFECYCLE_OUTCOMES.has(entry.message ?? ''));
        expect(reports).toHaveLength(1);
        expect(reports[0].level).toEqual(LogLevel.INFO);
        expect(reports[0].computedError).toContain('No passkey was presented');
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'a script that ran and failed reports below error level, one that could not run does not',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const entries = yield* captureLogEntries(() =>
          Effect.gen(function* () {
            yield* manager.spawn(failWith('test.script-failure', new Operation.ScriptFailure({ message: 'boom' })));
            yield* manager.spawn(failWith('test.script-error', new Operation.ScriptError({ message: 'no backend' })));
          }),
        );
        const reports = entries.filter(
          (entry) => entry.message?.startsWith('lifecycle: ') && entry.level >= LogLevel.INFO,
        );
        expect(reports.map((entry) => [entry.message, entry.level])).toEqual([
          ['lifecycle: script failed', LogLevel.INFO],
          ['lifecycle: failed', LogLevel.ERROR],
        ]);
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'an aborted ceremony reports below error level, other DOMExceptions do not (DX-1281)',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        const aborted = new Error('aborted', { cause: new DOMException('signal aborted', 'AbortError') });
        const unsupported = new Error('unsupported', {
          cause: new DOMException('no authenticator', 'NotSupportedError'),
        });

        const entries = yield* captureLogEntries(() =>
          Effect.gen(function* () {
            yield* manager.spawn(failWith('test.aborted', aborted));
            yield* manager.spawn(failWith('test.unsupported', unsupported));
          }),
        );
        const reports = entries.filter((entry) => LIFECYCLE_OUTCOMES.has(entry.message ?? ''));
        expect(reports.map((entry) => entry.level)).toEqual([LogLevel.INFO, LogLevel.ERROR]);
      }, Effect.provide(TestLayer)),
    );

    it.effect(
      'a domain error that declares itself a cancellation reports below error level (DX-1281)',
      Effect.fn(function* ({ expect }) {
        const manager = yield* ProcessManager.Service;
        // Mirrors `PasskeyError.Dismissed`, which the platform can raise without any DOMException.
        const dismissed = Object.assign(new Error('No passkey was presented'), { cancellation: true as const });

        const entries = yield* captureLogEntries(() => manager.spawn(failWith('test.marked', dismissed)));
        const reports = entries.filter((entry) => LIFECYCLE_OUTCOMES.has(entry.message ?? ''));
        expect(reports.map((entry) => entry.level)).toEqual([LogLevel.INFO]);
      }, Effect.provide(TestLayer)),
    );
  });

  it.effect(
    'runAndExit on successful operation',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(OperationProcess.make(Double));
      const outputs = yield* handle.runAndExit({ inputs: [{ value: 11 }] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([22]);
      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'parent process remains SUCCEEDED after child completes — requestChildEvent race (DX-999)',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;

      const handle = yield* manager.spawn(OperationProcess.make(ParentInvoker));
      const outputs = yield* handle.runAndExit({ inputs: [7] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([7]);

      // Drain any background child-cleanup callbacks. Without the fix in
      // ProcessHandle.requestChildEvent, the late child-exit notification would
      // re-enter #runHandler after the parent set #finished=true, clobbering
      // SUCCEEDED with RUNNING and leaving the process permanently stuck.
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;

      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runAndExit on failing operation',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(OperationProcess.make(Failing));
      const exit = yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect, Effect.exit);
      expect(Exit.isFailure(exit)).toEqual(true);
      // Compared by defect rather than by deep-equal Exit: v4 annotates causes with a stack trace,
      // which a freshly-constructed `Exit.die` does not carry.
      expect(Result.getOrUndefined(Exit.findDefect(exit))).toEqual('Test Error');
      expect(handle.status.state).toEqual(Process.State.FAILED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runAndExit propagates the process failure cause without stringifying or nesting',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(OperationProcess.make(RunAgain));
      const exit = yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect, Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(handle.status.state).toEqual(Process.State.FAILED);

      if (!Exit.isFailure(exit)) {
        return;
      }

      const cause = exit.cause;
      expect(cause.reasons.some(Cause.isDieReason)).toBe(true);

      const defect = Cause.squash(cause);
      expect(typeof defect).not.toBe('string');
      expect(Cause.isCause(defect)).toBe(false);
      expect(Process.RunAgainError.is(defect)).toBe(true);

      const processCause = handle.status.exit.pipe(Option.flatMap(Exit.getCause), Option.getOrUndefined);
      expect(processCause).toEqual(cause);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'runAgain tags the OperationEnd failure with the run-again error code',
    Effect.fn(function* ({ expect }) {
      capturedTraceMessages.length = 0;
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(OperationProcess.make(RunAgain));
      yield* handle.runAndExit({ inputs: [undefined] }).pipe(Stream.runCollect, Effect.exit);

      // `isOfType` inside the map narrows `event.data` to the OperationEnd payload without a cast.
      const ends = capturedTraceMessages
        .flatMap((message) => Trace.flatten(message))
        .flatMap((event) => (Trace.isOfType(Trace.OperationEnd, event) ? [event.data] : []));
      expect(ends).toHaveLength(1);
      expect(ends[0].outcome).toBe('failure');
      expect(ends[0].errorCode).toBe(Process.RUN_AGAIN_ERROR_CODE);
    }, Effect.provide(CapturingTraceTestLayer)),
  );

  it.effect(
    'runAndExit on interrupted operation',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeWaitingExecutable());
      const collectFiber = yield* handle.runAndExit({ inputs: [] }).pipe(Stream.runCollect, Effect.forkChild);
      yield* Fiber.interrupt(collectFiber);
      const exit = yield* Fiber.join(collectFiber).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toEqual(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.hasInterruptsOnly(exit.cause)).toEqual(true);
      }
    }, Effect.provide(TestLayer)),
  );
});

describe('rpcs', () => {
  it.effect(
    'spawn and use rpcs',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(ProcessWithRpcs);
      expect(yield* handle.rpc.getValue()).toEqual(0);
      yield* handle.rpc.setValue({ value: 20 });
      expect(yield* handle.rpc.getValue()).toEqual(20);
    }, Effect.provide(TestLayer)),
  );
});

describe('Process.spawn', () => {
  it.effect(
    'spawns a process and produces output',
    Effect.fn(function* ({ expect }) {
      const handle = yield* spawnOperation(Double, { value: 5 });
      expect(yield* Process.awaitOutput(handle)).toEqual(10);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'attaches to a running process and produces output',
    Effect.fn(function* ({ expect }) {
      const manager = yield* Process.ManagerService;
      const handle = yield* spawnOperation(Double, { value: 5 });

      const attached = yield* manager.attach<{ value: number }, number>(handle.pid);
      expect(yield* Process.awaitOutput(attached)).toEqual(10);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'attaches to a completed process and produces output',
    Effect.fn(function* ({ expect }) {
      const manager = yield* Process.ManagerService;
      const handle = yield* spawnOperation(Double, { value: 5 });
      yield* Process.awaitOutput(handle);

      const attached = yield* manager.attach<{ value: number }, number>(handle.pid);
      expect(yield* Process.awaitOutput(attached)).toEqual(10);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'fails when the operation fails',
    Effect.fn(function* ({ expect }) {
      const handle = yield* spawnOperation(Failing, undefined);
      const output = yield* Process.awaitOutput(handle).pipe(Effect.exit);
      expect(Result.getOrUndefined(Exit.findDefect(output))).toEqual('Test Error');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'a finished process reads as terminal by the time its outputs close',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeSucceedingExecutable());
      // The first read after the stream ends is what `Process.awaitOutput` bases its verdict on.
      const collector = yield* handle.subscribeOutputs().pipe(
        Stream.runDrain,
        Effect.map(() => handle.status.state),
        Effect.forkChild,
      );
      yield* handle.submitInput(undefined);
      expect(yield* Fiber.join(collector)).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'an invocation still running at shutdown is interrupted, not a defect',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      SlowChildGate.taskSignal = yield* Queue.unbounded<void>();
      SlowChildGate.completeDeferred = yield* Deferred.make<void>();
      const handle = yield* spawnOperation(SlowChild, { value: 1 });
      const output = yield* Process.awaitOutput(handle).pipe(Effect.exit, Effect.forkChild);
      // The handler is mid-flight when the app goes away.
      yield* Queue.take(SlowChildGate.taskSignal);
      yield* manager.shutdown();
      const exit = yield* Fiber.join(output);
      expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toEqual(true);
    }, Effect.provide(TestLayer)),
  );
});

//
// Edge dispatch: `InvokeOptions.on === 'edge'` spawns the operation's process on the EDGE runtime
// hosting `InvokeOptions.spaceId`.
//

describe('ProcessOperationInvoker schedule', () => {
  it.effect(
    'awaitFollowups waits for a scheduled operation to finish, not just to start',
    Effect.fn(function* ({ expect }) {
      const gate = yield* Deferred.make<void>();
      const finished = yield* Deferred.make<void>();
      GatedGate.gate = gate;
      GatedGate.finished = finished;
      const manager = yield* Process.ManagerService;
      const invoker = ProcessOperationInvoker.make({ manager });

      yield* invoker.schedule(Gated, undefined);
      const followups = yield* Effect.forkChild(invoker.awaitFollowups);
      yield* Effect.yieldNow;
      expect(yield* invoker.pendingFollowups).toEqual(1);
      expect(followups.pollUnsafe()).toBeUndefined();

      yield* Deferred.succeed(gate, undefined);
      yield* Fiber.join(followups);
      expect(yield* Deferred.isDone(finished)).toEqual(true);
      expect(yield* invoker.pendingFollowups).toEqual(0);
    }, Effect.provide(TestLayer)),
  );
});

describe('ProcessOperationInvoker edge dispatch', () => {
  const spaceId = Key.SpaceId.random();

  // Records where each spawn was sent, then runs it locally so the invocation still completes.
  const makeRecordingInvoker = Effect.fn(function* (
    locations: Array<Process.Location | undefined>,
    remote?: RemoteOperationInvoker.Invoker,
  ) {
    const manager = yield* Process.ManagerService;
    const recording: Process.Manager = {
      ...manager,
      spawn: (definition, { location, ...options } = {}) => {
        locations.push(location);
        return manager.spawn(definition, options);
      },
    };
    return ProcessOperationInvoker.make({
      manager: recording,
      ...(remote !== undefined ? { remote: Effect.succeed(remote) } : {}),
    });
  });

  /** A remote invoker that doubles `value`, recording what it was asked. */
  const makeRemote = (calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }>) =>
    ({
      invoke: (_ctx, deployedId, input, options) =>
        Effect.sync(() => {
          calls.push({ deployedId, input, ...(options?.spaceId !== undefined ? { spaceId: options.spaceId } : {}) });
          return Schema.decodeUnknownSync(Schema.Struct({ value: Schema.Number }))(input).value * 2;
        }),
    }) satisfies RemoteOperationInvoker.Invoker;

  it.effect(
    'runs on:edge invocations as one call to the remote invoker, spawning no process',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }> = [];
      const invoker = yield* makeRecordingInvoker(locations, makeRemote(calls));
      expect(yield* invoker.invoke(Double, { value: 21 }, { on: 'edge', spaceId })).toEqual(42);
      expect(calls).toEqual([{ deployedId: String(Double.meta.key), input: { value: 21 }, spaceId }]);
      expect(locations).toEqual([]);

      // Without `on: 'edge'` the operation still runs locally, as a process.
      expect(yield* invoker.invoke(Double, { value: 1 })).toEqual(2);
      expect(locations).toEqual([undefined]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'refuses an on:edge invocation from a process with operations withheld, whose limits the call cannot carry',
    Effect.fn(function* ({ expect }) {
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }> = [];
      const invoker = yield* makeRecordingInvoker([], makeRemote(calls));
      const exit = yield* invoker
        .invoke(Double, { value: 1 }, { on: 'edge', spaceId })
        .pipe(
          Effect.provideService(Verifier.Admission, { isRestricted: () => true, admit: () => Effect.void }),
          Effect.exit,
        );
      expect(Exit.hasDies(exit)).toEqual(true);
      expect(calls).toEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'refuses an on:edge invocation whose conversation or notify the remote call cannot carry',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }> = [];
      const invoker = yield* makeRecordingInvoker(locations, makeRemote(calls));
      const conversation = Key.URI.make('echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTCONVERSATION00000000');
      const exit = yield* invoker.invoke(Double, { value: 1 }, { on: 'edge', spaceId, conversation }).pipe(Effect.exit);
      expect(Exit.hasDies(exit)).toEqual(true);
      // A scheduled call is refused by `schedule` itself, not by the detached run whose failure is only logged.
      const scheduled = yield* invoker
        .schedule(Double, { value: 1 }, { on: 'edge', spaceId, conversation })
        .pipe(Effect.exit);
      expect(Exit.hasDies(scheduled)).toEqual(true);
      expect(yield* invoker.pendingFollowups).toEqual(0);
      expect(calls).toEqual([]);
      expect(locations).toEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'invokes a deployed operation on EDGE by its deployment id',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }> = [];
      const invoker = yield* makeRecordingInvoker(locations, makeRemote(calls));
      const Deployed = Operation.make({
        meta: { key: DXN.make('com.example.operation.test.deployedDouble'), name: 'Deployed', deployedId: 'fn-double' },
        input: Double.input,
        output: Double.output,
      });
      expect(yield* invoker.invoke(Deployed, { value: 4 }, { on: 'edge', spaceId })).toEqual(8);
      expect(calls).toEqual([{ deployedId: 'fn-double', input: { value: 4 }, spaceId }]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'schedules on:edge invocations through the remote invoker too',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: Key.SpaceId }> = [];
      const invoker = yield* makeRecordingInvoker(locations, makeRemote(calls));
      yield* invoker.schedule(Double, { value: 2 }, { on: 'edge', spaceId });
      yield* invoker.awaitFollowups;
      expect(calls).toEqual([{ deployedId: String(Double.meta.key), input: { value: 2 }, spaceId }]);
      expect(locations).toEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'spawns on:edge invocations on the EDGE runtime hosting the space',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const invoker = yield* makeRecordingInvoker(locations);
      expect(yield* invoker.invoke(Double, { value: 21 }, { on: 'edge', spaceId })).toEqual(42);
      expect(yield* invoker.invoke(Double, { value: 1 })).toEqual(2);
      expect(locations).toEqual([{ kind: 'edge', space: spaceId }, undefined]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'dies on an edge invocation without a space',
    Effect.fn(function* ({ expect }) {
      const locations: Array<Process.Location | undefined> = [];
      const invoker = yield* makeRecordingInvoker(locations);
      const exit = yield* invoker.invoke(Double, { value: 1 }, { on: 'edge' }).pipe(Effect.exit);
      expect(Exit.hasDies(exit)).toEqual(true);
      expect(locations).toEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'dies on an edge invocation when the remote runtime offers no process control',
    Effect.fn(function* ({ expect }) {
      const invoker = yield* ProcessOperationInvoker.Service;
      const exit = yield* invoker.invoke(Double, { value: 1 }, { on: 'edge', spaceId }).pipe(Effect.exit);
      expect(Exit.hasDies(exit)).toEqual(true);
    }, Effect.provide(TestLayer)),
  );
});

//
// Environment inheritance for nested operation invocations.
//
// When a parent operation invokes a child via `Operation.invoke`, the child
// must inherit the parent's `ProcessManager.Environment` (space, conversation)
// unless explicitly overridden in `InvokeOptions`. This keeps space-affinity
// service resolution (e.g. `Database.Service`) coherent across the call tree
// instead of forcing every call site to thread the space id manually.
//

describe('ProcessOperationInvoker environment inheritance', () => {
  // Operation whose handler reports the spaceId visible through the
  // strict resolver below. If `Database.Service` resolves, the test layer
  // has correctly propagated the space context from the parent.
  const ChildOp = Operation.make({
    meta: { key: DXN.make('com.example.operation.test.invoker.child'), name: 'Child' },
    input: Schema.Void,
    output: Schema.Struct({ spaceId: Schema.String }),
    services: [Database.Service],
  });

  // Operation that, from its own handler, invokes `ChildOp` and surfaces the
  // resulting spaceId so the test can compare it against the expected one.
  const ParentOp = Operation.make({
    meta: { key: DXN.make('com.example.operation.test.invoker.parent'), name: 'Parent' },
    input: Schema.Struct({
      override: Schema.optional(Schema.String),
    }),
    output: Schema.Struct({ childSpaceId: Schema.String }),
  });

  // Operation that reports the database origin its handler runs under, and one that asks a child for it.
  const OriginOp = Operation.make({
    meta: { key: DXN.make('com.example.operation.test.invoker.origin'), name: 'Origin' },
    input: Schema.Void,
    output: Schema.Struct({ origin: Schema.optional(Schema.String) }),
  });
  const ParentOriginOp = Operation.make({
    meta: { key: DXN.make('com.example.operation.test.invoker.parentOrigin'), name: 'Parent origin' },
    input: Schema.Void,
    output: Schema.Struct({ origin: Schema.optional(Schema.String), childOrigin: Schema.optional(Schema.String) }),
  });

  const inheritanceHandlers = OperationHandlerSet.make(
    OriginOp.pipe(
      Operation.withHandler(
        Effect.fn(function* () {
          return { origin: yield* Database.Origin };
        }),
      ),
    ),
    ParentOriginOp.pipe(
      Operation.withHandler(
        Effect.fn(function* () {
          const child = yield* Operation.invoke(OriginOp, undefined);
          return { origin: yield* Database.Origin, childOrigin: child.origin };
        }),
      ),
    ),
    ChildOp.pipe(
      Operation.withHandler(
        Effect.fn(function* () {
          const { db } = yield* Database.Service;
          return { spaceId: db.spaceId };
        }),
      ),
    ),
    ParentOp.pipe(
      Operation.withHandler(
        Effect.fn(function* (input) {
          const result = yield* Operation.invoke(
            ChildOp,
            undefined,
            // Test-only coercion: an override may deliberately be a syntactically-plausible but
            // wrong space id to exercise the resolver's mismatch path, so `Key.SpaceId.make`
            // (which validates the format) is not usable here.
            input.override !== undefined ? { spaceId: input.override as Key.SpaceId } : undefined,
          );
          return { childSpaceId: result.spaceId };
        }),
      ),
    ),
  );

  /**
   * Build a `ServiceBroker` that mirrors the production `LayerStack`:
   * `Database.Service` materialises only when the caller supplies a `space`
   * in the {@link ServiceBroker.ResolutionContext}. Spawns without a space
   * fail with the exact `ServiceNotAvailable` shape the live runtime emits.
   *
   * Closed over the live test database so the resolved service is the same
   * one the outer test fiber already holds.
   */
  const SpaceAwareResolverLayer = Layer.effect(
    ServiceBroker.ServiceBroker,
    Effect.gen(function* () {
      const dbService = yield* Database.Service;
      // `succeed` ties the tag to `getService`'s return type, so `dbService` (already typed as
      // `Database.Service`'s shape) needs no cast to satisfy it.
      return ServiceBroker.succeed(Database.Service, (context) =>
        Effect.gen(function* () {
          if (context.space !== dbService.db.spaceId) {
            return yield* Effect.fail(
              new ServiceBroker.ServiceNotAvailableError(
                `Database.Service requires space context (got ${context.space ?? 'none'}, want ${dbService.db.spaceId})`,
              ),
            );
          }
          return dbService;
        }),
      );
    }),
  );

  const makeInheritanceTestLayer = (invokerLayer: typeof ProcessOperationInvoker.layer) =>
    invokerLayer.pipe(
      Layer.provideMerge(UnifiedProcessManager.layer),
      Layer.provideMerge(
        ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(
          Layer.provide(Verifier.layer()),
        ),
      ),
      Layer.provideMerge(RemoteProcessManager.layerNoop),
      Layer.provideMerge(RemoteTraceMonitor.layerNoop),
      Layer.provideMerge(SpaceAwareResolverLayer),
      Layer.provideMerge(
        TestDatabaseLayer({
          types: [Organization.Organization],
        }),
      ),
      Layer.provide(KeyValueStore.layerMemory),
      Layer.provideMerge(OperationHandlerSet.provide(inheritanceHandlers)),
      Layer.provideMerge(Registry.layer),
      Layer.provide(Trace.layerNoop),
    );
  const InheritanceTestLayer = makeInheritanceTestLayer(ProcessOperationInvoker.layer);
  // What an app host does for its own invoker: operations it invokes are the person's actions.
  const UserInvokerTestLayer = makeInheritanceTestLayer(
    ProcessOperationInvoker.layer.pipe(Layer.provide(Layer.succeed(Database.Origin, 'user'))),
  );

  it.effect(
    "child operations inherit the parent process's space when no options are supplied",
    Effect.fn(function* ({ expect }) {
      const { db } = yield* Database.Service;
      const handle = yield* spawnOperation(ParentOp, { override: undefined }, { environment: { space: db.spaceId } });
      expect(yield* Process.awaitOutput(handle)).toEqual({ childSpaceId: db.spaceId });
    }, Effect.provide(InheritanceTestLayer)),
  );

  it.effect(
    'child operation options override the inherited space',
    Effect.fn(function* ({ expect }) {
      const { db } = yield* Database.Service;
      // The override is a bogus space id; the strict resolver refuses to
      // materialise `Database.Service` for it. A successful trip through the
      // override path therefore surfaces as a child-side resolution failure,
      // which propagates as a die.
      const handle = yield* spawnOperation(
        ParentOp,
        { override: 'BBOGUS00000000000000000000' },
        { environment: { space: db.spaceId } },
      );
      const output = yield* Process.awaitOutput(handle).pipe(Effect.exit);
      expect(Exit.isFailure(output)).toBe(true);
      const cause = Exit.isFailure(output) ? Cause.pretty(output.cause) : '';
      expect(cause).toContain('Database.Service requires space context');
      expect(cause).toContain('BBOGUS00000000000000000000');
    }, Effect.provide(InheritanceTestLayer)),
  );

  it.effect(
    'top-level invocations with no environment fail to resolve space-affinity services',
    Effect.fn(function* ({ expect }) {
      // No environment is set on the top-level spawn, so no space context
      // exists for `Database.Service` resolution. The failure surfaces while
      // spawning (the runtime resolves declared `services` eagerly), so the
      // entire `spawn` call is wrapped in `Effect.exit` rather than
      // awaiting a fiber that never gets created. Confirms the resolver is
      // actually strict and the inheritance tests above aren't passing by
      // accident.
      const spawnExit = yield* spawnOperation(ChildOp, undefined).pipe(Effect.exit);
      expect(Exit.isFailure(spawnExit)).toBe(true);
      const cause = Exit.isFailure(spawnExit) ? Cause.pretty(spawnExit.cause) : '';
      expect(cause).toContain('Database.Service requires space context');
      expect(cause).toContain('got none');
    }, Effect.provide(InheritanceTestLayer)),
  );

  it.effect(
    "child operations inherit the parent process's conversation when no options are supplied",
    Effect.fn(function* ({ expect }) {
      const { db } = yield* Database.Service;
      const monitor = yield* Process.ManagerService;

      const conversation = Key.URI.make('echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTCONVERSATION00000000');

      const handle = yield* spawnOperation(
        ParentOp,
        { override: undefined },
        { environment: { space: db.spaceId, conversation } },
      );
      yield* Process.awaitOutput(handle);

      const tree = yield* monitor.processTree;
      const childInfo = tree.find((node) => node.parentPid === handle.pid);
      if (!childInfo) {
        throw new Error('child process not present in process tree');
      }
      expect(childInfo.environment).toEqual({ space: db.spaceId, conversation });
    }, Effect.provide(InheritanceTestLayer)),
  );

  it.effect(
    'processes serving a conversation, and their children, attribute database writes to the system',
    Effect.fn(function* ({ expect }) {
      const { db } = yield* Database.Service;
      const invoker = yield* ProcessOperationInvoker.Service;
      const conversation = Key.URI.make('echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTCONVERSATION00000000');

      expect(yield* invoker.invoke(ParentOriginOp, undefined, { spaceId: db.spaceId, conversation })).toEqual({
        origin: 'system',
        childOrigin: 'system',
      });
      expect(yield* invoker.invoke(ParentOriginOp, undefined, { spaceId: db.spaceId })).toEqual({
        origin: undefined,
        childOrigin: undefined,
      });
    }, Effect.provide(InheritanceTestLayer)),
  );

  it.effect(
    'an invoker built under an origin attributes the processes it spawns, and their children, to it',
    Effect.fn(function* ({ expect }) {
      const { db } = yield* Database.Service;
      const invoker = yield* ProcessOperationInvoker.Service;
      const conversation = Key.URI.make('echo://BBBBBBBBBBBBBBBBBBBBBBBBBB/01JTESTCONVERSATION00000000');

      expect(yield* invoker.invoke(ParentOriginOp, undefined, { spaceId: db.spaceId })).toEqual({
        origin: 'user',
        childOrigin: 'user',
      });
      expect(yield* invoker.invoke(ParentOriginOp, undefined, { spaceId: db.spaceId, conversation })).toEqual({
        origin: 'system',
        childOrigin: 'system',
      });
    }, Effect.provide(UserInvokerTestLayer)),
  );
});

describe('ProcessOperationInvoker invocations', () => {
  it.effect(
    'publishes a success event with the output',
    Effect.fn(function* ({ expect }) {
      const invoker = yield* ProcessOperationInvoker.Service;
      yield* Effect.scoped(
        Effect.gen(function* () {
          // Subscribe before invoking so the event is not missed.
          const events = yield* PubSub.subscribe(invoker.invocations);

          const output = yield* invoker.invoke(Double, { value: 5 });
          expect(output).toEqual(10);

          const event = yield* PubSub.take(events);
          expect(event.operation.meta.key).toEqual(Double.meta.key);
          expect(event.output).toEqual(10);
        }),
      );
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'does not publish an event when the operation fails (error propagates)',
    Effect.fn(function* ({ expect }) {
      const invoker = yield* ProcessOperationInvoker.Service;
      yield* Effect.scoped(
        Effect.gen(function* () {
          const events = yield* PubSub.subscribe(invoker.invocations);

          const exit = yield* invoker.invoke(Failing).pipe(Effect.exit);
          expect(Exit.isFailure(exit)).toBe(true);

          // No success event should be queued for a failed invocation.
          expect(yield* PubSub.remaining(events)).toBe(0);
        }),
      );
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'stamps the tool call the invoking fiber runs code for on the process it spawns',
    Effect.fn(function* ({ expect }) {
      capturedTraceMessages.length = 0;
      const invoker = yield* ProcessOperationInvoker.Service;
      expect(
        yield* invoker.invoke(Double, { value: 2 }).pipe(Effect.provideService(Trace.CurrentToolCall, 'tc-1')),
      ).toBe(4);
      const stamped = capturedTraceMessages.filter((message) => message.meta.toolCallId === 'tc-1');
      expect(stamped.length).toBeGreaterThan(0);
      // An explicit `tracing` names the call itself.
      yield* invoker
        .invoke(Double, { value: 1 }, { tracing: { toolCallId: 'tc-2' } })
        .pipe(Effect.provideService(Trace.CurrentToolCall, 'tc-1'));
      expect(capturedTraceMessages.some((message) => message.meta.toolCallId === 'tc-2')).toBe(true);
    }, Effect.provide(CapturingTraceTestLayer)),
  );

  it.effect(
    'forwards notify options onto the spawned process params',
    Effect.fn(function* ({ expect }) {
      // Notifications ride the process monitor: `notify` is forwarded onto the spawned process's params
      // (and thereby surfaced on Process.Process for a notification tracker), not onto the invocation event.
      const manager = yield* ProcessManager.Service;
      const notify = { success: 'Done', error: 'Failed' };
      const handle = yield* manager.spawn(makeSumAggregator(), { notify });
      expect(
        Option.getOrUndefined(Annotation.getDictionary(handle.params.annotations, Process.NotifyAnnotation)),
      ).toEqual(notify);
    }, Effect.provide(TestLayer)),
  );
});

describe('annotations', () => {
  it.effect(
    'surfaces spawn annotations on the handle and via list',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const handle = yield* manager.spawn(makeSumAggregator(), {
        annotations: Annotation.buildDictionary((dictionary) => {
          Annotation.setDictionary(dictionary, Process.HarnessHostAnnotation, true);
        }),
      });
      expect(Option.getOrNull(Annotation.getDictionary(handle.params.annotations, Process.HarnessHostAnnotation))).toBe(
        true,
      );
      const listed = yield* manager.list();
      expect(listed.some((process) => process.pid === handle.pid)).toBe(true);
      yield* handle.terminate();
    }, Effect.provide(TestLayer)),
  );
});

// Minimal layer for durability tests: no auto-created ProcessManager; supplies raw deps.
/** A resumable process that does nothing until terminated. */
const IdleParent = Operation.makeDurable({
  key: 'test.idle-parent',
  input: Schema.Void,
  output: Schema.Void,
  services: [],
}).pipe(
  Operation.withDurableHandler(() =>
    Effect.succeed({
      onSpawn: () => Effect.void,
      onInput: () => Effect.void,
      onAlarm: () => Effect.void,
      onChildEvent: () => Effect.void,
    }),
  ),
);

const DurabilityTestLayer = Layer.mergeAll(
  Layer.succeed(ServiceBroker.ServiceBroker, ServiceBroker.empty),
  KeyValueStore.layerMemory,
  OperationHandlerSet.provide(handlers),
  Registry.layer,
  Trace.layerNoop,
);

/** In memory, but each read answers a tick later, as IndexedDB's do. */
const deferredStorageLayer = Layer.sync(KeyValueStore.KeyValueStore, () => {
  const values = new Map<string, string>();
  return KeyValueStore.makeStringOnly({
    get: (key) => Effect.promise(async () => values.get(key)),
    set: (key, value) => Effect.sync(() => void values.set(key, value)),
    remove: (key) => Effect.sync(() => void values.delete(key)),
    clear: Effect.sync(() => values.clear()),
    size: Effect.sync(() => values.size),
    keys: Effect.sync(() => [...values.keys()]),
  });
});

const DeferredStorageTestLayer = Layer.mergeAll(DurabilityTestLayer, deferredStorageLayer);

describe('reentrancy', () => {
  it.effect(
    'shutdown and startup are idempotent',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeSumAggregator();
      const handle = yield* manager.spawn(executable);
      yield* handle.runAndExit({ inputs: [1] }).pipe(Stream.runCollect);

      yield* manager.shutdown();
      yield* manager.shutdown();
      yield* manager.startup();
      yield* manager.startup();

      const dormant = yield* manager.list({ key: executable.key });
      const restored = yield* dormant[0].hydrate(executable);
      const outputs = yield* restored.runAndExit({ inputs: [2] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([3]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'shutdown clears in-memory handles; startup exposes dormant processes from KV',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeSumAggregator();
      const handle = yield* manager.spawn(executable);
      const pid = handle.pid;

      yield* handle.runAndExit({ inputs: [3] }).pipe(Stream.runCollect);
      yield* manager.shutdown();

      const attachExit = yield* manager.attach(pid).pipe(Effect.exit);
      expect(Exit.isFailure(attachExit)).toEqual(true);

      yield* manager.startup();

      const dormant = yield* manager.list({ key: executable.key });
      expect(dormant).toHaveLength(1);
      expect(dormant[0].pid).toEqual(pid);

      const restored = yield* dormant[0].hydrate(executable);
      const outputs = yield* restored.runAndExit({ inputs: [4] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([7]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'concurrent shutdown and startup calls are serialized',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeSumAggregator();
      yield* manager.spawn(executable);

      yield* Effect.all([manager.shutdown(), manager.startup(), manager.shutdown(), manager.startup()], {
        concurrency: 'unbounded',
        discard: true,
      });

      const dormant = yield* manager.list({ key: executable.key });
      expect(dormant).toHaveLength(1);
      const restored = yield* dormant[0].hydrate(executable);
      const outputs = yield* restored.runAndExit({ inputs: [1] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([1]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'startup after shutdown resets the manager so a later shutdown suspends newly spawned processes',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeSumAggregator();
      yield* manager.spawn(executable);
      yield* manager.shutdown();
      yield* manager.startup();

      // Spawned only after the reset, so this handle is only ever suspended by the SECOND shutdown below.
      const handle = yield* manager.spawn(executable);
      yield* manager.shutdown();

      const attachExit = yield* manager.attach(handle.pid).pipe(Effect.exit);
      expect(Exit.isFailure(attachExit)).toEqual(true);

      const dormant = yield* manager.list({ key: executable.key });
      expect(dormant.map((process) => process.pid)).toContain(handle.pid);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'shutdown and startup with external hydrate resumes a hibernating alarm process',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const executable = makeWaitingExecutable();
      const handle = yield* manager.spawn(executable);
      expect(handle.status.state).toEqual(Process.State.HYBERNATING);

      yield* manager.shutdown();
      yield* manager.startup();

      const dormant = yield* manager.list({ key: executable.key });
      const restored = yield* dormant[0].hydrate(executable);
      expect(restored.status.state).toEqual(Process.State.HYBERNATING);

      yield* TestClock.adjust(Duration.millis(500));
      yield* restored.runToCompletion();
      expect(restored.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(TestLayer)),
  );

  // Rehydration rebuilds the process context, so the restored incarnation gets its own cancellation
  // controller. What must hold is the pairing: the restored handle's terminate has to fire the signal
  // the restored handler observes — otherwise the resumed run is uncancellable while a dead controller
  // is aborted instead. `suspend` (shutdown) must not fire either one; it is not a cancel.
  it.effect(
    'a rehydrated process is cancelled by its own Cancellation signal',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const seen: AbortSignal[] = [];
      const executable = Operation.makeDurable({
        key: 'test.cancellation-rehydrate',
        input: Schema.Number,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () =>
              Effect.gen(function* () {
                seen.push(yield* Cancellation.signal);
              }),
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const handle = yield* manager.spawn(executable);
      yield* handle.submitInput(1);
      yield* handle.runToCompletion();

      yield* manager.shutdown();
      yield* manager.startup();
      const dormant = yield* manager.list({ key: executable.key });
      const restored = yield* dormant[0].hydrate(executable);
      yield* restored.submitInput(2);
      yield* restored.runToCompletion();

      expect(seen).toHaveLength(2);
      const [firstIncarnation, afterRehydrate] = seen;
      expect(afterRehydrate).not.toBe(firstIncarnation);
      // Shutdown suspended the process; neither controller fired.
      expect(firstIncarnation.aborted).toBe(false);
      expect(afterRehydrate.aborted).toBe(false);

      yield* restored.terminate();
      expect(afterRehydrate.aborted).toBe(true);
      expect(firstIncarnation.aborted).toBe(false);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'a rehydrated process keeps the origin it was spawned with',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const seen: (Database.Origin | undefined)[] = [];
      const executable = Operation.makeDurable({
        key: 'test.origin-rehydrate',
        input: Schema.Number,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () =>
              Effect.gen(function* () {
                seen.push(yield* Database.Origin);
              }),
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const handle = yield* manager.spawn(executable, { origin: 'user' });
      yield* handle.submitInput(1);
      yield* handle.runToCompletion();

      yield* manager.shutdown();
      yield* manager.startup();
      const dormant = yield* manager.list({ key: executable.key });
      const restored = yield* dormant[0].hydrate(executable);
      yield* restored.submitInput(2);
      yield* restored.runToCompletion();

      expect(seen).toEqual(['user', 'user']);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'a rehydrated process is held to the authority it was spawned with',
    Effect.fn(function* ({ expect }) {
      const manager = yield* ProcessManager.Service;
      const Exec = Operation.make({
        meta: { key: DXN.make('com.example.operation.test.authorityRehydrate.exec'), name: 'Exec' },
        input: Schema.Void,
        output: Schema.Void,
      }).pipe(Operation.requires(Requirement.make(SandboxExec)));
      const seen: string[] = [];
      const executable = Operation.makeDurable({
        key: 'test.authority-rehydrate',
        input: Schema.Number,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () =>
              Effect.gen(function* () {
                const admission = yield* Effect.serviceOption(Verifier.Admission);
                if (Option.isNone(admission)) {
                  seen.push('no admission');
                  return;
                }
                const exit = yield* admission.value.admit(Exec, undefined).pipe(Effect.exit);
                seen.push(Exit.isSuccess(exit) ? 'admitted' : 'refused');
              }),
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const principal = Principal.process('process://local/agent');
      const grant = yield* Grant.make({
        issuer: Principal.identity('did:halo:ALICE'),
        audience: principal,
        permissions: [Permission.make({ subject: Subject.any(), command: SandboxExec.command })],
      });
      const handle = yield* manager.spawn(executable, { authority: { principal, grants: [grant] } });
      yield* handle.submitInput(1);
      yield* handle.runToCompletion();

      yield* manager.shutdown();
      yield* manager.startup();
      const dormant = yield* manager.list({ key: executable.key });
      const restored = yield* dormant[0].hydrate(executable);
      yield* restored.submitInput(2);
      yield* restored.runToCompletion();

      expect(seen).toEqual(['admitted', 'admitted']);
    }, Effect.provide(TestLayer)),
  );
});

describe('durability', () => {
  const mkManager = (deps: {
    kv: KeyValueStore.KeyValueStore;
    registry: Registry.AtomRegistry;
    resolver: ServiceBroker.ServiceBroker;
    handlerSet: OperationHandlerSet.OperationHandlerSet;
    traceSink: Trace.Sink;
  }) =>
    new ProcessManager.Impl({
      verifier: Verifier.make(),
      registry: deps.registry,
      kvStore: deps.kv,
      traceSink: deps.traceSink,
      serviceBroker: deps.resolver,
      handlerSet: deps.handlerSet,
      idGenerator: ProcessManager.UUIDProcessIdGenerator,
    });

  it.effect(
    'persists a spawned process record and clears it on terminate',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const manager = mkManager({ kv, registry, resolver, handlerSet, traceSink });

      const store = new ProcessStore(kv);

      const handle = yield* manager.spawn(waiting, { name: 'agent' });
      const persisted = yield* store.getProcess(handle.pid);
      expect(persisted?.key).toEqual('test.waiting');
      expect(persisted?.params.name).toEqual('agent');
      // The waiting process schedules a 500ms alarm in onSpawn.
      expect(persisted?.alarmDueAt).toBeGreaterThan(Date.now());

      yield* handle.terminate();
      expect(yield* store.getProcess(handle.pid)).toBeUndefined();
      expect(yield* store.listProcessIds()).not.toContain(handle.pid);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'hydrates a hibernating process and fires its alarm after restart',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(waiting);
      const pid = handle.pid;
      expect(handle.status.state).toEqual(Process.State.HYBERNATING);

      // Simulate app close BEFORE the alarm fires.
      yield* managerA.shutdown();

      // New manager over the same KV, explicit definition supplied at hydrate.
      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormant = yield* managerB.list({ key: 'test.waiting' });
      const restored = yield* dormant[0].hydrate(waiting);
      expect(restored.status.state).toEqual(Process.State.HYBERNATING);

      // Alarm re-armed on the ambient Clock; advance TestClock to fire it.
      yield* TestClock.adjust(Duration.millis(500));
      yield* restored.runToCompletion();
      expect(restored.status.state).toEqual(Process.State.SUCCEEDED);

      // Record cleaned up after success.
      const store = new ProcessStore(kv);
      expect(yield* store.getProcess(pid)).toBeUndefined();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'two callers that hydrate a process at once get one live process',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const space = Key.SpaceId.random();
      const creating = yield* Queue.unbounded<void>();
      const resume = yield* Deferred.make<void>();
      const childSpaces: (string | undefined)[] = [];
      let created = 0;
      const parentDefinition = Operation.makeDurable({
        key: 'test.hydrated-twice',
        input: Schema.Void,
        output: Schema.Void,
        services: [Process.ManagerService, OperationHandlerSet.OperationHandlerProvider],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.gen(function* () {
            // The first is the spawn; what follows revives the process, and waits as a slow start of the app makes it.
            if (created++ > 0) {
              yield* Queue.offer(creating, undefined);
              yield* Deferred.await(resume);
            }
            return {
              onInput: () =>
                spawnOperation(WhoAmI, undefined).pipe(
                  Effect.flatMap(Process.awaitOutput),
                  Effect.map((child) => childSpaces.push(child.space)),
                  Effect.asVoid,
                ),
            };
          }),
        ),
      );

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      yield* managerA.spawn(parentDefinition, { environment: { space } });
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const [dormant] = yield* managerB.list({ key: parentDefinition.key });
      const first = yield* Effect.forkChild(dormant.hydrate(parentDefinition));
      const second = yield* Effect.forkChild(dormant.hydrate(parentDefinition));
      yield* Queue.take(creating);
      yield* Effect.yieldNow;
      yield* Deferred.succeed(resume, undefined);
      const restored = yield* Fiber.join(first);
      expect(yield* Fiber.join(second)).toBe(restored);
      expect(created).toBe(2);

      yield* restored.submitInput(undefined);
      yield* restored.runToCompletion();
      expect(childSpaces).toEqual([space]);
    }, Effect.provide(DeferredStorageTestLayer)),
  );

  it.effect(
    'a caller that waits while a process is hydrated is refused with another definition',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const creating = yield* Queue.unbounded<void>();
      const resume = yield* Deferred.make<void>();
      let created = 0;
      const definition = Operation.makeDurable({
        key: 'test.hydrated-by-one-definition',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.gen(function* () {
            if (created++ > 0) {
              yield* Queue.offer(creating, undefined);
              yield* Deferred.await(resume);
            }
            return {};
          }),
        ),
      );

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      yield* managerA.spawn(definition);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const [dormant] = yield* managerB.list({ key: definition.key });
      const first = yield* Effect.forkChild(dormant.hydrate(definition));
      yield* Queue.take(creating);
      const second = yield* Effect.forkChild(Effect.exit(dormant.hydrate(makeWaitingExecutable())));
      yield* Effect.yieldNow;
      yield* Deferred.succeed(resume, undefined);
      yield* Fiber.join(first);
      const refused = yield* Fiber.join(second);
      expect(Exit.isFailure(refused) && Cause.pretty(refused.cause)).toContain('Process definition key mismatch');
    }, Effect.provide(DeferredStorageTestLayer)),
  );

  it.effect(
    'callers that hydrate a process together get it even when it ends at once',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const started = yield* Queue.unbounded<void>();
      let runs = 0;
      const definition = Operation.makeDurable({
        key: 'test.ends-once-hydrated',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            // Cut off by the shutdown the first time, so it is delivered again to the hydrated process, which ends in it.
            onInput: () =>
              runs++ === 0
                ? Effect.andThen(Queue.offer(started, undefined), Effect.never)
                : Effect.sync(() => ctx.succeed()),
          }),
        ),
      );

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const spawned = yield* managerA.spawn(definition);
      yield* Effect.forkChild(spawned.submitInput(undefined));
      yield* Queue.take(started);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const [dormant] = yield* managerB.list({ key: definition.key });
      const callers = Array.from({ length: 5 }, () => dormant.hydrate(definition));
      const [first, ...others] = yield* Effect.all(callers, { concurrency: 'unbounded' });
      others.forEach((other) => expect(other).toBe(first));
      yield* first.runToCompletion();
      expect(first.status.state).toBe(Process.State.SUCCEEDED);
    }, Effect.provide(DeferredStorageTestLayer)),
  );

  it.effect(
    'hydrating a process whose record is gone or terminal fails each caller and leaves nothing behind',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const store = new ProcessStore(kv);
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const gone = yield* managerA.spawn(waiting);
      const terminal = yield* managerA.spawn(waiting);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormant = yield* managerB.list({ key: waiting.key });
      yield* store.deleteProcess(gone.pid);
      yield* store.setState(terminal.pid, Process.State.SUCCEEDED);

      for (const process of dormant) {
        const exits = yield* Effect.all(
          Array.from({ length: 3 }, () => Effect.exit(process.hydrate(waiting))),
          { concurrency: 'unbounded' },
        );
        expect(exits.map(Exit.isFailure)).toEqual([true, true, true]);
        expect(managerB.reviving).toEqual([]);
      }
      expect(dormant).toHaveLength(2);
    }, Effect.provide(DeferredStorageTestLayer)),
  );

  it.effect(
    'a child exit handed over as the app closes still reaches the parent after hydrate',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      SlowChildGate.taskSignal = yield* Queue.unbounded<void>();
      SlowChildGate.completeDeferred = yield* Deferred.make<void>();
      const alarmStarted = yield* Deferred.make<void>();
      const alarmResume = yield* Deferred.make<void>();
      const childEvents: string[] = [];
      const delivered = yield* Deferred.make<void>();
      const parentDefinition = Operation.makeDurable({
        key: 'test.parent-child-exit-at-close',
        input: Schema.Void,
        output: Schema.Void,
        services: [Process.ManagerService, OperationHandlerSet.OperationHandlerProvider],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            onInput: () => ctx.setAlarm(0),
            onAlarm: () =>
              Effect.gen(function* () {
                yield* Effect.forkChild(spawnOperation(SlowChild, { value: 1 }).pipe(Effect.asVoid));
                yield* Deferred.succeed(alarmStarted, undefined);
                yield* Deferred.await(alarmResume);
              }),
            onChildEvent: (event) =>
              Effect.sync(() => {
                childEvents.push(event._tag);
              }).pipe(Effect.andThen(Deferred.succeed(delivered, undefined))),
          }),
        ),
      );

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const parent = yield* managerA.spawn(parentDefinition);
      yield* parent.submitInput(undefined);
      yield* Deferred.await(alarmStarted);
      yield* Queue.take(SlowChildGate.taskSignal);

      // The child completes inline from this fiber and the app closes before yielding again, as
      // when a tool process finishes just before the agent runtime suspends. The exit must either
      // be handled now or stay persisted for redelivery; dropping it loses the tool result.
      yield* Deferred.succeed(SlowChildGate.completeDeferred, undefined);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormant = yield* managerB.list({ key: parentDefinition.key });
      yield* dormant[0].hydrate(parentDefinition);
      yield* Deferred.succeed(alarmResume, undefined);

      yield* Deferred.await(delivered);
      expect(childEvents).toContain('exited');

      SlowChildGate.taskSignal = undefined;
      SlowChildGate.completeDeferred = undefined;
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'fires a re-armed alarm under the ambient tracer after hydrate',
    Effect.fn(
      function* ({ expect }) {
        const kv = yield* KeyValueStore.KeyValueStore;
        const registry = yield* Registry.AtomRegistry;
        const resolver = yield* ServiceBroker.ServiceBroker;
        const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
        const traceSink = yield* Trace.TraceSink;

        const traced = makeTracedAlarmExecutable({ atSpawn: 500 });
        const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
        yield* managerA.spawn(traced);
        yield* managerA.shutdown();

        const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
        const restored = yield* (yield* managerB.list({ key: 'test.traced-alarm' }))[0].hydrate(traced);
        yield* TestClock.adjust(Duration.millis(500));
        yield* restored.runToCompletion();

        expect(rearmSpans.map(({ name }) => name)).toContain('Alarm.handler');
      },
      Effect.provide(
        Layer.provideMerge(DurabilityTestLayer, Layer.succeed(Tracer.Tracer, makeRecordingTracer(rearmSpans))),
      ),
    ),
  );

  it.effect(
    're-runs onSpawn only when its spawn event is still pending',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      let spawnCount = 0;
      const counting = Operation.makeDurable({
        key: 'test.counting-spawn',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            onSpawn: () =>
              Effect.gen(function* () {
                spawnCount++;
                yield* ctx.setAlarm(10_000);
              }),
            onInput: () => Effect.void,
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(counting);
      expect(spawnCount).toEqual(1); // onSpawn ran, settled, spawn event removed.
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      yield* (yield* managerB.list({ key: 'test.counting-spawn' }))[0].hydrate(counting);
      // onSpawn NOT re-run because its event already settled; alarm re-armed instead.
      expect(spawnCount).toEqual(1);
      yield* (yield* managerB.attach(handle.pid)).terminate();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'hydrating parent redelivers interrupted alarm asynchronously',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const alarmStarted = yield* Deferred.make<void>();
      const alarmResume = yield* Deferred.make<void>();
      const blockingParent = Operation.makeDurable({
        key: 'test.blocking-alarm-hydrate',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler((ctx) =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () => ctx.setAlarm(0),
            onAlarm: () =>
              Effect.gen(function* () {
                yield* Deferred.succeed(alarmStarted, undefined);
                yield* Deferred.await(alarmResume);
              }),
            onChildEvent: () => Effect.void,
          }),
        ),
      );

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(blockingParent);
      yield* handle.submitInput(undefined);
      yield* Deferred.await(alarmStarted);

      yield* managerA.shutdown();

      const store = new ProcessStore(kv);
      const parentRecord = yield* store.getProcess(handle.pid);
      expect(parentRecord?.events.map((event) => event._tag)).toContain('alarm');

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormant = yield* managerB.list({ key: blockingParent.key });
      expect(dormant).toHaveLength(1);

      // A `Deferred` remembers its outcome, so succeeding `alarmResume` before the redelivered
      // `onAlarm` ever awaits it is safe, and `runToCompletion` synchronizes on the process's
      // real status instead of racing a hand-rolled signal.
      const restored = yield* dormant[0].hydrate(blockingParent);
      yield* Deferred.succeed(alarmResume, undefined);
      yield* restored.runToCompletion();
      expect(restored.status.state).toEqual(Process.State.IDLE);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'hydrating parent redelivers interrupted alarm child asynchronously',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      SlowChildGate.taskSignal = yield* Queue.unbounded<void>();
      SlowChildGate.completeDeferred = yield* Deferred.make<void>();
      SlowChildGate.alarmStarted = yield* Deferred.make<void>();
      const alarmResume = yield* Deferred.make<void>();
      SlowChildGate.alarmResume = alarmResume;
      // The shared handler dies if this is undefined, on both the first run and the redelivered
      // one, so it must be set before the first `onAlarm` fires — unused otherwise now that the
      // final wait below synchronizes on the process's real status instead of a hand-rolled signal.
      SlowChildGate.alarmHandlerFinished = yield* Deferred.make<void>();

      const parentExecutable = makeParentAwaitingChild();
      const childKey = DXN.getName(SlowChild.meta.key);

      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(parentExecutable);
      yield* handle.submitInput(undefined);
      yield* Deferred.await(SlowChildGate.alarmStarted);
      const taskSignalA = SlowChildGate.taskSignal;
      yield* Queue.take(taskSignalA);

      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormantParents = yield* managerB.list({ key: parentExecutable.key });
      expect(dormantParents).toHaveLength(1);

      const dormantChildren = yield* managerB.list({ key: childKey });
      expect(dormantChildren.length).toBeGreaterThanOrEqual(1);

      const restored = yield* dormantParents[0].hydrate(parentExecutable);
      // Redelivery runs as a fork on the process scope; drain the scheduler so it actually
      // progresses before awaiting its result (same idiom as the DX-999 test above).
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 10 }));
      const taskSignalB = SlowChildGate.taskSignal;
      yield* Queue.take(taskSignalB);

      yield* Deferred.succeed(alarmResume, undefined);
      yield* restored.runToCompletion();
      expect(restored.status.state).toEqual(Process.State.SUCCEEDED);

      SlowChildGate.taskSignal = undefined;
      SlowChildGate.completeDeferred = undefined;
      SlowChildGate.alarmStarted = undefined;
      SlowChildGate.alarmResume = undefined;
      SlowChildGate.alarmHandlerFinished = undefined;
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    're-delivers an input whose handler never settled before shutdown',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      let handled = 0;
      let gate = true; // first manager: block; after hydrate: allow.
      const handledOnce = yield* Deferred.make<void>();
      const blocking = Operation.makeDurable({
        key: 'test.blocking-input',
        input: Schema.String,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () =>
              Effect.gen(function* () {
                if (gate) {
                  return yield* Effect.never;
                }
                handled++;
                yield* Deferred.succeed(handledOnce, undefined);
              }),
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(blocking);
      // `submitInput` returns once the input is durably persisted, without waiting on the handler,
      // so awaiting it already guarantees the input is pending before shutdown.
      yield* handle.submitInput('hello');
      yield* managerA.shutdown();

      gate = false; // allow handling after restart.
      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      yield* (yield* managerB.list({ key: 'test.blocking-input' }))[0].hydrate(blocking);
      // Redelivery runs as a fork on the process scope; drain the scheduler so it actually
      // progresses before awaiting its result (same idiom as the DX-999 test above).
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 10 }));
      yield* Deferred.await(handledOnce);
      expect(handled).toEqual(1);
      yield* (yield* managerB.attach(handle.pid)).terminate();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'keeps a non-idempotent operation and its children out of the store',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const traceSink = yield* Trace.TraceSink;

      const Blocked = Operation.make({
        meta: { key: DXN.make('com.example.operation.test.blockedNonIdempotent'), name: 'BlockedNonIdempotent' },
        input: Schema.Void,
        output: Schema.Void,
      });
      const opHandlers = OperationHandlerSet.make(Blocked.pipe(Operation.withHandler(() => Effect.never)));
      const manager = mkManager({ kv, registry, resolver, handlerSet: opHandlers, traceSink });
      const handle = yield* manager.spawn(OperationProcess.make(Blocked));
      yield* handle.submitInput(undefined);
      // Resumable on its own, but its parent cannot resume to hear from it.
      const child = yield* manager.spawn(IdleParent, { parentProcessId: handle.pid });

      expect(yield* new ProcessStore(kv).listProcessIds()).toEqual([]);
      yield* handle.terminate();
      expect(child.status.state).toEqual(Process.State.TERMINATED);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'fails a non-idempotent child of a persisted parent whose handler was interrupted before hydrate',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const traceSink = yield* Trace.TraceSink;

      let gate = true;
      // No IdempotentAnnotation → treated as non-idempotent by `OperationProcess.make`.
      const SlowOp = Operation.make({
        meta: { key: DXN.make('com.example.operation.test.slowNonIdempotent'), name: 'SlowNonIdempotent' },
        input: Schema.Struct({ value: Schema.Number }),
        output: Schema.Void,
      });
      const opHandlers = OperationHandlerSet.make(
        SlowOp.pipe(
          Operation.withHandler(
            Effect.fn(function* () {
              if (gate) {
                return yield* Effect.never;
              }
            }),
          ),
        ),
      );
      const opProcess = OperationProcess.make(SlowOp);
      const managerA = mkManager({ kv, registry, resolver, handlerSet: opHandlers, traceSink });
      // The persisted parent is what keeps the operation in the store.
      const parent = yield* managerA.spawn(IdleParent);
      const handle = yield* managerA.spawn(opProcess, { parentProcessId: parent.pid });
      // `submitInput` returns once the input and the operation's durable "started" marker are
      // persisted, without waiting on the handler, so awaiting it already captures both before shutdown.
      yield* handle.submitInput({ value: 1 });
      yield* managerA.shutdown();

      // Restore: the operation observes its durable "started" marker → fails instead of retrying.
      gate = false;
      const managerB = mkManager({ kv, registry, resolver, handlerSet: opHandlers, traceSink });
      const restoredHandle = yield* (yield* managerB.list({ key: opProcess.key }))[0].hydrate(opProcess);
      // Redelivery runs as a fork on the process scope; drain the scheduler so it actually
      // progresses before awaiting its result (same idiom as the DX-999 test above).
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 10 }));
      const exit = yield* restoredHandle.runToCompletion().pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      expect(restoredHandle.status.state).toEqual(Process.State.FAILED);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'retries an idempotent operation whose handler was interrupted before hydrate',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      let handled = 0;
      let gate = true;
      const handledOnce = yield* Deferred.make<void>();
      const idempotentAnnotations: Annotation.Dictionary = {};
      Annotation.setDictionary(idempotentAnnotations, Operation.IdempotentAnnotation, true);
      const SlowOp = Operation.make({
        meta: {
          key: DXN.make('com.example.operation.test.slowIdempotent'),
          name: 'SlowIdempotent',
          annotations: idempotentAnnotations,
        },
        input: Schema.Struct({ value: Schema.Number }),
        output: Schema.Void,
      });
      const opHandlers = OperationHandlerSet.make(
        SlowOp.pipe(
          Operation.withHandler(
            Effect.fn(function* () {
              if (gate) {
                return yield* Effect.never;
              }
              handled++;
              yield* Deferred.succeed(handledOnce, undefined);
            }),
          ),
        ),
      );
      const opProcess = OperationProcess.make(SlowOp);
      const managerA = mkManager({ kv, registry, resolver, handlerSet: opHandlers, traceSink });
      const handle = yield* managerA.spawn(opProcess);
      // See the sibling durability test above for why a plain, non-forked `submitInput` already
      // guarantees the pending input is durably captured before shutdown.
      yield* handle.submitInput({ value: 1 });
      yield* managerA.shutdown();

      // Restore: idempotent operations skip the marker and are simply re-run to completion.
      gate = false;
      const managerB = mkManager({ kv, registry, resolver, handlerSet: opHandlers, traceSink });
      const restoredHandle = yield* (yield* managerB.list({ key: opProcess.key }))[0].hydrate(opProcess);
      // Redelivery runs as a fork on the process scope; drain the scheduler so it actually
      // progresses before awaiting its result (same idiom as the DX-999 test above).
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 10 }));
      yield* Deferred.await(handledOnce);
      expect(handled).toEqual(1);
      expect(restoredHandle.status.state).toEqual(Process.State.SUCCEEDED);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'hydrate fails when the definition key does not match the persisted record',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const other = Operation.makeDurable({
        key: 'test.other',
        input: Schema.Void,
        output: Schema.Void,
        services: [],
      }).pipe(
        Operation.withDurableHandler(() =>
          Effect.succeed({
            onSpawn: () => Effect.void,
            onInput: () => Effect.void,
            onAlarm: () => Effect.void,
            onChildEvent: () => Effect.void,
          }),
        ),
      );
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(waiting);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormant = yield* managerB.list({ key: 'test.waiting' });
      expect(dormant).toHaveLength(1);
      expect(dormant[0].pid).toEqual(handle.pid);
      const exit = yield* dormant[0].hydrate(other).pipe(Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);

      const store = new ProcessStore(kv);
      expect(yield* store.getProcess(handle.pid)).toBeDefined();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'hydrate returns a live handle; the dormant view stays inert',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(waiting);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const [dormant] = yield* managerB.list({ key: 'test.waiting' });

      // The dormant view is read-only: callers must use what `hydrate` returns, not the listed
      // handle (the AgentService regression that surfaced as "Process not hydrated" on submit).
      const live = yield* dormant.hydrate(waiting);
      expect(live).not.toBe(dormant);
      expect(live.pid).toEqual(handle.pid);
      yield* live.submitInput(undefined);
      expect(Exit.isFailure(yield* dormant.submitInput(undefined).pipe(Effect.exit))).toBe(true);

      // Hydrating again is idempotent — it returns the same live handle.
      expect(yield* dormant.hydrate(waiting)).toBe(live);
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'terminating a dormant handle discards the record and its descendants',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const parent = yield* managerA.spawn(waiting);
      const child = yield* managerA.spawn(waiting, { parentProcessId: parent.pid });
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormantParent = (yield* managerB.list({ key: 'test.waiting' })).find(
        (listed) => listed.pid === parent.pid,
      )!;

      // Discarding a stale process must not require booting it first.
      yield* dormantParent.terminate();

      expect(yield* managerB.list({ key: 'test.waiting' })).toHaveLength(0);
      const store = new ProcessStore(kv);
      expect(yield* store.getProcess(parent.pid)).toBeUndefined();
      expect(yield* store.getProcess(child.pid)).toBeUndefined();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'discarding a handle hydrated since the listing still sweeps its dormant descendants',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const waiting = makeWaitingExecutable();
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const parent = yield* managerA.spawn(waiting);
      const child = yield* managerA.spawn(waiting, { parentProcessId: parent.pid });
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const dormantParent = (yield* managerB.list({ key: 'test.waiting' })).find(
        (listed) => listed.pid === parent.pid,
      )!;

      // Another caller hydrates the parent between the listing and the discard. Live termination
      // only visits children in the handle map, so the still-dormant child would survive.
      yield* dormantParent.hydrate(waiting);
      yield* dormantParent.terminate();

      const store = new ProcessStore(kv);
      expect(yield* store.getProcess(parent.pid)).toBeUndefined();
      expect(yield* store.getProcess(child.pid)).toBeUndefined();
    }, Effect.provide(DurabilityTestLayer)),
  );

  it.effect(
    'terminal processes are not hydrated',
    Effect.fn(function* ({ expect }) {
      const kv = yield* KeyValueStore.KeyValueStore;
      const registry = yield* Registry.AtomRegistry;
      const resolver = yield* ServiceBroker.ServiceBroker;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      const traceSink = yield* Trace.TraceSink;

      const opProcess = OperationProcess.make(Double);
      const managerA = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      const handle = yield* managerA.spawn(opProcess);
      const outputs = yield* handle.runAndExit({ inputs: [{ value: 5 }] }).pipe(Stream.runCollect);
      expect(outputs).toEqual([10]);
      expect(handle.status.state).toEqual(Process.State.SUCCEEDED);
      yield* managerA.shutdown();

      const managerB = mkManager({ kv, registry, resolver, handlerSet, traceSink });
      expect(yield* managerB.list()).toHaveLength(0);

      const store = new ProcessStore(kv);
      expect(yield* store.listProcessIds()).toEqual([]);
    }, Effect.provide(DurabilityTestLayer)),
  );
});

const spanNamesToRoot = (spans: Tracer.Span[], name: string): string[] => {
  const names: string[] = [];
  let span: Tracer.AnySpan | undefined = spans.find((candidate) => candidate.name === name);
  while (span?._tag === 'Span') {
    names.push(span.name);
    span = Option.getOrUndefined(span.parent);
  }
  return names;
};

/**
 * Collect the log entries `body` emits, so a test can assert on the level a code path reports at
 * and not merely on the state it leaves behind.
 */
const captureLogEntries = <A, E, R>(body: () => Effect.Effect<A, E, R>): Effect.Effect<LogEntry[], E, R> =>
  Effect.suspend(() => {
    const entries: LogEntry[] = [];
    const processor: LogProcessor = (_config, entry) => {
      entries.push(entry);
    };
    const remove = log.addProcessor(processor);
    return body().pipe(Effect.ensuring(Effect.sync(remove)), Effect.as(entries));
  });

// A dismissed passkey prompt reaches this path wrapped in a domain error, which is why the
// DOMException sits on `cause` rather than being the failing value itself.
const failWith = (key: string, error: Error) =>
  Operation.makeDurable({ key, input: Schema.Void, output: Schema.Void, services: [] }).pipe(
    Operation.withDurableHandler((ctx) =>
      Effect.succeed({
        onSpawn: () => Effect.sync(() => ctx.fail(error)),
        onInput: () => Effect.void,
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
      }),
    ),
  );
