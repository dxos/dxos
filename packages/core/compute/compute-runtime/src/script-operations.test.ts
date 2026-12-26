//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';
import { expect } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Script from '@dxos/compute/Script';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { DXN, Ref } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import { Permission, Principal, Requirement } from '@dxos/permission';

import * as OperationProcess from './OperationProcess.ts';
import * as ProcessManager from './ProcessManager.ts';
import * as ProcessOperationInvoker from './ProcessOperationInvoker.ts';
import * as RemoteProcessManager from './RemoteProcessManager.ts';
import * as RemoteTraceMonitor from './RemoteTraceMonitor.ts';
import * as ScriptRunner from './ScriptRunner.ts';
import * as UnifiedProcessManager from './UnifiedProcessManager.ts';
import * as Verifier from './Verifier.ts';

const KEY = DXN.make('com.example.operation.script');

const Greet = Operation.makeScript({
  meta: { key: KEY, name: 'Greet' },
  source: Operation.inlineScript("print('hello')", { dialect: Operation.ScriptDialects.Effect }),
});

const NESTED_KEY = DXN.make('com.example.operation.fromScript');

/**
 * Runs inside a script's process and answers with the keys of the live process tree as it sees them.
 * Read from inside, because a finished process leaves the tree: whether the script's own process is
 * there is only observable while the nested call is still running.
 */
const FromScript = Operation.make({
  meta: { key: NESTED_KEY, name: 'FromScript' },
  input: Schema.Void,
  output: Schema.String,
  services: [Process.ManagerService],
}).pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const manager = yield* Process.ManagerService;
      const tree = yield* manager.processTree;
      return tree.map((process) => process.key).join(',');
    }),
  ),
);

/**
 * A backend that echoes the snippet rather than evaluating it, which keeps these assertions about how a
 * runtime runs a script operation rather than about any one sandbox. Made per test, with the requests
 * it was handed, so no test reads another's.
 */
const makeEchoRunner = () => {
  const requests: ScriptRunner.Request[] = [];
  const runner: ScriptRunner.ScriptRunner = {
    run: (request) =>
      Effect.sync(() => {
        requests.push(request);
        return Operation.isInlineScript(request.source) ? `${request.source.dialect}:${request.source.code}` : 'object';
      }),
  };
  return { runner, requests };
};

/**
 * A backend whose script delegates work of its own, which is what the handed-over process is for: the
 * nested call runs with the script's own invoker, so it is a child of the script's process.
 */
const delegatingRunner: ScriptRunner.ScriptRunner = {
  run: (_request, runtime) =>
    runtime === undefined
      ? Effect.die('a script runtime was not handed over')
      : Operation.invoke(FromScript).pipe(Effect.provide(runtime.context), Effect.orDie),
};

/** Answers with the input it was handed, as the handler saw it. */
const Optional = Operation.make({
  meta: { key: DXN.make('com.example.operation.optional'), name: 'Optional' },
  input: Schema.Struct({ sender: Schema.optional(Schema.String) }),
  output: Schema.String,
});

/** Two ways for a process to run a script: through the invoker, and by spawning the script itself. */
const InvokeScript = Operation.make({
  meta: { key: DXN.make('com.example.operation.invokeScript'), name: 'Invoke script' },
  input: Schema.Void,
  output: Schema.Void,
});

const SpawnScript = Operation.make({
  meta: { key: DXN.make('com.example.operation.spawnScript'), name: 'Spawn script' },
  input: Schema.Void,
  output: Schema.Void,
  services: [Process.ManagerService],
});

const failingRunner: ScriptRunner.ScriptRunner = {
  run: () => Effect.fail(new Operation.ScriptError({ message: 'no backend here' })),
};

/** The runtime under test, parameterized by the backend each test runs scripts with. */
const testLayer = (
  runner: ScriptRunner.ScriptRunner,
  traceSink: Layer.Layer<Trace.TraceSink> = Trace.layerNoop,
  services: ServiceBroker.ServiceBroker = ServiceBroker.empty,
) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(
      Layer.effect(
        ServiceBroker.ServiceBroker,
        Effect.map(ServiceBroker.fromRequirements(ScriptRunner.Service), (broker) =>
          ServiceBroker.compose(broker, services),
        ),
      ),
    ),
    // The backend is a layer the runtime depends on; no caller names it.
    Layer.provide(ScriptRunner.layer(runner)),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(
      OperationHandlerSet.provide(
        OperationHandlerSet.make(
          FromScript,
          InvokeScript.pipe(
            Operation.withHandler(() => Operation.invoke(Greet, undefined, { on: 'local' }).pipe(Effect.asVoid)),
          ),
          SpawnScript.pipe(
            Operation.withHandler(() =>
              Process.spawn(Greet, {}).pipe(Effect.flatMap(Process.awaitOutput), Effect.asVoid),
            ),
          ),
          Optional.pipe(Operation.withHandler((input) => Effect.succeed(JSON.stringify(input)))),
        ),
      ),
    ),
    Layer.provideMerge(Registry.layer),
    Layer.provide(traceSink),
  );

/** A durable trace sink: it keeps the events of every message it is handed but the ephemeral ones. */
const makeCapturingSink = () => {
  const events: Trace.Event[] = [];
  const layer = Layer.succeed(Trace.TraceSink, {
    write: (message) => {
      if (!message.isEphemeral) {
        events.push(...message.events);
      }
    },
  });
  return { layer, events };
};

/** A backend whose script prints `lines`, then answers with `value` or fails with `failure`. */
const printingRunner = (
  lines: readonly string[],
  outcome: { readonly value?: unknown; readonly failure?: string } = {},
): ScriptRunner.ScriptRunner => ({
  run: Effect.fnUntraced(function* (_request, runtime) {
    const writer = yield* ScriptRunner.printWriter(runtime);
    for (const text of lines) {
      writer.write(Trace.ScriptPrint, { _tag: 'text', text });
    }
    return outcome.failure === undefined
      ? outcome.value
      : yield* Effect.fail(new Operation.ScriptFailure({ message: outcome.failure }));
  }),
});

/** The text of each `Trace.ScriptPrint` among `events`. */
const printedText = (events: readonly Trace.FlatEvent[]): string[] =>
  events.flatMap((event) =>
    Trace.isOfType(Trace.ScriptPrint, event) && event.data._tag === 'text' ? [event.data.text] : [],
  );

describe('operation input', () => {
  it.effect('an operation whose fields are all optional is handed the empty object when invoked with none', () =>
    Effect.gen(function* () {
      // As the trigger dispatcher and a manual routine run hold it: a definition of no static input type.
      expect(yield* Operation.invoke(Operation.toDefinition(Optional), undefined)).toBe('{}');
    }).pipe(Effect.provide(testLayer(makeEchoRunner().runner))),
  );
});

describe('script operations', () => {
  it.effect('a client invokes one like any other operation', () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      const result = yield* Operation.invoke(Greet, { name: 'world' }, { on: 'local' });
      expect(result).toBe("effect:print('hello')");
      // The operation's own source and input reach the backend, so the same request would run in
      // another runtime unchanged.
      expect(echo.requests).toHaveLength(1);
      expect(echo.requests[0]?.source).toEqual(Greet.source);
      expect(echo.requests[0]?.input).toEqual({ name: 'world' });
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('a Script object is an operation: invoking it runs the object as a script', () => {
    const echo = makeEchoRunner();
    const script = Script.make({ name: 'Count', source: "print('counted')" });
    return Effect.gen(function* () {
      const result = yield* Operation.invoke(script, { name: 'world' }, { on: 'local' });
      expect(result).toBe('object');
      const [request] = echo.requests;
      expect(request && Operation.isScriptRef(request.source) && request.source.script.uri).toBe(Ref.make(script).uri);
      expect(request?.input).toEqual({ name: 'world' });
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect(
    'a Script object a trigger or routine runs is bounded by the script-object timeout, not the default',
    () => {
      const echo = makeEchoRunner();
      const script = Script.make({ name: 'Pipeline', source: "print('paged')" });
      return Effect.gen(function* () {
        // The trigger dispatcher and Run routine both hand the runtime the object's definition.
        yield* Operation.invoke(Operation.toDefinition(script), undefined, { on: 'local' });
        expect(echo.requests[0]?.timeoutMs).toBe(Operation.SCRIPT_OBJECT_TIMEOUT);
      }).pipe(Effect.provide(testLayer(echo.runner)));
    },
  );

  it.effect("the run is a process in the manager's own tree, under the operation's key", () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      const manager = yield* Process.ManagerService;
      const tree = yield* manager.processTree;
      expect(tree.some((process) => process.key === DXN.getName(KEY))).toBe(true);
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('the manager spawns a script operation as it is — no wrapper, the ordinary spawn', () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      const handle = yield* Process.spawn(Greet, { name: 'spawned' });
      expect(yield* Process.awaitOutput(handle)).toBe("effect:print('hello')");
      expect(handle.key).toBe(DXN.getName(KEY));
      expect(echo.requests[0]?.input).toEqual({ name: 'spawned' });
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('a process with operations withheld runs no script, invoked or spawned', () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      for (const withhold of [['destructive'], []] as const) {
        const authority: Process.Authority = {
          principal: Principal.process('process://test/restricted'),
          grants: [],
          withhold,
        };
        for (const op of [InvokeScript, SpawnScript]) {
          const handle = yield* Process.spawn(OperationProcess.make(op), undefined, { authority });
          const exit = yield* Process.awaitOutput(handle).pipe(Effect.exit);
          expect(Exit.isSuccess(exit)).toBe(withhold.length === 0);
        }
        expect(echo.requests).toHaveLength(withhold.length === 0 ? 2 : 0);
      }
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('a script can invoke operations from inside its process', () =>
    Effect.gen(function* () {
      const keys = String(yield* Operation.invoke(Greet, undefined, { on: 'local' })).split(',');
      // Seen from inside the nested call: the script's own process is still live, so the work was
      // delegated from within it — a script spawns work the way a handler does, with the script's
      // process as the parent and its guard in scope.
      expect(keys).toContain(DXN.getName(KEY));
      expect(keys).toContain(DXN.getName(NESTED_KEY));
    }).pipe(Effect.provide(testLayer(delegatingRunner))),
  );

  it.effect('a runtime with no backend for the script fails the call rather than answering', () =>
    Effect.gen(function* () {
      const exit = yield* Operation.invoke(Greet, undefined, { on: 'local' }).pipe(Effect.exit);
      expect(exit._tag).toBe('Failure');
    }).pipe(Effect.provide(testLayer(failingRunner))),
  );

  it.effect('a script that declares requirements is refused before it runs when the caller holds no authority', () => {
    const echo = makeEchoRunner();
    const Exec = Greet.pipe(
      Operation.requires(
        Requirement.make(Permission.define({ command: '/sandbox/exec', name: 'Run sandbox commands' })),
      ),
    );
    return Effect.gen(function* () {
      const exit = yield* Operation.invoke(Exec, undefined, { on: 'local' }).pipe(Effect.exit);
      expect(exit._tag).toBe('Failure');
      expect(echo.requests).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('an edge invocation needs an operation host, and says so when there is none', () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      const exit = yield* Operation.invoke(Greet, undefined, { on: 'edge', spaceId: SpaceId.random() }).pipe(
        Effect.exit,
      );
      expect(exit._tag).toBe('Failure');
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });
});

describe('script value', () => {
  const Sum = Operation.makeScript({
    meta: { key: KEY, name: 'Sum' },
    source: Operation.inlineScript('return 1 + 2', { dialect: Operation.ScriptDialects.Effect }),
    output: Schema.Number,
  });

  it.effect('a script that declares its output answers with its value, typed', () =>
    Effect.gen(function* () {
      const sum: number = yield* Operation.invoke(Sum, undefined, { on: 'local' });
      expect(sum).toBe(3);
    }).pipe(Effect.provide(testLayer(printingRunner([], { value: 3 })))),
  );

  it.effect('a value the declared output does not admit fails the run', () => {
    const trace = makeCapturingSink();
    return Effect.gen(function* () {
      const exit = yield* Operation.invoke(Sum, undefined, { on: 'local' }).pipe(Effect.exit);
      expect(exit._tag).toBe('Failure');
      const end = trace.events.find((event) => Trace.isOfType(Trace.OperationEnd, event));
      expect(end?.data).toMatchObject({ outcome: 'failure', errorCode: 'ScriptFailure' });
    }).pipe(Effect.provide(testLayer(printingRunner([], { value: 'three' }), trace.layer)));
  });

  it.effect('a caller hands the scripts it spawns a backend of its own, over the one the runtime installs', () => {
    const echo = makeEchoRunner();
    return Effect.gen(function* () {
      const handle = yield* Process.spawn(Greet, undefined).pipe(
        ScriptRunner.withRunner(printingRunner([], { value: 'from the caller' })),
      );
      expect(yield* Process.awaitOutput(handle)).toBe('from the caller');
      expect(echo.requests).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });
});

describe('script failure', () => {
  it.effect("a failed script fails its process with the script's own error", () => {
    const trace = makeCapturingSink();
    return Effect.gen(function* () {
      const handle = yield* Process.spawn(Greet, undefined);
      const exit = yield* Process.awaitOutput(handle).pipe(Effect.exit);
      expect(handle.status.state).toBe(Process.State.FAILED);
      const defect = Exit.isFailure(exit) ? exit.cause.reasons.find(Cause.isDieReason)?.defect : undefined;
      expect(Operation.ScriptFailure.is(defect) && defect.message).toBe('sender is undefined');
      // The failed operation ends like any other, so a routine's run history reads it without the output.
      const end = trace.events.find((event) => Trace.isOfType(Trace.OperationEnd, event));
      expect(end?.data).toMatchObject({
        outcome: 'failure',
        error: 'sender is undefined',
        errorCode: 'ScriptFailure',
      });
    }).pipe(Effect.provide(testLayer(printingRunner(['entered'], { failure: 'sender is undefined' }), trace.layer)));
  });
});

describe('script prints', () => {
  it.effect('reach the caller as events of the script process, in order, with its value', () => {
    // More lines than a process keeps for a late subscriber, so this holds only if every line is delivered live.
    const lines = Array.from({ length: 100 }, (_, index) => `line ${index}`);
    return Effect.gen(function* () {
      const manager = yield* Process.ManagerService;
      const handle = yield* manager.spawn(Greet);
      const { output, events } = yield* Process.awaitOutputWithEvents(handle, {
        work: handle.submitInput(undefined),
        eventTypes: [Trace.ScriptPrint],
      });
      expect(output).toEqual(Exit.succeed('done'));
      expect(printedText(events)).toEqual(lines);
    }).pipe(Effect.provide(testLayer(printingRunner(lines, { value: 'done' }))));
  });

  it.effect('a failed script keeps what it printed before it failed', () =>
    Effect.gen(function* () {
      const manager = yield* Process.ManagerService;
      const handle = yield* manager.spawn(Greet);
      const { output, events } = yield* Process.awaitOutputWithEvents(handle, {
        work: handle.submitInput(undefined),
        eventTypes: [Trace.ScriptPrint],
      });
      expect(Exit.isFailure(output)).toBe(true);
      expect(printedText(events)).toEqual(['step 1', 'step 2']);
    }).pipe(Effect.provide(testLayer(printingRunner(['step 1', 'step 2'], { failure: 'boom' })))),
  );

  it.effect('are not persisted: a run leaves only its start and end in the trace', () => {
    const trace = makeCapturingSink();
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      expect(trace.events.map((event) => event.type)).toEqual([Trace.OperationStart.key, Trace.OperationEnd.key]);
    }).pipe(Effect.provide(testLayer(printingRunner(['step 1', 'step 2']), trace.layer)));
  });
});

/** A service no operation wraps, which a script reaches only through its process's broker. */
const Greeter = Context.Service<{ readonly greet: (name: string) => string }>('com.example/Greeter');

/** Serves {@link Greeter}, recording the resolution context each request was answered under. */
const makeGreeterBroker = () => {
  const contexts: ServiceBroker.ResolutionContext[] = [];
  const broker = ServiceBroker.succeed(Greeter, (context) =>
    Effect.sync(() => {
      contexts.push(context);
      return { greet: (name: string) => `hello ${name}` };
    }),
  );
  return { broker, contexts };
};

/** A backend whose script resolves {@link Greeter} through the broker its process hands it. */
const brokerRunner = (
  resolve: Effect.Effect<Context.Service.Shape<typeof Greeter>, unknown, ServiceBroker.ServiceBroker | Scope.Scope>,
): ScriptRunner.ScriptRunner => ({
  run: (_request, runtime) =>
    runtime === undefined
      ? Effect.die('a script runtime was not handed over')
      : resolve.pipe(
          Effect.map((greeter) => greeter.greet('script')),
          Effect.scoped,
          Effect.provide(runtime.context),
          Effect.orDie,
        ),
});

describe('service broker in a script', () => {
  it.effect('a script resolves a service no operation exposes, by its tag', () => {
    const greeter = makeGreeterBroker();
    return Effect.gen(function* () {
      expect(yield* Operation.invoke(Greet, undefined, { on: 'local' })).toBe('hello script');
      expect(greeter.contexts).toHaveLength(1);
      expect(greeter.contexts[0]?.process).toBeDefined();
    }).pipe(Effect.provide(testLayer(brokerRunner(ServiceBroker.get(Greeter)), Trace.layerNoop, greeter.broker)));
  });

  it.effect("the broker answers under the script's own process, whatever context the script names", () => {
    const greeter = makeGreeterBroker();
    const forged = { process: Process.ID.make('forged') };
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      expect(greeter.contexts[0]?.process).toBeDefined();
      expect(greeter.contexts[0]?.process).not.toBe(forged.process);
    }).pipe(
      Effect.provide(testLayer(brokerRunner(ServiceBroker.resolve(Greeter, forged)), Trace.layerNoop, greeter.broker)),
    );
  });
});
