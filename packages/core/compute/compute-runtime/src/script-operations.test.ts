//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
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
import { Permission, Requirement } from '@dxos/permission';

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
  const requests: Operation.ScriptRequest[] = [];
  const runner: Operation.ScriptRunner = {
    run: (request) =>
      Effect.sync(() => {
        requests.push(request);
        return Operation.isInlineScript(request.source)
          ? { output: `${request.source.dialect}:${request.source.code}` }
          : { output: 'object' };
      }),
  };
  return { runner, requests };
};

/**
 * A backend whose script delegates work of its own, which is what the handed-over process is for: the
 * nested call runs with the script's own invoker, so it is a child of the script's process.
 */
const delegatingRunner: Operation.ScriptRunner = {
  run: (_request, runtime) =>
    runtime === undefined
      ? Effect.die('a script runtime was not handed over')
      : Effect.gen(function* () {
          const output = yield* Operation.invoke(FromScript);
          return { output };
        }).pipe(Effect.provide(runtime.context), Effect.orDie),
};

/** Answers with the input it was handed, as the handler saw it. */
const Optional = Operation.make({
  meta: { key: DXN.make('com.example.operation.optional'), name: 'Optional' },
  input: Schema.Struct({ sender: Schema.optional(Schema.String) }),
  output: Schema.String,
});

const failingRunner: Operation.ScriptRunner = {
  run: () => Effect.fail(new Operation.ScriptError({ message: 'no backend here' })),
};

/** The runtime under test, parameterized by the backend each test runs scripts with. */
const testLayer = (
  runner: Operation.ScriptRunner,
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
          Optional.pipe(Operation.withHandler((input) => Effect.succeed(JSON.stringify(input)))),
        ),
      ),
    ),
    Layer.provideMerge(Registry.layer),
    Layer.provide(traceSink),
  );

/** A trace sink that keeps every message it is handed, flattened to its events. */
const makeCapturingSink = () => {
  const events: Trace.Event[] = [];
  const layer = Layer.succeed(Trace.TraceSink, { write: (message) => events.push(...message.events) });
  return { layer, events };
};

/** A backend that answers with the given result whatever it is asked to run. */
const answeringRunner = (result: Operation.ScriptResult): Operation.ScriptRunner => ({
  run: () => Effect.succeed(result),
});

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
      expect(result.output).toBe("effect:print('hello')");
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
      expect(result).toEqual({ output: 'object' });
      const [request] = echo.requests;
      expect(request && Operation.isScriptRef(request.source) && request.source.script.uri).toBe(Ref.make(script).uri);
      expect(request?.input).toEqual({ name: 'world' });
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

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
      const result: Operation.ScriptResult = yield* Process.awaitOutput(handle);
      expect(result.output).toBe("effect:print('hello')");
      expect(handle.key).toBe(DXN.getName(KEY));
      expect(echo.requests[0]?.input).toEqual({ name: 'spawned' });
    }).pipe(Effect.provide(testLayer(echo.runner)));
  });

  it.effect('a script can invoke operations from inside its process', () =>
    Effect.gen(function* () {
      const result = yield* Operation.invoke(Greet, undefined, { on: 'local' });
      // Seen from inside the nested call: the script's own process is still live, so the work was
      // delegated from within it — a script spawns work the way a handler does, with the script's
      // process as the parent and its guard in scope.
      expect(result.output.split(',')).toContain(DXN.getName(KEY));
      expect(result.output.split(',')).toContain(DXN.getName(NESTED_KEY));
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

describe('script output in the trace', () => {
  it.effect('a run writes what the script printed, just before it ends', () => {
    const trace = makeCapturingSink();
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      const types = trace.events.map((event) => event.type);
      expect(types).toEqual([Trace.OperationStart.key, Trace.ScriptOutput.key, Trace.OperationEnd.key]);
      const output = trace.events.find((event) => Trace.isOfType(Trace.ScriptOutput, event));
      expect(output?.data).toEqual({ key: String(KEY), output: 'step 1\nstep 2' });
    }).pipe(Effect.provide(testLayer(answeringRunner({ output: 'step 1\nstep 2' }), trace.layer)));
  });

  it.effect("a script's own failure keeps both its output and its error in the trace", () => {
    const trace = makeCapturingSink();
    const result = { output: "entered\nError: Cannot read properties of undefined (reading 'sender')", error: 'boom' };
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      const output = trace.events.find((event) => Trace.isOfType(Trace.ScriptOutput, event));
      const end = trace.events.find((event) => Trace.isOfType(Trace.OperationEnd, event));
      expect(output?.data).toMatchObject({ output: result.output });
      expect(end?.data).toMatchObject({ outcome: 'failure', error: 'boom' });
    }).pipe(Effect.provide(testLayer(answeringRunner(result), trace.layer)));
  });

  it.effect('long output keeps its end, where a run fails, and says how much was dropped', () => {
    const trace = makeCapturingSink();
    const output = `${'x'.repeat(Trace.SCRIPT_OUTPUT_MAX)}\nError: last words`;
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      const event = trace.events.find((event) => Trace.isOfType(Trace.ScriptOutput, event));
      const data = event && Trace.isOfType(Trace.ScriptOutput, event) ? event.data : undefined;
      expect(data?.output).toHaveLength(Trace.SCRIPT_OUTPUT_MAX);
      expect(data?.output.endsWith('Error: last words')).toBe(true);
      expect(data?.truncated).toBe(output.length - Trace.SCRIPT_OUTPUT_MAX);
    }).pipe(Effect.provide(testLayer(answeringRunner({ output }), trace.layer)));
  });

  it.effect('a run that printed nothing writes no output event', () => {
    const trace = makeCapturingSink();
    return Effect.gen(function* () {
      yield* Operation.invoke(Greet, undefined, { on: 'local' });
      expect(trace.events.some((event) => Trace.isOfType(Trace.ScriptOutput, event))).toBe(false);
    }).pipe(Effect.provide(testLayer(answeringRunner({ output: '' }), trace.layer)));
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
): Operation.ScriptRunner => ({
  run: (_request, runtime) =>
    runtime === undefined
      ? Effect.die('a script runtime was not handed over')
      : resolve.pipe(
          Effect.map((greeter) => ({ output: greeter.greet('script') })),
          Effect.scoped,
          Effect.provide(runtime.context),
          Effect.orDie,
        ),
});

describe('service broker in a script', () => {
  it.effect('a script resolves a service no operation exposes, by its tag', () => {
    const greeter = makeGreeterBroker();
    return Effect.gen(function* () {
      const result = yield* Operation.invoke(Greet, undefined, { on: 'local' });
      expect(result.output).toBe('hello script');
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
