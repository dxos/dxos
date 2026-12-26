//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { ExampleHandlers, Reply } from '@dxos/compute/testing';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import type * as TriggerEvent from '@dxos/compute/TriggerEvent';
import { Annotation, Database, DXN, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { invariant } from '@dxos/invariant';
import { Person } from '@dxos/types';

import * as ProcessManager from './ProcessManager.ts';
import * as RemoteTriggerManager from './RemoteTriggerManager.ts';
import { credentialsLayerConfig } from './services/credentials.ts';
import * as TriggerManager from './TriggerManager.ts';
import { TriggerDispatcher } from './triggers/trigger-dispatcher.ts';
import { TriggerStateStore } from './triggers/trigger-state-store.ts';
import * as Verifier from './Verifier.ts';

/**
 * Environment providing the {@link TriggerManagerLayer}'s dependencies
 * ({@link TriggerDispatcher}, {@link Database.Service}, {@link Registry.AtomRegistry}).
 * The monitor itself is built per-test via {@link withMonitor} so that its initial
 * state derivation observes triggers seeded by the test body.
 */
const TestLayer = (
  options: {
    timeControl?: 'natural' | 'manual';
    startingTime?: Date;
    /** Stands in for `EdgeTriggerManager`; defaults to the local-only no-op. */
    remote?: Layer.Layer<RemoteTriggerManager.Service, never, Registry.AtomRegistry>;
  } = {},
) =>
  Layer.empty.pipe(
    Layer.provideMerge(
      TriggerDispatcher.layer({
        timeControl: options.timeControl ?? 'manual',
        startingTime: options.startingTime ?? new Date('2025-09-05T15:01:00.000Z'),
      }),
    ),
    Layer.provide(TriggerStateStore.layerMemory),
    Layer.provideMerge(options.remote ?? RemoteTriggerManager.layerNoop),
    Layer.provideMerge(AiService.notAvailable),
    Layer.provideMerge(credentialsLayerConfig([])),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(ServiceBroker.layerRequirements(Database.Service)),
    Layer.provideMerge(
      TestDatabaseLayer({
        types: [Operation.PersistentOperation, Trigger.Trigger, Person.Person],
      }),
    ),
    Layer.provideMerge(KeyValueStore.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(OperationHandlerSet.merge(ExampleHandlers, TestHandlers))),
    Layer.provideMerge(Registry.layer),
    Layer.provideMerge(Trace.layerNoop),
  );

const RUN_TWICE_MARKER = 'Run twice';

/** Asks to run again until it has left its marker in the space, then succeeds. */
const RunTwice = Operation.make({
  meta: { key: DXN.make('com.example.operation.triggerManager.runTwice'), name: 'Run twice' },
  input: Schema.Any,
  output: Schema.Void,
  services: [Database.Service],
});

const TestHandlers = OperationHandlerSet.make(
  RunTwice.pipe(
    Operation.withHandler(
      Effect.fn(function* () {
        const people = yield* Database.query(Filter.type(Person.Person)).run;
        if (people.some((person) => person.fullName === RUN_TWICE_MARKER)) {
          return;
        }
        yield* Database.add(Obj.make(Person.Person, { fullName: RUN_TWICE_MARKER }));
        return yield* Operation.runAgain();
      }),
    ),
  ),
);

/**
 * Stands in for `EdgeTriggerManager` (in `@dxos/edge-compute`, which cannot be imported here without a
 * dependency cycle), recording what the monitor routes to EDGE instead of POSTing it. Made per test, so each
 * test reads only its own records.
 */
const recordingRemoteManager = () => {
  const invocations: string[] = [];
  const resets: string[] = [];
  const layer: Layer.Layer<RemoteTriggerManager.Service, never, Registry.AtomRegistry> = Layer.effect(
    RemoteTriggerManager.Service,
    Effect.gen(function* () {
      const registry = yield* Registry.AtomRegistry;
      const triggers = Atom.make<readonly Trigger.State[]>([]);
      registry.mount(triggers);
      return {
        triggers,
        invokeTrigger: ({ trigger }) => Effect.sync(() => void invocations.push(trigger.id)),
        resetTrigger: ({ trigger }) => Effect.sync(() => void resets.push(trigger.id)),
      } satisfies RemoteTriggerManager.Manager;
    }),
  );
  return { invocations, resets, layer };
};

/**
 * Store an operation definition in the in-process registry so a trigger's runnable ref resolves.
 */
const registerOperation = (operation: Operation.Definition.Any) =>
  Effect.gen(function* () {
    const record = Operation.serialize(operation);
    const { db } = yield* Database.Service;
    db.registry.add([record]);
    return record;
  });

/**
 * Build the {@link Trigger.ManagerService} on top of the already-provided dependencies and
 * run `body` with it. Building here (rather than in the top-level layer) means the monitor's initial
 * synchronous state derivation observes whatever triggers the test body seeded beforehand. A no-op
 * subscription keeps the derived atom mounted so writes are retained for `registry.get` reads.
 */
const withMonitor = <A, E, R>(body: (monitor: Trigger.Manager) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const monitor = yield* Trigger.ManagerService;
    const registry = yield* Registry.AtomRegistry;
    yield* Effect.acquireRelease(
      Effect.sync(() => registry.subscribe(monitor.triggers, () => {})),
      (unsubscribe) => Effect.sync(unsubscribe),
    );
    return yield* body(monitor);
  }).pipe(Effect.provide(TriggerManager.layer), Effect.scoped);

describe('TriggerManager', () => {
  it.effect(
    'reports enabled local triggers with their cron schedule',
    Effect.fnUntraced(function* ({ expect }) {
      const functionObj = yield* registerOperation(Reply);
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: true,
        spec: Trigger.specTimer('*/5 * * * *'),
      });
      yield* Database.add(trigger);

      // Populate the dispatcher's runtime state (cron schedule) before deriving monitor state.
      const dispatcher = yield* TriggerDispatcher;
      yield* dispatcher.refreshTriggers();

      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.sync(() => {
          const states = registry.get(monitor.triggers);
          expect(states.length).toBe(1);
          const [state] = states;
          expect(state.trigger.target?.id).toBe(trigger.id);
          expect(state.environment).toBe('local');
          expect(state.nextExecution).toBeInstanceOf(Date);
          expect(state.cooldownUntil).toBeUndefined();
          expect(state.retry).toBeUndefined();
          expect(state.lastResult).toBeNull();
        }),
      );
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'omits disabled triggers',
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

      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.sync(() => {
          const states = registry.get(monitor.triggers);
          expect(states.length).toBe(1);
          expect(states[0].trigger.target?.id).toBe(enabledTrigger.id);
        }),
      );
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'reports remote triggers as running on the edge',
    Effect.fnUntraced(function* ({ expect }) {
      const functionObj = yield* registerOperation(Reply);
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: true,
        remote: true,
        spec: Trigger.specTimer('*/5 * * * *'),
      });
      yield* Database.add(trigger);

      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.sync(() => {
          const states = registry.get(monitor.triggers);
          expect(states.length).toBe(1);
          const [state] = states;
          expect(state.trigger.target?.id).toBe(trigger.id);
          expect(state.environment).toBe('edge');
        }),
      );
    }, Effect.provide(TestLayer())),
  );

  it.effect(
    'localDispatcherEnabled reflects the dispatcher running state',
    Effect.fnUntraced(
      function* ({ expect }) {
        const dispatcher = yield* TriggerDispatcher;
        yield* withMonitor((monitor) =>
          Effect.gen(function* () {
            expect(monitor.localDispatcherEnabled).toBe(false);

            yield* dispatcher.start();
            expect(monitor.localDispatcherEnabled).toBe(true);

            yield* dispatcher.stop();
            expect(monitor.localDispatcherEnabled).toBe(false);
          }),
        );
      },
      Effect.provide(TestLayer({ timeControl: 'natural' })),
    ),
  );

  it.effect(
    'invokeTrigger delegates to the dispatcher',
    Effect.fnUntraced(function* ({ expect }) {
      const functionObj = yield* registerOperation(Reply);
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: true,
        spec: Trigger.specDirect(),
      });
      yield* Database.add(trigger);

      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          yield* monitor.invokeTrigger({
            trigger,
            event: { data: { tick: 7 } } satisfies TriggerEvent.DirectEvent,
          });

          // The monitor forwards to `dispatcher.invokeTrigger`, so the dispatcher records the
          // invocation and publishes its result as the trigger's runtime status `lastResult`.
          const dispatcherState = registry.get(dispatcher.state);
          expect(dispatcherState.invocations.some((entry) => entry.trigger.id === trigger.id)).toBe(true);
          const status = dispatcherState.triggers.find((entry) => entry.triggerId === trigger.id);
          invariant(status?.lastResult, 'expected the invocation to publish a last result');
          expect(Exit.isSuccess(status.lastResult)).toBe(true);
          expect(status.lastResult).toEqual(Exit.succeed({ data: { tick: 7 } }));
        }),
      );
    }, Effect.provide(TestLayer())),
  );

  it.effect('invokeTrigger sends a remote trigger to the remote manager, not the local dispatcher', ({ expect }) => {
    const recorder = recordingRemoteManager();
    return Effect.gen(function* () {
      const functionObj = yield* registerOperation(Reply);
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: true,
        remote: true,
        spec: Trigger.specDirect(),
      });
      yield* Database.add(trigger);

      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          yield* monitor.invokeTrigger({
            trigger,
            event: { data: { tick: 7 } } satisfies TriggerEvent.DirectEvent,
          });

          // `EdgeTriggerManager` implements this seam as a `forceRunCronTrigger` POST, so reaching it
          // is what sends the run to EDGE; the local dispatcher must not have run the operation.
          expect(recorder.invocations).toEqual([trigger.id]);
          expect(registry.get(dispatcher.state).invocations).toEqual([]);
        }),
      );
    }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
  });

  it.effect(
    'invokeTrigger refuses a process with operations withheld, whose limits a run would not have',
    ({ expect }) => {
      const recorder = recordingRemoteManager();
      return Effect.gen(function* () {
        const functionObj = yield* registerOperation(Reply);
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          remote: true,
          spec: Trigger.specDirect(),
        });
        yield* Database.add(trigger);
        yield* withMonitor((monitor) =>
          Effect.gen(function* () {
            const exit = yield* monitor
              .invokeTrigger({ trigger, event: { data: {} } satisfies TriggerEvent.DirectEvent })
              .pipe(
                Effect.provideService(Verifier.Admission, { isRestricted: () => true, admit: () => Effect.void }),
                Effect.exit,
              );
            expect(Exit.hasDies(exit)).toBe(true);
            expect(recorder.invocations).toEqual([]);
          }),
        );
      }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
    },
  );

  it.effect('invokeTrigger refuses a disabled trigger without dispatching it', ({ expect }) => {
    const recorder = recordingRemoteManager();
    return Effect.gen(function* () {
      const functionObj = yield* registerOperation(Reply);
      const local = Trigger.make({ runnable: Ref.make(functionObj), enabled: false, spec: Trigger.specDirect() });
      const remote = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: false,
        remote: true,
        spec: Trigger.specDirect(),
      });
      yield* Database.add(local);
      yield* Database.add(remote);

      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          for (const trigger of [local, remote]) {
            const error = yield* Effect.flip(monitor.invokeTrigger({ trigger, event: { data: {} } }));
            expect(error).toBeInstanceOf(Trigger.TriggerDisabledError);
          }

          expect(recorder.invocations).toEqual([]);
          expect(registry.get(dispatcher.state).invocations).toEqual([]);
        }),
      );
    }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
  });

  it.effect('resetTrigger rewinds a local feed trigger to the start of its feed', ({ expect }) => {
    const recorder = recordingRemoteManager();
    return Effect.gen(function* () {
      const functionObj = yield* registerOperation(Reply);
      const feed = yield* Database.add(Feed.make({ name: 'source' }));
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: true,
        spec: Trigger.specFeed(feed),
      });
      yield* Database.add(trigger);
      Obj.update(trigger, (trigger) => {
        Annotation.set(trigger, Feed.CursorAnnotation, Feed.Cursor.make('7'));
      });

      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          yield* monitor.resetTrigger({ trigger });
          expect(Annotation.get(trigger, Feed.CursorAnnotation).pipe(Option.getOrUndefined)).toBe(Feed.START);
          expect(recorder.resets).toEqual([]);
        }),
      );
    }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
  });

  it.effect('runPending runs a switched-off feed trigger on its next batch and moves its cursor', ({ expect }) => {
    const recorder = recordingRemoteManager();
    return Effect.gen(function* () {
      const functionObj = yield* registerOperation(Reply);
      const feed = yield* Database.add(Feed.make({ name: 'source' }));
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: false,
        spec: Trigger.specFeed(feed),
      });
      yield* Database.add(trigger);
      yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);

      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          yield* monitor.runPending({ trigger });
          expect(registry.get(dispatcher.state).invocations).toHaveLength(1);
          expect(Option.isSome(Annotation.get(trigger, Feed.CursorAnnotation))).toBe(true);

          // The cursor is past the only item, so a second run finds nothing to hand over.
          yield* monitor.runPending({ trigger });
          expect(registry.get(dispatcher.state).invocations).toHaveLength(1);
          expect(recorder.invocations).toEqual([]);
        }),
      );
    }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
  });

  it.effect('runPending succeeds when a batch asks to run again and the continuation completes', ({ expect }) =>
    Effect.gen(function* () {
      const functionObj = yield* registerOperation(RunTwice);
      const feed = yield* Database.add(Feed.make({ name: 'source' }));
      const trigger = Trigger.make({
        runnable: Ref.make(functionObj),
        enabled: false,
        remote: true,
        spec: Trigger.specFeed(feed),
      });
      yield* Database.add(trigger);
      yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);

      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) => monitor.runPending({ trigger }));
      expect(registry.get(dispatcher.state).invocations).toHaveLength(2);
    }).pipe(Effect.provide(TestLayer())),
  );

  it.effect(
    'runPending runs a switched-off remote feed trigger here, and leaves an enabled one to EDGE',
    ({ expect }) => {
      const recorder = recordingRemoteManager();
      return Effect.gen(function* () {
        const functionObj = yield* registerOperation(Reply);
        const feed = yield* Database.add(Feed.make({ name: 'source' }));
        const trigger = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: false,
          remote: true,
          spec: Trigger.specFeed(feed),
        });
        yield* Database.add(trigger);
        yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'John Doe' })]);

        const dispatcher = yield* TriggerDispatcher;
        const registry = yield* Registry.AtomRegistry;
        yield* withMonitor((monitor) =>
          Effect.gen(function* () {
            yield* monitor.runPending({ trigger });
            expect(registry.get(dispatcher.state).invocations).toHaveLength(1);

            yield* Feed.append(feed, [Obj.make(Person.Person, { fullName: 'Jane Doe' })]);
            Obj.update(trigger, (trigger) => {
              trigger.enabled = true;
            });
            yield* monitor.runPending({ trigger });
            expect(registry.get(dispatcher.state).invocations).toHaveLength(1);
            expect(recorder.invocations).toEqual([]);
          }),
        );
      }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
    },
  );

  it.effect(
    'resetTrigger sends a remote feed trigger to the remote manager and refuses a non-feed trigger',
    ({ expect }) => {
      const recorder = recordingRemoteManager();
      return Effect.gen(function* () {
        const functionObj = yield* registerOperation(Reply);
        const feed = yield* Database.add(Feed.make({ name: 'source' }));
        const remote = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          remote: true,
          spec: Trigger.specFeed(feed),
        });
        const timer = Trigger.make({
          runnable: Ref.make(functionObj),
          enabled: true,
          remote: true,
          spec: Trigger.specTimer('*/5 * * * *'),
        });
        yield* Database.add(remote);
        yield* Database.add(timer);

        yield* withMonitor((monitor) =>
          Effect.gen(function* () {
            yield* monitor.resetTrigger({ trigger: remote });
            const error = yield* Effect.flip(monitor.resetTrigger({ trigger: timer }));
            expect(error).toBeInstanceOf(Trigger.TriggerNotResettableError);
            expect(recorder.resets).toEqual([remote.id]);
          }),
        );
      }).pipe(Effect.provide(TestLayer({ remote: recorder.layer })));
    },
  );

  it.effect(
    'reactively re-derives state when the dispatcher changes',
    Effect.fnUntraced(function* ({ expect }) {
      const dispatcher = yield* TriggerDispatcher;
      const registry = yield* Registry.AtomRegistry;
      yield* withMonitor((monitor) =>
        Effect.gen(function* () {
          // No triggers seeded before the monitor was built: the initial derivation is empty.
          expect(registry.get(monitor.triggers).length).toBe(0);

          // Seed a trigger, then poke the dispatcher so its state changes and the monitor
          // subscription re-derives. The re-derivation runs asynchronously, so poll for it.
          const functionObj = yield* registerOperation(Reply);
          const trigger = Trigger.make({
            runnable: Ref.make(functionObj),
            enabled: true,
            spec: Trigger.specTimer('*/5 * * * *'),
          });
          yield* Database.add(trigger);
          yield* dispatcher.refreshTriggers();

          // The subscription re-derives on the default runtime via `Effect.runPromise`, so subscribe
          // to the atom itself and wait for the derivation to land, rather than guessing how long it
          // takes. `it.effect` installs a `TestClock`, so `Effect.sleep` would never advance here.
          yield* Effect.callback<void>((resume) => {
            // `{ immediate: true }` can invoke this callback synchronously, before `subscribe`
            // returns — reading `unsubscribe` there would hit the temporal dead zone, and a
            // synchronous `resume` skips Effect's returned-finalizer path entirely (it only runs
            // on interruption), so an immediate match unsubscribes directly instead of relying on it.
            let unsubscribe: (() => void) | undefined;
            let matchedBeforeSubscribeReturned = false;
            unsubscribe = registry.subscribe(
              monitor.triggers,
              (states) => {
                if (states.length > 0) {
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
          }).pipe(Effect.timeout(Duration.seconds(3)));

          const states = registry.get(monitor.triggers);
          expect(states.length).toBe(1);
          expect(states[0].trigger.target?.id).toBe(trigger.id);
          expect(states[0].environment).toBe('local');
        }),
      );
    }, Effect.provide(TestLayer())),
  );
});
