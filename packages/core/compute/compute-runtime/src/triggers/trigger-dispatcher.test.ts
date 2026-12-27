//
// Copyright 2025 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';
import * as TestClock from 'effect/testing/TestClock';
import * as Tracer from 'effect/Tracer';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Script from '@dxos/compute/Script';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { ExampleHandlers, Reply } from '@dxos/compute/testing';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import * as TriggerEvent from '@dxos/compute/TriggerEvent';
import { Annotation, Database, DXN, Feed, Filter, Obj, Query, Ref, Scope, Type } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { makeRecordingTracer } from '@dxos/effect/testing';
import { invariant } from '@dxos/invariant';
import { URI } from '@dxos/keys';
import { Person, Task } from '@dxos/types';

import * as ProcessManager from '../ProcessManager.ts';
import * as ScriptRunner from '../ScriptRunner.ts';
import { credentialsLayerConfig } from '../services/credentials.ts';
import * as Verifier from '../Verifier.ts';
import {
  LEGACY_KEY_FEED_CURSOR,
  TriggerDispatcher,
  type TriggerDispatcherState,
  resetFeedCursor,
} from './trigger-dispatcher.ts';
import { TriggerStateStore } from './trigger-state-store.ts';

/**
 * Strict resolver that mimics the production {@link LayerStack}: refuses
 * to materialise space-affinity services unless the caller supplies a
 * matching `space` in the {@link ServiceBroker.ResolutionContext}.
 *
 * Built lazily once `Database.Service` is available so the resolver can
 * tie itself to the live test database's `spaceId`.
 */
const SpaceAwareResolverLayer = Layer.effect(
  ServiceBroker.ServiceBroker,
  Effect.gen(function* () {
    const dbService = yield* Database.Service;
    return ServiceBroker.succeed(Database.Service, (context) =>
      context.space === dbService.db.spaceId
        ? Effect.succeed(dbService)
        : Effect.fail(
            new ServiceBroker.ServiceNotAvailableError(
              `Database.Service requires space context (got ${context.space ?? 'none'}, want ${dbService.db.spaceId})`,
            ),
          ),
    );
  }),
);

/**
 * Operation whose handler depends on {@link Database.Service}. Resolved via the
 * operation handler set registered with {@link OperationHandlerSet.provide} below.
 */
const ProbeOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.probeDatabase'), name: 'Probe Database' },
  input: Schema.Any,
  output: Schema.Struct({ spaceId: Schema.String }),
  services: [Database.Service],
});

class RetryCounter extends Type.makeObject<RetryCounter>(
  DXN.make('com.example.operation.triggerDispatcher.retryCounter', '0.1.0'),
)(
  Schema.Struct({
    count: Schema.Number,
  }),
) {}

const RetryOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.retry'), name: 'Retry' },
  input: Schema.Void,
  output: Schema.Void,
  services: [Database.Service],
});

/**
 * Receives a raw subscription event, resolves `event.subject`, and echoes the mutation type plus the
 * resolved object's id — used to assert `subject` dereferences to the mutated object.
 */
const SubjectProbeOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.subjectProbe'), name: 'Subject Probe' },
  input: Schema.Any,
  output: Schema.Struct({ type: Schema.String, subjectId: Schema.optional(Schema.String) }),
  services: [Database.Service],
});

/**
 * Registered as an operation definition but deliberately absent from every handler set, so
 * invoking it reproduces the production `NoHandlerError` raised by a plugin that is gone.
 */
const UnhandledOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.unhandled'), name: 'Unhandled' },
  input: Schema.Any,
  output: Schema.Void,
});

/** Loads an object that no longer exists, so its handler, and not the trigger's reference, is what fails. */
const DanglingLoadOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.danglingLoad'), name: 'Dangling load' },
  input: Schema.Any,
  output: Schema.Void,
  services: [Database.Service],
});

/** Shape of the uris seen in production, referencing an object that no longer exists. */
const DANGLING_URI = URI.make('echo:///01KYMGPJCXG398JQYERR2BJ80W');

/** A uri no resolver supports, so loading it throws rather than reporting the object missing. */
const UNREADABLE_URI = URI.make('urn:example:unreadable');

/** Takes the optional `priority` a connector's sync trigger templates from its event. */
const PriorityOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.priority'), name: 'Priority' },
  input: Schema.Struct({ priority: Schema.optional(Schema.String) }),
  output: Schema.Void,
});

/** Rewinds every feed trigger in the space when invoked, so a test can land a reset while a batch runs. */
const ResetFeedTriggersOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.resetFeedTriggers'), name: 'Reset feed triggers' },
  input: Schema.Any,
  output: Schema.Void,
  services: [Database.Service],
});

/** Opens a span when invoked, so a test can see which tracer a dispatched trigger ran under. */
const TracedOp = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerDispatcher.traced'), name: 'Traced' },
  input: Schema.Any,
  output: Schema.Void,
});

const TracedHandlers = OperationHandlerSet.make(
  TracedOp.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        yield* Effect.void.pipe(Effect.withSpan('Trigger.handler'));
      }),
    ),
  ),
);

const dispatcherSpans: Tracer.Span[] = [];

const TestHanlers = OperationHandlerSet.make(
  PriorityOp.pipe(Operation.withHandler(() => Effect.void)),
  DanglingLoadOp.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const { db } = yield* Database.Service;
        yield* Database.load(db.makeRef(DANGLING_URI)).pipe(Effect.orDie);
      }),
    ),
  ),
  ResetFeedTriggersOp.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const triggers = yield* Database.query(Filter.type(Trigger.Trigger)).run;
        triggers.filter((trigger) => trigger.spec?.kind === 'feed').forEach(resetFeedCursor);
      }),
    ),
  ),
  SubjectProbeOp.pipe(
    Operation.withHandler(
      Effect.fn(function* (event: TriggerEvent.SubscriptionEvent) {
        const resolved = yield* Effect.orElseSucceed(
          Effect.promise(() => event.subject.tryLoad()),
          () => undefined,
        );
        return { type: event.type, subjectId: resolved?.id };
      }),
    ),
  ),
  ProbeOp.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const { db } = yield* Database.Service;
        return { spaceId: db.spaceId };
      }),
    ),
  ),
  RetryOp.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const counter = yield* Database.query(Filter.type(RetryCounter)).first.pipe(
          Effect.flatMap((result) => Effect.fromOption(result)),
          Effect.catchTag('NoSuchElementError', () => Database.add(Obj.make(RetryCounter, { count: 0 }))),
        );
        if (counter.count >= 3) {
          return;
        }

        Obj.update(counter, (counter) => {
          counter.count++;
        });
        return yield* Operation.runAgain();
      }),
    ),
  ),
);

/** Script runs the test backend received: it echoes each request rather than evaluating it. */
const scriptRequests: ScriptRunner.Request[] = [];
/** Why the test backend's script fails; a test that needs a failing script sets it and restores it. */
let scriptFailure: string | undefined;
const scriptRunner: ScriptRunner.ScriptRunner = {
  run: (request) =>
    Effect.suspend(() => {
      scriptRequests.push(request);
      return scriptFailure === undefined
        ? Effect.succeed('ran')
        : Effect.fail(new Operation.ScriptFailure({ message: scriptFailure }));
    }),
};

/** Full environment for trigger tests; cast so `it.effect` accepts the provided service union. */
const TestLayer = (
  options: {
    timeControl?: 'natural' | 'manual';
    startingTime?: Date;
    failureCooldown?: Duration.Duration;
    livePollInterval?: Duration.Duration;
    staleReferenceRetryInterval?: Duration.Duration;
    spaceAwareResolver?: boolean;
    traceSink?: Trace.Sink;
  } = {},
) =>
  Layer.empty.pipe(
    Layer.provideMerge(
      TriggerDispatcher.layer({
        timeControl: options.timeControl ?? 'manual',
        startingTime: options.startingTime ?? new Date('2025-09-05T15:01:00.000Z'),
        failureCooldown: options.failureCooldown,
        // A sub-minute schedule is refused against the 1-minute default, so a test wanting one says
        // so here — the same knob production would have to turn to allow it.
        livePollInterval: options.livePollInterval,
        staleReferenceRetryInterval: options.staleReferenceRetryInterval,
      }),
    ),
    Layer.provide(TriggerStateStore.layerMemory),
    Layer.provideMerge(AiService.notAvailable),
    Layer.provideMerge(credentialsLayerConfig([])),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(
      options.spaceAwareResolver
        ? SpaceAwareResolverLayer
        : ServiceBroker.layerRequirements(Database.Service, ScriptRunner.Service),
    ),
    // Records each script run, so a test can see a trigger reach a `Script` target.
    Layer.provideMerge(ScriptRunner.layer(scriptRunner)),
    Layer.provideMerge(
      TestDatabaseLayer({
        types: [Operation.PersistentOperation, Script.Script, Trigger.Trigger, Person.Person, Task.Task, RetryCounter],
      }),
    ),
    Layer.provideMerge(KeyValueStore.layerMemory),
    Layer.provideMerge(
      OperationHandlerSet.provide(
        OperationHandlerSet.merge(OperationHandlerSet.merge(ExampleHandlers, TestHanlers), TracedHandlers),
      ),
    ),
    Layer.provideMerge(Registry.layer),
    Layer.provideMerge(options.traceSink ? Layer.succeed(Trace.TraceSink, options.traceSink) : Trace.layerNoop),
  );

/**
 * Store an operation definition in the database registry rather than persisting it to the
 * database. The dispatcher resolves the trigger's function ref transparently from the registry.
 */
const registerOperation = (operation: Operation.Definition.Any) =>
  Effect.gen(function* () {
    const record = Operation.serialize(operation);
    const { db } = yield* Database.Service;
    db.registry.add([record]);
    return record;
  });

/** The trace meta of each trigger invocation's start, in the order they were written. */
const invocationStarts = (trace: readonly Trace.Message[]) =>
  trace
    .filter((message) => message.events.some((event) => event.type === Trace.OperationStart.key))
    .map((message) => message.meta);

/** Whether each invocation's end says its run continues, by the invocation's pid. */
const continuesByPid = (trace: readonly Trace.Message[]) =>
  new Map(
    trace
      .flatMap((message) => Trace.flatten(message))
      .flatMap((event) => (Trace.isOfType(Trace.OperationEnd, event) ? [[event.meta.pid, event.meta.continues]] : [])),
  );

describe('TriggerDispatcher', () => {
  describe('Time Control', () => {
    it.effect(
      'should get current time based on time control',
      Effect.fnUntraced(function* ({ expect }) {
        const dispatcher = yield* TriggerDispatcher;

        const initialTime = dispatcher.getCurrentTime();

        // Advance time by 1 hour
        yield* dispatcher.advanceTime(Duration.hours(1));

        const newTime = dispatcher.getCurrentTime();
        const timeDiff = newTime.getTime() - initialTime.getTime();

        expect(timeDiff).toBe(Duration.toMillis(Duration.hours(1)));
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Manual Invocation', () => {
    it.effect(
      'a trigger whose target is a Script object runs the script',
      Effect.fnUntraced(function* ({ expect }) {
        const script = yield* Database.add(Script.make({ name: 'Count', source: "print('counted')" }));
        const trigger = Trigger.make({ runnable: Ref.make(script), enabled: true, spec: Trigger.specDirect() });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        scriptRequests.length = 0;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { data: { tick: 1 } } satisfies TriggerEvent.DirectEvent,
        });

        expect(result).toEqual(Exit.succeed('ran'));
        const [request] = scriptRequests;
        expect(request && Operation.isScriptRef(request.source) && request.source.script.uri).toBe(
          Ref.make(script).uri,
        );
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a script that fails fails the trigger invocation',
      Effect.fnUntraced(function* ({ expect }) {
        const script = yield* Database.add(Script.make({ name: 'Broken', source: "throw new Error('no')" }));
        const trigger = Trigger.make({ runnable: Ref.make(script), enabled: true, spec: Trigger.specDirect() });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        scriptFailure = 'no';
        const { result } = yield* dispatcher
          .invokeTrigger({ trigger, event: { data: {} } satisfies TriggerEvent.DirectEvent })
          .pipe(Effect.ensuring(Effect.sync(() => (scriptFailure = undefined))));

        expect(Exit.isFailure(result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should invoke manual trigger with caller-provided data',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { data: { tick: 42 } } satisfies TriggerEvent.DirectEvent,
        });

        expect(result).toEqual(Exit.succeed({ data: { tick: 42 } }));
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'the process a trigger spawns names the trigger',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const manager = yield* ProcessManager.Service;
        const registry = yield* Registry.AtomRegistry;
        const triggers = new Set<string>();
        // Watched rather than listed afterwards, since a process leaves the tree as it exits.
        const unsubscribe = registry.subscribe(manager.processTreeAtom, (processes) => {
          for (const { params } of processes) {
            Option.map(Annotation.getDictionary(params.annotations, Process.TriggerAnnotation), (uri) =>
              triggers.add(uri),
            );
          }
        });
        yield* dispatcher.invokeTrigger({
          trigger,
          event: { data: {} } satisfies TriggerEvent.DirectEvent,
        });

        unsubscribe();
        expect([...triggers]).toEqual([Obj.getURI(trigger)]);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should not invoke direct triggers from scheduled dispatch',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const invocations = yield* dispatcher.invokeScheduledTriggers({ kinds: ['direct'] });

        expect(invocations).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should manually invoke trigger',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { tick: 0 },
        });

        expect(result).toEqual(Exit.succeed({ tick: 0 }));
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should invoke trigger referencing a registry operation by key DXN',
      Effect.fnUntraced(function* ({ expect }) {
        // Register the operation descriptor in the in-process registry (not the space db); the
        // executable handler is provided by ExampleHandlers. The trigger references it by key DXN
        // and resolves through the generic registry ref resolver.
        const { db } = yield* Database.Service;
        db.registry.add([Operation.serialize(Reply)]);
        const trigger = Trigger.make({
          runnable: Ref.fromURI(Reply.meta.key),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { tick: 0 },
        });

        expect(result).toEqual(Exit.succeed({ tick: 0 }));
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'refuses to invoke a disabled trigger',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: false,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { data: {} } satisfies TriggerEvent.DirectEvent,
        });

        expect(Exit.isFailure(result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'refuses to invoke a trigger with no runnable reference',
      Effect.fnUntraced(function* ({ expect }) {
        const trigger = Trigger.make({
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({
          trigger,
          event: { data: {} } satisfies TriggerEvent.DirectEvent,
        });

        expect(Exit.isFailure(result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Timer Triggers', () => {
    // Regression: a connector's sync trigger passes `priority: '{{event.data.priority}}'`, which a cron
    // tick leaves unset. The key was still written as `undefined`, which the operation's serialized
    // schema rejects, so every scheduled local sync failed with `Expected string, got undefined`.
    it.effect(
      'a template that resolves to nothing leaves an optional input out',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(PriorityOp);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('* * * * *'),
          input: { priority: '{{event.data.priority}}' },
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();
        yield* dispatcher.advanceTime(Duration.minutes(1));
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });

        expect(results).toHaveLength(1);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    // A schedule finer than the poll cannot be honoured: the tick finds it due, fires it once and
    // skips to the next occurrence after now, dropping the ones in between. It is refused rather
    // than run at the poll rate under a faster name.
    it.effect(
      'refuses a cron finer than the poll interval',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * * *'), // Every 5s, against the 1-minute default.
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();
        yield* dispatcher.advanceTime(Duration.minutes(1));

        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] })).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    // The regression: sampling ONE gap is sample-dependent. `0,5 * * * * *` alternates 5s and 55s, so
    // a measurement landing on the long gap reports a schedule that clears a one-minute floor while
    // the 5s pair it also has would be dropped every minute. The floor reads the SHORTEST gap.
    it.effect(
      'refuses a clustered cron whose typical spacing clears the poll interval',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('0,5 * * * * *'),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();
        yield* dispatcher.advanceTime(Duration.minutes(1));

        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] })).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'allows a sub-minute cron when the caller shortens the poll interval',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('*/5 * * * * *'),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.refreshTriggers();
          yield* dispatcher.advanceTime(Duration.minutes(1));

          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
          expect(results.length).toBe(1);
          expect(results[0].triggerId).toBe(trigger.id);
        },
        Effect.provide(TestLayer({ livePollInterval: Duration.seconds(1) })),
      ),
    );

    it.effect(
      'should invoke scheduled timer triggers',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('* * * * *'), // Every minute - should trigger immediately
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Manually invoke the trigger
        yield* dispatcher.advanceTime(Duration.minutes(1));
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });

        // Should have executed successfully
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should handle disabled triggers',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        const enabledTrigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('* * * * *'),
        });

        const disabledTrigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: false,
          spec: Trigger.specTimer('* * * * *'),
        });

        yield* Database.add(enabledTrigger);
        yield* Database.add(disabledTrigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Manually test invocation of enabled vs disabled
        yield* dispatcher.advanceTime(Duration.minutes(1));
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });

        // Enabled should succeed
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(enabledTrigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'cron triggers are invoked periodically on schedule',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // cron every 5 minutes
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(trigger);

        // now = 15:01
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers(); // next execution = 15:05

        // advance 1 minute; now = 15:02 -- trigger should not be invoked
        yield* dispatcher.advanceTime(Duration.minutes(1));
        let results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
        expect(results.length).toBe(0);

        // advance 4 more minutes; now = 15:06 -- trigger should be invoked
        yield* dispatcher.advanceTime(Duration.minutes(4));
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
        expect(results.length).toBe(1);

        // advance 2 more minutes; now = 15:08 -- trigger should not be invoked
        yield* dispatcher.advanceTime(Duration.minutes(2));
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
        expect(results.length).toBe(0);

        // advance 3 more minutes; now = 15:11 -- trigger should be invoked
        yield* dispatcher.advanceTime(Duration.minutes(3));
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
        expect(results.length).toBe(1);
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Failure Cooldown', () => {
    it.effect(
      'failed trigger is skipped during cooldown and resumes after',
      Effect.fnUntraced(
        function* ({ expect }) {
          // Use a Person object as the function ref so trigger invocation fails the
          // `Operation.isStored` invariant.
          const badFn = Obj.make(Person.Person, { fullName: 'not-an-operation' });
          const { db } = yield* Database.Service;
          yield* Database.add(badFn);

          // A ref minted from the URI is untyped, which is how a trigger comes to point at something not runnable.
          const trigger = Trigger.make({
            runnable: db.makeRef(Obj.getURI(badFn)),
            enabled: true,
            spec: Trigger.specTimer('* * * * *'),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.refreshTriggers();

          // First scheduled run -- fails and arms the cooldown.
          yield* dispatcher.advanceTime(Duration.minutes(1));
          let results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
          expect(results.length).toBe(1);
          expect(Exit.isFailure(results[0].result)).toBe(true);

          // Within cooldown window (cron would otherwise fire) -- skipped.
          yield* dispatcher.advanceTime(Duration.minutes(2));
          results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
          expect(results.length).toBe(0);

          // Past cooldown -- runs again (and fails again).
          yield* dispatcher.advanceTime(Duration.minutes(4));
          results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
          expect(results.length).toBe(1);
          expect(Exit.isFailure(results[0].result)).toBe(true);
        },
        Effect.provide(
          TestLayer({
            timeControl: 'manual',
            startingTime: new Date('2025-09-05T15:01:00.000Z'),
            failureCooldown: Duration.minutes(5),
          }),
        ),
      ),
    );
  });

  describe('Dynamic Trigger Management', () => {
    it.effect(
      'should handle trigger updates dynamically',
      Effect.fnUntraced(function* ({ expect }) {
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Initially no triggers in database

        // Add a trigger dynamically
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('* * * * *'), // Every minute
        });
        yield* Database.add(trigger);

        // Can invoke the trigger
        const result = yield* dispatcher.invokeTrigger({ trigger, event: { tick: 0 } });
        expect(Exit.isSuccess(result.result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Cron Patterns', () => {
    it.effect(
      'should support Effect cron expressions',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        const validPatterns = [
          '* * * * *', // Every minute
          '0 * * * *', // Every hour
          '0 0 * * *', // Daily
          '0 0 * * 1', // Every Monday
          '0 9-17 * * *', // Every hour from 9 AM to 5 PM
        ];

        const dispatcher = yield* TriggerDispatcher;

        // Test that valid patterns can be invoked
        for (const cron of validPatterns) {
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer(cron),
          });
          yield* Database.add(trigger);

          const result = yield* dispatcher.invokeTrigger({ trigger, event: { tick: 0 } });
          expect(Exit.isSuccess(result.result)).toBe(true);
        }
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should handle invalid cron expressions gracefully',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // Test with an invalid pattern
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('invalid-cron'),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Can still invoke manually even with invalid cron
        const result = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
        expect(result.length).toBe(0);
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Natural Time Control', () => {
    it.effect(
      'should start and stop dispatcher',
      Effect.fnUntraced(
        function* ({ expect }) {
          const dispatcher = yield* TriggerDispatcher;
          const registry = yield* Registry.AtomRegistry;

          expect(dispatcher.running).toBe(false);
          yield* dispatcher.start();
          expect(dispatcher.running).toBe(true);
          expect(registry.get(dispatcher.state)).toEqual(expect.objectContaining({ enabled: true, errors: [] }));

          yield* dispatcher.stop();
          expect(dispatcher.running).toBe(false);
          expect(registry.get(dispatcher.state).enabled).toBe(false);

          // A second stop on an already-stopped dispatcher is a no-op, not a re-teardown.
          yield* dispatcher.stop();
          expect(dispatcher.running).toBe(false);
        },
        Effect.provide(TestLayer({ timeControl: 'natural' })),
      ),
    );

    // `it.live` (not `it.effect`): the reactive path is woken by real subscriptions, so the wait
    // below observes a live registry subscription rather than a virtual clock nothing advances.
    it.live(
      'feed triggers fire on append without waiting for a poll tick',
      Effect.fnUntraced(
        function* ({ expect }) {
          const feed = yield* Database.add(Feed.make());
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specFeed(feed),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.start();

          // Stopped in a finalizer: a failure below would otherwise leave the detached timer fiber
          // and the reactive subscriptions running into the next test.
          yield* Effect.gen(function* () {
            yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);
            yield* Database.flush();

            // The poll interval is an hour, so observing an invocation here confirms the feed
            // subscription (not the poll) fired the trigger.
            const registry = yield* Registry.AtomRegistry;
            const fired = yield* Effect.callback<void>((resume) => {
              // `{ immediate: true }` can invoke this callback synchronously, before `subscribe`
              // returns — reading `unsubscribe` there would hit the temporal dead zone, and a
              // synchronous `resume` skips Effect's returned-finalizer path entirely (it only runs
              // on interruption), so an immediate match unsubscribes directly instead of relying on it.
              let unsubscribe: (() => void) | undefined;
              let matchedBeforeSubscribeReturned = false;
              unsubscribe = registry.subscribe(
                dispatcher.state,
                (state) => {
                  if (state.invocations.some((invocation) => invocation.trigger.id === trigger.id)) {
                    if (unsubscribe) {
                      unsubscribe();
                    } else {
                      matchedBeforeSubscribeReturned = true;
                    }
                    resume(Effect.void);
                  }
                },
                { immediate: true },
              );
              if (matchedBeforeSubscribeReturned) {
                unsubscribe();
                return;
              }
              return Effect.sync(() => unsubscribe?.());
            }).pipe(Effect.timeoutOption(Duration.seconds(2)), Effect.map(Option.isSome));
            expect(fired).toBe(true);
          }).pipe(Effect.ensuring(dispatcher.stop()));
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.hours(1) })),
      ),
    );

    it.live(
      'forks the trigger refresh and reactive dispatches under the ambient tracer',
      Effect.fnUntraced(
        function* ({ expect }) {
          const feed = yield* Database.add(Feed.make());
          const functionObj = yield* registerOperation(TracedOp);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specFeed(feed),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          const registry = yield* Registry.AtomRegistry;
          yield* dispatcher.start();

          yield* Effect.gen(function* () {
            yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'Jane Doe' })]);
            yield* Database.flush();

            const traced = yield* Effect.sync(
              () =>
                dispatcherSpans.some(({ name }) => name === 'Trigger.handler') &&
                registry.get(dispatcher.state).invocations.some((invocation) => invocation.trigger.id === trigger.id),
            ).pipe(
              Effect.repeat({ until: (traced) => traced, schedule: Schedule.spaced(Duration.millis(25)) }),
              Effect.timeoutOption(Duration.seconds(2)),
              Effect.map(Option.getOrElse(() => false)),
            );

            expect(dispatcherSpans.map(({ name }) => name)).toContain('TriggerDispatcher.refreshTriggers');
            expect(dispatcherSpans.map(({ name }) => name)).toContain('TriggerDispatcher.invokeTrigger');
            expect(traced, `recorded spans: ${JSON.stringify(dispatcherSpans.map(({ name }) => name))}`).toBe(true);
          }).pipe(Effect.ensuring(dispatcher.stop()));
        },
        Effect.provide(
          Layer.provideMerge(
            TestLayer({ timeControl: 'natural', livePollInterval: Duration.hours(1) }),
            Layer.succeed(Tracer.Tracer, makeRecordingTracer(dispatcherSpans)),
          ),
        ),
      ),
    );
  });

  describe('Feed Triggers', () => {
    it.effect(
      'should invoke scheduled feed triggers',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());

        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [
          Obj.make(Person.Person, {
            fullName: 'John Doe',
          }),
        ]);

        const dispatcher = yield* TriggerDispatcher;
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'triggers are invoked one by one',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());

        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [
          Obj.make(Person.Person, {
            fullName: 'John Doe',
          }),
          Obj.make(Person.Person, {
            fullName: 'Jane Smith',
          }),
        ]);

        const dispatcher = yield* TriggerDispatcher;

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(1);
          expect(results[0].triggerId).toBe(trigger.id);
          expect(Exit.isSuccess(results[0].result)).toBe(true);
        }

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(1);
          expect(results[0].triggerId).toBe(trigger.id);
          expect(Exit.isSuccess(results[0].result)).toBe(true);
        }

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(0);
        }
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a switched-off feed trigger runs only by hand, and that run moves its cursor',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: false,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);

        const dispatcher = yield* TriggerDispatcher;
        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] })).toEqual([]);
        expect(Option.isNone(Annotation.get(trigger, Feed.CursorAnnotation))).toBe(true);

        const results = yield* dispatcher.invokeScheduledTriggers({
          kinds: ['feed'],
          triggerIds: [trigger.id],
          manual: true,
        });
        expect(results.length).toBe(1);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
        expect(Option.isSome(Annotation.get(trigger, Feed.CursorAnnotation))).toBe(true);

        // Nothing is left after the cursor, so a second run by hand has nothing to do.
        expect(
          yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'], triggerIds: [trigger.id], manual: true }),
        ).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'the cursor is an annotation, and a legacy foreign key is adopted',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [
          Obj.make(Person.Person, { fullName: 'John Doe' }),
          Obj.make(Person.Person, { fullName: 'Jane Smith' }),
        ]);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });

        // The checkpoint lands in the annotation, not in `@meta.keys`.
        const cursor = Annotation.get(trigger, Feed.CursorAnnotation).pipe(Option.getOrUndefined);
        expect(cursor).toBeDefined();
        expect(Obj.getKeys(trigger, LEGACY_KEY_FEED_CURSOR)).toEqual([]);

        // A trigger checkpointed by the release that used a foreign key resumes from it rather than
        // re-dispatching its whole feed.
        Obj.update(trigger, (trigger) => {
          Obj.getMeta(trigger).annotations = {};
          Obj.getMeta(trigger).keys.push({ source: LEGACY_KEY_FEED_CURSOR, id: cursor! });
        });
        yield* Database.flush();

        const resumed = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
        expect(resumed.length).toBe(1);
        expect(resumed[0].feedCursor).not.toBe(cursor);
        expect(Obj.getKeys(trigger, LEGACY_KEY_FEED_CURSOR)).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    const decodeBatch = Schema.decodeUnknownSync(
      Schema.Struct({ names: Schema.Array(Schema.Struct({ fullName: Schema.String })) }),
    );

    it.effect(
      'delivers batchSize items per invocation, in feed order',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed, { batchSize: 2 }),
          input: { names: '{{event.items}}' },
        });
        yield* Database.add(trigger);
        yield* Feed.append(
          feed,
          ['Alice', 'Bob', 'Charlie'].map((fullName) => Obj.make(Person.Person, { fullName })),
        );

        const dispatcher = yield* TriggerDispatcher;
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'], untilExhausted: true });
        const batches = results.map(({ result }) => {
          invariant(Exit.isSuccess(result));
          return decodeBatch(result.value).names.map(({ fullName }) => fullName);
        });
        expect(batches).toEqual([['Alice', 'Bob'], ['Charlie']]);
        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] })).toEqual([]);
      }, Effect.provide(TestLayer())),
    );

    // A catch-up's batches trace as one run: the first carries no `runId`, so its pid is the run's id, and
    // every later batch, of the same page or of the ticks that follow while pages come back full, names it.
    const catchUpTrace: Trace.Message[] = [];
    it.effect(
      'the batches of a catch-up share a run, which ends at the tail',
      Effect.fnUntraced(
        function* ({ expect }) {
          const feed = yield* Database.add(Feed.make());
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            concurrency: 2,
            spec: Trigger.specFeed(feed, { batchSize: 2 }),
          });
          yield* Database.add(trigger);
          const append = (count: number) =>
            Feed.append(
              feed,
              Array.from({ length: count }, (_, index) => Obj.make(Person.Person, { fullName: `Person ${index}` })),
            );
          yield* append(9);

          const dispatcher = yield* TriggerDispatcher;
          const tick = () => dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });

          // Two full pages of two batches each, then the one item left.
          yield* tick();
          yield* tick();
          yield* tick();
          const starts = invocationStarts(catchUpTrace);
          expect(starts).toHaveLength(5);
          const [first] = starts.filter(({ runId }) => runId === undefined);
          expect(starts.map(({ runId, pid }) => runId ?? pid)).toEqual(Array.from({ length: 5 }, () => first.pid));

          // An item that arrives after the tail is a run of its own.
          yield* append(1);
          yield* tick();
          const live = invocationStarts(catchUpTrace).at(-1);
          expect(live?.pid).not.toBe(first.pid);
          expect(live?.runId).toBeUndefined();
        },
        Effect.provide(TestLayer({ traceSink: { write: (message) => catchUpTrace.push(message) } })),
      ),
    );

    // A batch with more of the feed behind it says so on its trace, so the run reads as still going between batches.
    // The feed here ends on a full page: the look-ahead still knows that page is the last.
    const backfillTrace: Trace.Message[] = [];
    it.effect(
      'a catch-up batch ends saying its run continues, except the last',
      Effect.fnUntraced(
        function* ({ expect }) {
          const feed = yield* Database.add(Feed.make());
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specFeed(feed, { batchSize: 2 }),
          });
          yield* Database.add(trigger);
          yield* Feed.append(
            feed,
            ['Alice', 'Bob', 'Charlie', 'Dana'].map((fullName) => Obj.make(Person.Person, { fullName })),
          );

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'], untilExhausted: true });
          const [first, last] = invocationStarts(backfillTrace);
          expect(last.runId).toBe(first.pid);
          const continues = continuesByPid(backfillTrace);
          expect(continues.get(first.pid)).toBe(true);
          expect(continues.get(last.pid)).toBeUndefined();
        },
        Effect.provide(TestLayer({ traceSink: { write: (message) => backfillTrace.push(message) } })),
      ),
    );

    const resetTrace: Trace.Message[] = [];
    it.effect(
      'a reset cursor starts a new run',
      Effect.fnUntraced(
        function* ({ expect }) {
          const feed = yield* Database.add(Feed.make());
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specFeed(feed),
          });
          yield* Database.add(trigger);
          yield* Feed.append(feed, [
            Obj.make(Person.Person, { fullName: 'Alice' }),
            Obj.make(Person.Person, { fullName: 'Bob' }),
            Obj.make(Person.Person, { fullName: 'Charlie' }),
          ]);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          resetFeedCursor(trigger);
          yield* Database.flush();
          yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });

          const [first, second, replay] = invocationStarts(resetTrace);
          expect(second.runId).toBe(first.pid);
          expect(replay.runId).toBeUndefined();
        },
        Effect.provide(TestLayer({ traceSink: { write: (message) => resetTrace.push(message) } })),
      ),
    );

    it.effect(
      'a reset cursor reads the feed again from its first item',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [
          Obj.make(Person.Person, { fullName: 'Alice' }),
          Obj.make(Person.Person, { fullName: 'Bob' }),
        ]);

        const dispatcher = yield* TriggerDispatcher;
        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'], untilExhausted: true })).toHaveLength(2);
        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] })).toEqual([]);

        resetFeedCursor(trigger);
        yield* Database.flush();
        expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'], untilExhausted: true })).toHaveLength(2);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a reset during the first batch is not overwritten by that batch',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(ResetFeedTriggersOp);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'Alice' })]);

        const dispatcher = yield* TriggerDispatcher;
        const [result] = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
        expect(Exit.isSuccess(result.result)).toBe(true);
        expect(Annotation.get(trigger, Feed.CursorAnnotation).pipe(Option.getOrUndefined)).toBe(Feed.START);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'builds input from pattern',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());

        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
          input: {
            instructions: 'Please process the queue item.',
            input: '{{event.item}}',
            triggerId: '{{trigger.id}}',
          },
        });
        yield* Database.add(trigger);
        const person = Obj.make(Person.Person, {
          fullName: 'John Doe',
        });
        yield* Feed.append(feed, [person]);

        const dispatcher = yield* TriggerDispatcher;
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({
          instructions: 'Please process the queue item.',
          input: {
            id: person.id,
            fullName: 'John Doe',
          },
          triggerId: trigger.id,
        });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'respects trigger concurrency without untilExhausted',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());

        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          concurrency: 2,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [
          Obj.make(Person.Person, { fullName: 'Alice' }),
          Obj.make(Person.Person, { fullName: 'Bob' }),
          Obj.make(Person.Person, { fullName: 'Charlie' }),
        ]);

        const dispatcher = yield* TriggerDispatcher;

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(2);
          expect(results.every((r) => Exit.isSuccess(r.result))).toBe(true);
        }

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(1);
          expect(results[0].triggerId).toBe(trigger.id);
          expect(Exit.isSuccess(results[0].result)).toBe(true);
        }

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });
          expect(results.length).toBe(0);
        }
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Database Triggers (Subscription)', () => {
    it.effect(
      'should invoke triggers on object creation',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // Create a subscription trigger that watches for Person objects
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Create a new Person object - this should trigger the subscription
        const person = Obj.make(Person.Person, {
          fullName: 'Alice Smith',
        });
        yield* Database.add(person);

        // Invoke scheduled triggers to check if subscription fires
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        // Should have triggered for the new person
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should invoke triggers on object updates',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // Create a person object first
        const person = Obj.make(Person.Person, {
          fullName: 'Bob Jones',
        });
        yield* Database.add(person);

        // Create a subscription trigger
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Initial check - should trigger for existing object
        let results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);

        // Update the person object
        Obj.update(person, (person) => {
          person.fullName = 'Robert Jones';
        });
        yield* Database.flush({ indexes: true });

        // Should trigger again for the update
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should not invoke triggers for unchanged objects',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // Create a subscription trigger first
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Create a person object
        const person = Obj.make(Person.Person, {
          fullName: 'Charlie Brown',
        });
        yield* Database.add(person);

        // First invocation - should trigger for new object
        let results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);

        // Second invocation without any changes - should not trigger
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(0);

        // Update the object
        Obj.update(person, (person) => {
          person.fullName = 'Charles Brown';
        });
        yield* Database.flush({ indexes: true });

        // Third invocation - should trigger for the update
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);

        // Fourth invocation without changes - should not trigger
        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(0);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should handle multiple object types with filters',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        // Create a subscription trigger that only watches for Task objects
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Task.Task))),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // Create a Person object - should NOT trigger
        const person = Obj.make(Person.Person, {
          fullName: 'David Wilson',
        });
        yield* Database.add(person);

        let results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(0);

        // Create a Task object - should trigger
        const task = Obj.make(Task.Task, {
          title: 'Important task',
        });
        yield* Database.add(task);

        results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        expect(results[0].triggerId).toBe(trigger.id);
        expect(Exit.isSuccess(results[0].result)).toBe(true);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'should pass correct event data to function',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);

        const person = Obj.make(Person.Person, {
          fullName: 'Eva Martinez',
        });
        yield* Database.add(person);

        // Create a subscription trigger with input pattern
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
          input: {
            objectId: '{{event.changedObjectId}}',
            changeType: '{{event.type}}',
            triggerId: '{{trigger.id}}',
          },
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({
          objectId: person.id,
          changeType: 'created',
          triggerId: trigger.id,
        });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'reports updated for a modified object',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const person = yield* Database.add(Obj.make(Person.Person, { fullName: 'Uma' }));
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        // First dispatch consumes the `created`.
        yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        Obj.update(person, (person) => {
          person.fullName = 'Uma Thurman';
        });
        yield* Database.flush({ indexes: true });

        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ changeType: 'updated', objectId: person.id });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'reports deleted for a removed object, then a fresh created on re-add',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const person = yield* Database.add(Obj.make(Person.Person, { fullName: 'Del' }));
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        yield* Database.remove(person);
        yield* Database.flush({ indexes: true });

        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
          expect(results.length).toBe(1);
          const exit = results[0].result;
          invariant(Exit.isSuccess(exit));
          expect(exit.value).to.deep.include({ changeType: 'deleted', objectId: person.id });
        }

        // The delete dropped the processed-version key, so a new object reads as a fresh create.
        const replacement = yield* Database.add(Obj.make(Person.Person, { fullName: 'Del II' }));
        yield* Database.flush({ indexes: true });
        {
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
          expect(results.length).toBe(1);
          const exit = results[0].result;
          invariant(Exit.isSuccess(exit));
          expect(exit.value).to.deep.include({ changeType: 'created', objectId: replacement.id });
        }
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'event.subject dereferences to the mutated object',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(SubjectProbeOp);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        const person = yield* Database.add(Obj.make(Person.Person, { fullName: 'Subj' }));
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ type: 'created', subjectId: person.id });
      }, Effect.provide(TestLayer())),
    );
  });

  describe('Feed-sourced Subscription', () => {
    it.effect(
      'reports created for a feed-appended object',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        yield* Database.flush();
        const feedUri = Feed.getFeedUri(feed);
        invariant(feedUri);
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.everything()).from(Scope.feed(feedUri))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        const person = Obj.make(Person.Person, { fullName: 'Feedy' });
        yield* Feed.append(feed, [person]);

        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ changeType: 'created', objectId: person.id });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'reports updated for a re-appended (mutated) feed object',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        yield* Database.flush();
        const feedUri = Feed.getFeedUri(feed);
        invariant(feedUri);
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.everything()).from(Scope.feed(feedUri))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        const person = Obj.make(Person.Person, { fullName: 'FeedUp' });
        yield* Feed.append(feed, [person]);
        yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        Obj.update(person, (person) => {
          person.fullName = 'FeedUp v2';
        });
        yield* Database.flush({ indexes: true });

        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ changeType: 'updated', objectId: person.id });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'reports deleted for a removed feed object',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        yield* Database.flush();
        const feedUri = Feed.getFeedUri(feed);
        invariant(feedUri);
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.everything()).from(Scope.feed(feedUri))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        const person = Obj.make(Person.Person, { fullName: 'FeedDel' });
        yield* Feed.append(feed, [person]);
        yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });

        yield* Feed.remove(feed, [person]);
        yield* Database.flush({ indexes: true });

        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ changeType: 'deleted', objectId: person.id });
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'only fires for feed items matching the filter',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        yield* Database.flush();
        const feedUri = Feed.getFeedUri(feed);
        invariant(feedUri);
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specSubscription(Query.select(Filter.type(Task.Task)).from(Scope.feed(feedUri))),
          input: { changeType: '{{event.type}}', objectId: '{{event.changedObjectId}}' },
        });
        yield* Database.add(trigger);
        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'ignored' })]);
        const task = Obj.make(Task.Task, { title: 'watched' });
        yield* Feed.append(feed, [task]);

        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.length).toBe(1);
        const exit = results[0].result;
        invariant(Exit.isSuccess(exit));
        expect(exit.value).to.deep.include({ changeType: 'created', objectId: task.id });
      }, Effect.provide(TestLayer())),
    );
  });

  // Regression coverage for an issue where `invokeTrigger` spawned operations
  // without an `environment`, so the `ServiceBroker` ran with an empty
  // `Service.LifecycleScope` and could not satisfy space-affinity service
  // requirements such as `Database.Service`. The dispatcher must thread its
  // own space context into `ProcessManager.spawn` so dispatched operations
  // can resolve the same space-scoped services their handler declares.
  describe('Service Resolution', () => {
    it.effect(
      'invokeTrigger spawns operations with the dispatcher environment so space-affinity services resolve',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(ProbeOp);

          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('* * * * *'),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          const { result } = yield* dispatcher.invokeTrigger({ trigger, event: { tick: 0 } });

          invariant(
            Exit.isSuccess(result),
            `trigger invocation failed: ${Exit.isFailure(result) ? String(result.cause) : ''}`,
          );

          const { db } = yield* Database.Service;
          expect(result.value).toEqual({ spaceId: db.spaceId });
        },
        Effect.provide(
          TestLayer({
            timeControl: 'manual',
            startingTime: new Date('2025-09-05T15:01:00.000Z'),
            spaceAwareResolver: true,
          }),
        ),
      ),
    );
  });

  describe('Retry', () => {
    it.effect(
      'should if trigger returns RunAgainError',
      Effect.fnUntraced(function* ({ expect }) {
        const dispatcher = yield* TriggerDispatcher;
        const op = yield* registerOperation(RetryOp);
        const trigger = Trigger.make({
          runnable: Ref.make(op),
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        yield* dispatcher.invokeTrigger({ trigger, event: {} });

        const registry = yield* Registry.AtomRegistry;
        {
          // A `RunAgainError` from the first invocation enqueues a pending retry, distinct from a
          // genuine failure -- no cooldown, and the runtime status reports it as pending.
          const status = registry.get(dispatcher.state);
          const triggerStatus = status.triggers.find((t) => t.triggerId === trigger.id);
          expect(triggerStatus?.retryPending).toBe(true);
          expect(triggerStatus?.cooldownUntil).toBeUndefined();
        }

        yield* dispatcher.invokeScheduledTriggers({ untilExhausted: true });
        const counter = yield* Database.query(Filter.type(RetryCounter)).first.pipe(
          Effect.flatMap((result) => Effect.fromOption(result)),
        );
        expect(counter.count).toBe(3);

        // The final invocation succeeds (count reaches the cap and stops requesting retries), so
        // the pending flag clears.
        const status = registry.get(dispatcher.state);
        const triggerStatus = status.triggers.find((t) => t.triggerId === trigger.id);
        expect(triggerStatus?.retryPending).toBe(false);
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a manual run of a disabled trigger continues through its retries',
      Effect.fnUntraced(function* ({ expect }) {
        const dispatcher = yield* TriggerDispatcher;
        const op = yield* registerOperation(RetryOp);
        const trigger = Trigger.make({ runnable: Ref.make(op), enabled: false, spec: Trigger.specDirect() });
        yield* Database.add(trigger);
        yield* dispatcher.invokeTrigger({ trigger, event: {}, manual: true });
        yield* dispatcher.invokeScheduledTriggers({ untilExhausted: true });

        const counter = yield* Database.query(Filter.type(RetryCounter)).first.pipe(
          Effect.flatMap((result) => Effect.fromOption(result)),
        );
        expect(counter.count).toBe(3);
      }, Effect.provide(TestLayer())),
    );

    // Each retry is a new process. Its trace names the first invocation's pid as `runId`, so the trace
    // shows the invocations as one run.
    const traced: Trace.Message[] = [];
    it.effect(
      'a retry traces as a continuation of the run that requested it',
      Effect.fnUntraced(
        function* ({ expect }) {
          const dispatcher = yield* TriggerDispatcher;
          const op = yield* registerOperation(RetryOp);
          const trigger = Trigger.make({ runnable: Ref.make(op), enabled: true, spec: Trigger.specDirect() });
          yield* Database.add(trigger);
          yield* dispatcher.invokeTrigger({ trigger, event: {} });
          yield* dispatcher.invokeScheduledTriggers({ untilExhausted: true });

          const starts = traced
            .filter((message) => !message.meta.parentPid)
            .filter((message) => message.events.some((event) => event.type === Trace.OperationStart.key))
            .map((message) => message.meta);
          expect(starts.length).toBeGreaterThanOrEqual(3);
          const [first, ...retries] = starts;
          expect(first.runId).toBeUndefined();
          expect(first.pid).toBeDefined();
          for (const retry of retries) {
            expect(retry.pid).not.toBe(first.pid);
            expect(retry.runId).toBe(first.pid);
          }
        },
        Effect.provide(TestLayer({ traceSink: { write: (message) => traced.push(message) } })),
      ),
    );

    it.effect(
      'a genuine failure arms cooldown rather than a retry',
      Effect.fnUntraced(
        function* ({ expect }) {
          // A Person object is not a persistent operation, so invocation fails the instance
          // invariant -- a genuine failure, distinct from a RunAgainError re-invocation request.
          const badFn = Obj.make(Person.Person, { fullName: 'not-an-operation' });
          const { db } = yield* Database.Service;
          yield* Database.add(badFn);

          // A ref minted from the URI is untyped, which is how a trigger comes to point at something not runnable.
          const trigger = Trigger.make({
            runnable: db.makeRef(Obj.getURI(badFn)),
            enabled: true,
            spec: Trigger.specDirect(),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          const { result } = yield* dispatcher.invokeTrigger({ trigger, event: {} });
          expect(Exit.isFailure(result)).toBe(true);

          // No retry is enqueued; draining does nothing and the trigger is in cooldown.
          const drained = yield* dispatcher.invokeScheduledTriggers({ untilExhausted: true });
          expect(drained.length).toBe(0);

          const registry = yield* Registry.AtomRegistry;
          const status = registry.get(dispatcher.state);
          const triggerStatus = status.triggers.find((t) => t.triggerId === trigger.id);
          expect(triggerStatus?.retryPending).toBe(false);
          expect(triggerStatus?.cooldownUntil).toBeInstanceOf(Date);
        },
        Effect.provide(
          TestLayer({
            timeControl: 'manual',
            startingTime: new Date('2025-09-05T15:01:00.000Z'),
            failureCooldown: Duration.minutes(5),
          }),
        ),
      ),
    );
  });

  describe('Runtime State', () => {
    it.effect(
      'exposes per-trigger cron schedule and last result',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        const registry = yield* Registry.AtomRegistry;
        yield* dispatcher.refreshTriggers();

        {
          const status = registry.get(dispatcher.state);
          const triggerStatus = status.triggers.find((t) => t.triggerId === trigger.id);
          expect(triggerStatus).toBeDefined();
          expect(triggerStatus?.nextExecution).toBeInstanceOf(Date);
          expect(triggerStatus?.retryPending).toBe(false);
          expect(triggerStatus?.lastResult).toBeUndefined();
        }

        yield* dispatcher.invokeTrigger({ trigger, event: { tick: 0 } });

        {
          const status = registry.get(dispatcher.state);
          const triggerStatus = status.triggers.find((t) => t.triggerId === trigger.id);
          const lastResult = triggerStatus?.lastResult;
          invariant(lastResult, 'expected a last result');
          expect(Exit.isSuccess(lastResult)).toBe(true);
        }
      }, Effect.provide(TestLayer())),
    );
  });

  // A trigger outlives what it points at: its target object is deleted, or the plugin contributing
  // its operation is disabled. The dispatcher cannot repair either, so it must park that one
  // trigger rather than fail the pass it is running in.
  describe('Stale References', () => {
    it.effect(
      'a deleted feed parks its trigger without aborting the dispatch pass',
      Effect.fnUntraced(function* ({ expect }) {
        const feed = yield* Database.add(Feed.make());
        const functionObj = yield* registerOperation(Reply);
        const healthy = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specFeed(feed),
        });
        const stale = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: { kind: 'feed', feed: Ref.fromURI(DANGLING_URI) },
        });
        // Added first so the pass reaches it before the healthy trigger.
        yield* Database.add(stale);
        yield* Database.add(healthy);
        yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);

        const dispatcher = yield* TriggerDispatcher;
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['feed'] });

        expect(results.map((result) => result.triggerId)).toEqual([healthy.id]);
        expect(Exit.isSuccess(results[0].result)).toBe(true);

        const registry = yield* Registry.AtomRegistry;
        const status = registry.get(dispatcher.state);
        expect(status.triggers.find((t) => t.triggerId === stale.id)?.staleReference).toBeDefined();
        expect(status.triggers.find((t) => t.triggerId === healthy.id)?.staleReference).toBeUndefined();
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a deleted feed does not fail the refresh pass that reconciles reactive sources',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(Reply);
          const stale = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: { kind: 'feed', feed: Ref.fromURI(DANGLING_URI) },
          });
          yield* Database.add(stale);
          const healthy = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('*/5 * * * *'),
          });
          yield* Database.add(healthy);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.start();
          yield* dispatcher.refreshTriggers();

          const registry = yield* Registry.AtomRegistry;
          const status = registry.get(dispatcher.state);
          // The refresh completed: the healthy trigger got its schedule, and the dispatcher is up.
          expect(status.enabled).toBe(true);
          expect(status.triggers.find((t) => t.triggerId === healthy.id)?.nextExecution).toBeInstanceOf(Date);
          expect(status.triggers.find((t) => t.triggerId === stale.id)?.staleReference).toBeDefined();

          yield* dispatcher.stop();
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.minutes(1) })),
      ),
    );

    // Regression: a source that failed to load with anything but not-found (a storage error, in the
    // field) failed every refresh, so no trigger ran again until the app restarted.
    it.effect(
      'a feed that cannot be read parks its trigger without failing the refresh',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(Reply);
          const unreadable = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: { kind: 'feed', feed: Ref.fromURI(UNREADABLE_URI) },
          });
          yield* Database.add(unreadable);
          const healthy = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('*/5 * * * *'),
          });
          yield* Database.add(healthy);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.start();
          yield* dispatcher.refreshTriggers();

          const registry = yield* Registry.AtomRegistry;
          const status = registry.get(dispatcher.state);
          expect(status.enabled).toBe(true);
          expect(status.triggers.find((t) => t.triggerId === healthy.id)?.nextExecution).toBeInstanceOf(Date);
          expect(status.triggers.find((t) => t.triggerId === unreadable.id)?.staleReference).toBeDefined();

          yield* dispatcher.stop();
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.minutes(1) })),
      ),
    );

    // Regression: the trigger query wakes on a trigger added or removed only, so a trigger enabled after the
    // dispatcher started (a pipeline deployed) waited for the next poll tick, up to a minute.
    it.effect(
      'a trigger enabled while running is scheduled without waiting for the poll tick',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: false,
            spec: Trigger.specTimer('*/5 * * * *'),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          yield* Database.flush({ indexes: true });
          yield* dispatcher.start();
          yield* dispatcher.refreshTriggers();
          // Settled first, so the query's own answer arriving is not what wakes the dispatcher below.
          yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 200)));
          const registry = yield* Registry.AtomRegistry;
          const nextExecution = () =>
            registry.get(dispatcher.state).triggers.find((status) => status.triggerId === trigger.id)?.nextExecution;
          expect(nextExecution()).toBeUndefined();

          Obj.update(trigger, (trigger) => {
            trigger.enabled = true;
          });
          // The refresh is forked from the object's change callback; real turns let it finish.
          yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 100)));
          expect(nextExecution()).toBeInstanceOf(Date);

          yield* dispatcher.stop();
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.minutes(1) })),
      ),
    );

    // Regression: at startup a trigger fired before the plugin holding its operation had registered it, and was then
    // parked until its data changed again; a subscription trigger also counted what it had failed on as processed.
    it.live.each(['feed', 'subscription'] as const)(
      'a %s trigger parked on an unregistered operation runs once the operation is registered',
      Effect.fnUntraced(
        function* (kind, { expect }) {
          const { db } = yield* Database.Service;
          const feed = yield* Database.add(Feed.make());
          yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);
          const trigger = yield* Database.add(
            Trigger.make({
              // By key, as a stored trigger holds it: a ref made from the record would carry it along.
              runnable: Ref.fromURI(Reply.meta.key),
              enabled: true,
              spec:
                kind === 'feed'
                  ? Trigger.specFeed(feed)
                  : Trigger.specSubscription(Query.select(Filter.type(Person.Person)).from(feed)),
            }),
          );
          yield* Database.flush({ indexes: true });

          const dispatcher = yield* TriggerDispatcher;
          const registry = yield* Registry.AtomRegistry;
          const settled = (done: (state: TriggerDispatcherState) => boolean) =>
            Effect.gen(function* () {
              while (!done(registry.get(dispatcher.state))) {
                yield* Effect.sleep(Duration.millis(10));
              }
            }).pipe(Effect.timeoutOption(Duration.seconds(2)), Effect.map(Option.isSome));
          const statusOf = (state: TriggerDispatcherState) =>
            state.triggers.find(({ triggerId }) => triggerId === trigger.id);

          yield* dispatcher.start();
          yield* Effect.gen(function* () {
            expect(yield* settled((state) => statusOf(state)?.staleReference !== undefined)).toBe(true);
            db.registry.add([Operation.serialize(Reply)]);
            const succeeded = yield* settled((state) =>
              state.invocations.some(({ result }) => result !== null && Exit.isSuccess(result)),
            );
            expect(succeeded).toBe(true);
            expect(statusOf(registry.get(dispatcher.state))?.staleReference).toBeUndefined();
          }).pipe(Effect.ensuring(dispatcher.stop()));
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.hours(1) })),
      ),
    );

    // Regression: a parked trigger kept its live query, so nothing tried what was waiting again until data changed.
    it.live(
      'a parked subscription trigger is tried again once its retry interval passes',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(UnhandledOp);
          yield* Database.add(Obj.make(Person.Person, { fullName: 'John Doe' }));
          yield* Database.add(
            Trigger.make({
              runnable: Ref.make(functionObj),
              enabled: true,
              spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
            }),
          );
          yield* Database.flush({ indexes: true });

          const dispatcher = yield* TriggerDispatcher;
          const registry = yield* Registry.AtomRegistry;
          yield* dispatcher.start();
          yield* Effect.gen(function* () {
            const retried = Effect.gen(function* () {
              while (registry.get(dispatcher.state).invocations.length < 3) {
                yield* Effect.sleep(Duration.millis(10));
              }
            });
            expect(yield* retried.pipe(Effect.timeoutOption(Duration.seconds(3)), Effect.map(Option.isSome))).toBe(
              true,
            );
          }).pipe(Effect.ensuring(dispatcher.stop()));
        },
        Effect.provide(
          TestLayer({
            timeControl: 'natural',
            livePollInterval: Duration.millis(50),
            staleReferenceRetryInterval: Duration.millis(100),
          }),
        ),
      ),
    );

    // Regression: with many items waiting, a pass was still failing on the missing operation when it was registered, and
    // parked its trigger after the change that should have retried it.
    it.live(
      'an operation registered while a pass is failing on it does not leave the trigger parked',
      Effect.fnUntraced(
        function* ({ expect }) {
          const { db } = yield* Database.Service;
          const feed = yield* Database.add(Feed.make());
          yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);
          yield* Database.add(
            Trigger.make({ runnable: Ref.fromURI(Reply.meta.key), enabled: true, spec: Trigger.specFeed(feed) }),
          );
          yield* Database.flush({ indexes: true });

          // Registers the operation just after the first lookup has missed it, before the pass hears of the miss.
          const getByURI = db.registry.getByURI.bind(db.registry);
          let missed = false;
          db.registry.getByURI = (uri) => {
            const found = getByURI(uri);
            if (!found && !missed && uri === Reply.meta.key) {
              missed = true;
              queueMicrotask(() => db.registry.add([Operation.serialize(Reply)]));
            }
            return found;
          };

          const dispatcher = yield* TriggerDispatcher;
          const registry = yield* Registry.AtomRegistry;
          yield* dispatcher.start();
          yield* Effect.gen(function* () {
            const succeeded = Effect.gen(function* () {
              while (
                !registry
                  .get(dispatcher.state)
                  .invocations.some(({ result }) => result !== null && Exit.isSuccess(result))
              ) {
                yield* Effect.sleep(Duration.millis(10));
              }
            });
            expect(yield* succeeded.pipe(Effect.timeoutOption(Duration.seconds(2)), Effect.map(Option.isSome))).toBe(
              true,
            );
            expect(missed).toBe(true);
          }).pipe(Effect.ensuring(dispatcher.stop()));
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.hours(1) })),
      ),
    );

    // Regression: `repeat` ended at the first failed tick and nothing restarted the dispatcher, so one
    // storage error in the field (`RangeError: Bad value`) stopped every schedule until a reload.
    it.effect(
      'a failed tick leaves the dispatcher running',
      Effect.fnUntraced(
        function* ({ expect }) {
          const dispatcher = yield* TriggerDispatcher;
          const invokeScheduledTriggers = dispatcher.invokeScheduledTriggers;
          let ticks = 0;
          dispatcher.invokeScheduledTriggers = (opts) => {
            ticks += 1;
            return ticks === 1 ? Effect.die(new RangeError('Bad value')) : invokeScheduledTriggers(opts);
          };

          yield* dispatcher.start();
          yield* TestClock.adjust(Duration.minutes(2));

          const registry = yield* Registry.AtomRegistry;
          const status = registry.get(dispatcher.state);
          expect(ticks).toBeGreaterThan(1);
          expect(status.enabled).toBe(true);
          expect(status.errors.map((error) => error.message)).toEqual(['Bad value']);

          yield* dispatcher.stop();
        },
        Effect.provide(TestLayer({ timeControl: 'natural', livePollInterval: Duration.minutes(1) })),
      ),
    );

    it.effect(
      'a schedule with no next occurrence does not fail the refresh',
      Effect.fnUntraced(function* ({ expect }) {
        const functionObj = yield* registerOperation(Reply);
        const never = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('0 0 30 2 *'), // February 30th.
        });
        yield* Database.add(never);
        const healthy = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(healthy);

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();

        const registry = yield* Registry.AtomRegistry;
        const status = registry.get(dispatcher.state);
        expect(status.triggers.find((t) => t.triggerId === healthy.id)?.nextExecution).toBeInstanceOf(Date);
        expect(status.triggers.find((t) => t.triggerId === never.id)?.nextExecution).toBeUndefined();
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'an operation with no registered handler parks the trigger instead of arming the cooldown',
      Effect.fnUntraced(
        function* ({ expect }) {
          const functionObj = yield* registerOperation(UnhandledOp);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('* * * * *'),
          });
          yield* Database.add(trigger);

          const dispatcher = yield* TriggerDispatcher;
          yield* dispatcher.refreshTriggers();
          yield* dispatcher.advanceTime(Duration.minutes(1));
          const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] });
          expect(results.length).toBe(1);
          expect(Exit.isFailure(results[0].result)).toBe(true);

          const registry = yield* Registry.AtomRegistry;
          const triggerStatus = registry.get(dispatcher.state).triggers.find((t) => t.triggerId === trigger.id);
          expect(triggerStatus?.staleReference).toBeDefined();
          expect(triggerStatus?.cooldownUntil).toBeUndefined();

          // Past the failure cooldown the trigger stays parked rather than re-running and re-throwing.
          yield* dispatcher.advanceTime(Duration.minutes(6));
          expect(yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] })).toEqual([]);

          // The park is not permanent: the probe interval elapsing lets a repaired reference resume.
          yield* dispatcher.advanceTime(Duration.minutes(16));
          expect((yield* dispatcher.invokeScheduledTriggers({ kinds: ['timer'] })).length).toBe(1);
        },
        Effect.provide(TestLayer({ failureCooldown: Duration.minutes(5) })),
      ),
    );

    it.effect.each([
      { operation: DanglingLoadOp, runs: 2, name: 'goes on to the next object when a handler loads a deleted one' },
      { operation: UnhandledOp, runs: 1, name: 'stops at the first object when its operation has no handler' },
    ])(
      'a subscription pass $name',
      Effect.fnUntraced(function* ({ operation, runs }, { expect }) {
        const functionObj = yield* registerOperation(operation);
        yield* Database.add(
          Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specSubscription(Query.select(Filter.type(Person.Person))),
          }),
        );
        yield* Database.add(Obj.make(Person.Person, { fullName: 'John Doe' }));
        yield* Database.add(Obj.make(Person.Person, { fullName: 'Jane Doe' }));
        yield* Database.flush({ indexes: true });

        const dispatcher = yield* TriggerDispatcher;
        yield* dispatcher.refreshTriggers();
        const results = yield* dispatcher.invokeScheduledTriggers({ kinds: ['subscription'] });
        expect(results.map(({ result }) => Exit.isFailure(result))).toEqual(Array(runs).fill(true));
      }, Effect.provide(TestLayer())),
    );

    it.effect(
      'a deleted operation object parks the trigger',
      Effect.fnUntraced(function* ({ expect }) {
        const trigger = Trigger.make({
          runnable: Ref.fromURI(DANGLING_URI),
          enabled: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);

        const dispatcher = yield* TriggerDispatcher;
        const { result } = yield* dispatcher.invokeTrigger({ trigger, event: { data: {} } });
        expect(Exit.isFailure(result)).toBe(true);

        const registry = yield* Registry.AtomRegistry;
        const triggerStatus = registry.get(dispatcher.state).triggers.find((t) => t.triggerId === trigger.id);
        expect(triggerStatus?.staleReference).toBeDefined();
        expect(triggerStatus?.cooldownUntil).toBeUndefined();
      }, Effect.provide(TestLayer())),
    );
  });
});
