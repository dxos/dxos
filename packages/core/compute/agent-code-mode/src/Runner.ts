//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import type * as Layer from 'effect/Layer';

import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import type { Database } from '@dxos/echo';
import { log } from '@dxos/log';
import { type ContentBlock } from '@dxos/types';

import { EffectDialect } from './dialect-effect.ts';
import { PlainDialect } from './dialect-plain.ts';
import type { Dialect, LookupOperation, SandboxOperation } from './Dialect.ts';
import { DEFAULT_MAX_OUTPUT, makePrinter } from './printer.ts';
import type * as Sandbox from './Sandbox.ts';
import * as SandboxDocumentation from './SandboxDocumentation.ts';
import type { ServiceCall } from './service-calls.ts';

/** The dialects code mode serves, keyed by the name a `ScriptRunner.Request` names them by. */
export const DIALECTS: Partial<Record<Operation.ScriptDialect, Dialect>> = {
  plain: PlainDialect,
  effect: EffectDialect,
};

/**
 * What one evaluation did: the operations its code ran, in order. A failed evaluation still lists the ones that ran
 * before the failure, since what they did (a message sent, an object written) happened all the same.
 */
export type Evaluation = {
  /** The `eval` call this evaluation answered, when it ran as one. */
  readonly toolCallId?: string;
  /** What the model said the program does, where its `eval` call gave a title. */
  readonly title?: string;
  readonly code: string;
  readonly invocations: readonly ContentBlock.Invocation[];
  /** The calls its code made to services through the broker, in order, where its runner recorded them. */
  readonly services?: readonly ServiceCall[];
};

/** What binds a runner to a workspace: where code runs, what it runs against, and its budget. */
export type Options = {
  /**
   * Where the code is evaluated. `Sandbox.inProcess` is the cheapest and is not a boundary;
   * `WorkerSandbox` runs it on a thread it can terminate, and `WorkerdSandbox` contains it.
   */
  readonly sandbox: Sandbox.Sandbox;
  /** Services the code runs against: the database it reads and writes, and `Operation.invoke`'s handler. */
  readonly runtime: Context.Context<Database.Service | Operation.Service>;
  readonly operations: readonly SandboxOperation[];
  /** See `BindingsContext.lookupOperation`; a worker sandbox asks it over `Sandbox.lookupOperation`. */
  readonly lookupOperation?: LookupOperation;
  /** Dialects this runner serves; defaults to {@link DIALECTS}. */
  readonly dialects?: Partial<Record<Operation.ScriptDialect, Dialect>>;
  /** Keys of the skills the conversation has bound; see `BindingsContext.skills`. */
  readonly skills?: readonly string[];
  /** Reads `skills` again, for a search after the code itself enabled one; absent where they cannot change. */
  readonly enabledSkills?: Effect.Effect<readonly string[]>;
  readonly maxOutput?: number;
  readonly timeout?: Duration.Input;
  /**
   * Told, when an evaluation ends (failed or not), which operations its code ran: a run answers with the code's value
   * and what it printed, so this is how a turn records what a call actually did.
   */
  readonly onEvaluated?: (evaluation: Evaluation) => void;
  /** The `eval` call this runner answers, reported back through {@link onEvaluated}. */
  readonly toolCallId?: string;
};

/**
 * A {@link ScriptRunner.ScriptRunner} over code mode's dialects and sandboxes.
 *
 * This is the seam between the two: a script's dialect names which of code mode's languages its body
 * is written in, and everything the body is written AGAINST — the database, the skills' operations —
 * is the runner's, because a request is serializable and a workspace is not.
 */
export const make = (options: Options): ScriptRunner.ScriptRunner => {
  const dialects = options.dialects ?? DIALECTS;
  return {
    run: Effect.fnUntraced(function* (request, runtime) {
      const { code, dialect } = yield* ScriptRunner.resolveSource(request.source);
      const resolved = dialects[dialect];
      if (resolved === undefined) {
        return yield* Effect.fail(
          new Operation.ScriptError({
            message: `Code mode does not serve dialect "${dialect}"; it serves ${Object.keys(dialects).join(', ')}.`,
            context: { dialect },
          }),
        );
      }

      const writer = yield* ScriptRunner.printWriter(runtime);
      // Written as the code prints rather than gathered for the answer, so a caller watching the run reads its
      // output while it runs, and a sandbox on another thread keeps the order it forwarded the prints in.
      const emit = (print: Trace.ScriptPrint) => writer.write(Trace.ScriptPrint, print);
      const printer = makePrinter(request.maxOutput ?? options.maxOutput ?? DEFAULT_MAX_OUTPUT, emit);
      const timeout: Duration.Input | undefined = request.timeoutMs ?? options.timeout;
      const invocations: ContentBlock.Invocation[] = [];
      // Recorded on both paths an operation is reached by: the plain dialect calls `SandboxOperation.invoke` (the tool
      // path, whose handlers hold their own services), while the Effect dialect and the worker sandbox call
      // `Operation.invoke`, which resolves `Operation.Service` from the runtime handed to the sandbox.
      const recorder = makeRecorder(invocations);
      // The script's own process over the backend's defaults, so an operation the code invokes
      // and a process it spawns belong to that process rather than to whoever asked for the script.
      const services = runtime === undefined ? options.runtime : Context.merge(options.runtime, runtime.context);
      return yield* options.sandbox
        .evaluate({
          code: resolved.wrap(code),
          // `input` is bound beside the dialect's own names so a script operation's input reaches its
          // body. In-process only: an out-of-process sandbox is sent the dialect's NAME and builds its
          // bindings on the far side, so a wrapped dialect does not cross — see `WorkerSandbox`.
          dialect: {
            ...resolved,
            bindings: (context) => ({ ...resolved.bindings(context), input: request.input }),
          },
          context: {
            runtime: Context.add(
              services,
              Operation.Service,
              recordingService(Context.get(services, Operation.Service), recorder),
            ),
            operations: recordInvocations(options.operations, recorder),
            ...(options.lookupOperation !== undefined ? { lookupOperation: options.lookupOperation } : {}),
            ...(options.skills !== undefined ? { skills: options.skills } : {}),
            // Over the services as they are: what a lookup runs is not an operation the code invoked.
            documentation: Effect.succeed(
              SandboxDocumentation.fromServices(
                services,
                options.enabledSkills ?? Effect.succeed(options.skills ?? []),
              ),
            ),
            print: printer.print,
            attach: emit,
          },
          ...(timeout !== undefined ? { timeout } : {}),
        })
        .pipe(
          Effect.ensuring(
            Effect.sync(() => options.onEvaluated?.({ toolCallId: options.toolCallId, code, invocations })),
          ),
          Effect.mapError(({ message }) => {
            log.info('code-mode evaluation failed', { dialect, message });
            return new Operation.ScriptFailure({ message });
          }),
        );
    }),
  };
};

/** Records each operation call into one evaluation's list: its key, and the first line of its failure if it failed. */
type Recorder = {
  /** Records the call `effect` makes once it settles. */
  readonly effect: (operationKey: string) => <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  /** Records a call that reported its outcome as `invokePromise` does. */
  readonly outcome: (operationKey: string, outcome: { readonly error?: Error }) => void;
};

/** Which operations ran, not what they returned: serializing every output (a query's) would cost each call. */
const makeRecorder = (invocations: ContentBlock.Invocation[]): Recorder => {
  // The first line names the failure; the rest is a trace no reader of the history needs.
  const record = (operationKey: string, error?: string) =>
    invocations.push(error === undefined ? { operationKey } : { operationKey, error: error.split('\n')[0] });
  return {
    effect: (operationKey) => (effect) =>
      effect.pipe(
        Effect.tap(() => Effect.sync(() => record(operationKey))),
        Effect.tapCause((cause) => Effect.sync(() => record(operationKey, Cause.pretty(cause)))),
      ),
    outcome: (operationKey, { error }) => record(operationKey, error?.message),
  };
};

/**
 * The operations, each recording its calls as it runs. Only an operation-backed call is recorded: an MCP tool has no
 * key a reader of the history could match.
 */
const recordInvocations = (operations: readonly SandboxOperation[], recorder: Recorder): SandboxOperation[] =>
  operations.map((operation) => {
    const operationKey = operation.definition && String(operation.definition.meta.key);
    return operationKey === undefined
      ? operation
      : { ...operation, invoke: (input: unknown) => operation.invoke(input).pipe(recorder.effect(operationKey)) };
  });

/**
 * `service`, recording each operation invoked through it. Both of its invoking methods are wrapped, and each call is
 * recorded once: the original `invokePromise` runs through the original service, not through the `invoke` here.
 */
const recordingService = (service: Operation.OperationService, recorder: Recorder): Operation.OperationService => ({
  // Delegated by name rather than spread, which would miss a method a class-based service holds on its prototype.
  schedule: (op, ...args) => service.schedule(op, ...args),
  invoke: (op, ...args) => service.invoke(op, ...args).pipe(recorder.effect(String(op.meta.key))),
  invokePromise: (op, ...args) =>
    service.invokePromise(op, ...args).then((outcome) => {
      recorder.outcome(String(op.meta.key), outcome);
      return outcome;
    }),
});

/** Installs a code-mode runner as the runtime's script backend. */
export const layer = (options: Options): Layer.Layer<ScriptRunner.Service> => ScriptRunner.layer(make(options));
