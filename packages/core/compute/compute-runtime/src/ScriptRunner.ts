//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import type * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import type * as Process from '@dxos/compute/Process';
import * as Script from '@dxos/compute/Script';
import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Annotation, Database, Obj, Ref } from '@dxos/echo';

/**
 * What a script's body may reach: the operation invoker, the process manager, the service broker and
 * the trace of the process the script is running as.
 *
 * The running script's own, not the caller's, which is what makes a script's calls and the processes
 * it spawns belong to the script's process — a script delegates work the way a handler does — and
 * what it prints an event of that process, which is where its caller reads it.
 */
export type Requirements =
  | Operation.Service
  | Process.ManagerService
  | ServiceBroker.ServiceBroker
  | Trace.TraceService;

/**
 * The process a script is running as, as its backend sees it.
 *
 * Passed rather than required, so a backend that evaluates code against the workspace can hand the
 * script its own process (`program.pipe(Effect.provide(runtime.context))`) while one that answers
 * through its own host — an MCP server, a remote isolate — declares `run(request)` alone and stays
 * requirement-free.
 */
export interface Runtime {
  readonly context: Context.Context<Requirements>;
}

/**
 * Runs scripts for a runtime.
 *
 * Not a client-facing API: a caller invokes a script operation like any other operation, and the
 * runtime it runs on reaches for this. Several backends implement it — in-process evaluation, a
 * worker thread that can be terminated, a workerd isolate that contains the code — which is why the
 * runtime takes it as a dependency rather than embedding one.
 */
export interface ScriptRunner {
  /**
   * Runs one script and answers with its value.
   *
   * What the script prints is not part of the answer: each print is written as a `Trace.ScriptPrint`
   * event to {@link printWriter}, in order and before the run answers — a backend that evaluates out
   * of process forwards the prints over its own channel to keep both. A script that fails fails the
   * run with `Operation.ScriptFailure`; `Operation.ScriptError` is a script that could not be run.
   */
  readonly run: (
    request: Request,
    runtime?: Runtime,
  ) => Effect.Effect<unknown, Operation.ScriptFailure | Operation.ScriptError>;
}

/**
 * Where a run writes what its script prints: the trace of the process it runs as, or, for a run that
 * is no process, the trace service its caller provided around `run`; nowhere when there is neither.
 */
export const printWriter = (runtime?: Runtime): Effect.Effect<Trace.Writer> =>
  runtime !== undefined
    ? Effect.succeed(Context.get(runtime.context, Trace.TraceService))
    : Effect.map(
        Effect.serviceOption(Trace.TraceService),
        Option.getOrElse(() => Trace.noopWriter),
      );

/** How a run that was no process ended, and what its script printed. */
export type Collected = {
  readonly exit: Exit.Exit<unknown, Operation.ScriptFailure | Operation.ScriptError>;
  readonly prints: readonly Trace.ScriptPrint[];
};

/**
 * Runs `request` as no process, for a caller that answers through its own host (an MCP server, a
 * command line): how the run ended, with the prints a process's caller would read off its trace.
 */
export const runCollecting = Effect.fnUntraced(function* (
  runner: ScriptRunner,
  request: Request,
): Effect.fn.Return<Collected> {
  const prints: Trace.ScriptPrint[] = [];
  const isPrint = Schema.is(Trace.ScriptPrint.schema);
  const writer: Trace.Writer = {
    write: (eventType, payload) => {
      if (eventType.key === Trace.ScriptPrint.key && isPrint(payload)) {
        prints.push(payload);
      }
    },
  };
  const exit = yield* runner.run(request).pipe(Effect.provideService(Trace.TraceService, writer), Effect.exit);
  return { exit, prints };
});

/**
 * The backend the calling fiber hands the scripts it spawns, over the runtime's own {@link Service}.
 *
 * A reference rather than a spawn option because such a backend closes over the caller's workspace
 * (a code-mode turn's sandbox and the operations its conversation bound), which neither a script
 * definition nor `Process.SpawnOptions` can carry.
 */
export const Override: Context.Reference<Option.Option<ScriptRunner>> = Context.Reference<Option.Option<ScriptRunner>>(
  '@dxos/compute/ScriptRunner/Override',
  { defaultValue: () => Option.none() },
);

/** Runs the scripts `effect` spawns on `runner` (see {@link Override}). */
export const withRunner =
  (runner: ScriptRunner) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.provideService(effect, Override, Option.some(runner));

/**
 * One run, as a runtime's script backend receives it.
 *
 * Every field but the source is a scalar, so the same request runs in this process, on a worker, or
 * on EDGE without being rebuilt (its schema is {@link Request}). What a request cannot carry
 * is the workspace: the bindings the code runs against are the backend's, built wherever it lives.
 */
export type Request = {
  readonly source: Operation.ScriptSource;
  /**
   * Input handed to the script, bound under `input` by a backend whose dialect can carry it. A
   * backend that evaluates out of process builds its bindings on the far side and may not, so a
   * script that must have its input should read it from the database instead.
   */
  readonly input?: unknown;
  /** Space the script's calls default to; absent runs against the backend's own default. */
  readonly spaceId?: string;
  /** Wall-clock bound on the run, in milliseconds. */
  readonly timeoutMs?: number;
  /** Characters of text the script may print before the rest is cut. */
  readonly maxOutput?: number;
  /** Skill tokens the caller already holds, which the script's `invoke` presents for it. */
  readonly skillTokens?: readonly string[];
};

/** The request that runs `operation` on `input`. */
export const request = (
  operation: Operation.ScriptDefinition.Any,
  input?: unknown,
  options?: Omit<Request, 'source' | 'input' | 'timeoutMs'>,
): Request => ({
  ...options,
  source: operation.source,
  ...(input !== undefined ? { input } : {}),
  ...(operation.timeout !== undefined ? { timeoutMs: operation.timeout } : {}),
});

/**
 * The script backend a runtime runs script operations with.
 *
 * Lives with the runtime because only a runtime uses it — a dependency of the process manager, not of a
 * caller: a client invokes a script operation like any other
 * operation (`Operation.invoke(script, input, { on })`) and never names this. It is a service so a
 * deployment chooses where scripts execute — in process, on a worker thread, in a contained isolate —
 * by providing a different layer to the process manager.
 */
export class Service extends Context.Service<Service, ScriptRunner>()('@dxos/compute/ScriptRunner') {}

/** Installs `runner` as the runtime's script backend. */
export const layer = (runner: ScriptRunner): Layer.Layer<Service> => Layer.succeed(Service, runner);

/**
 * Routes each request to the backend registered for its dialect, failing a dialect none claims.
 *
 * Dialect-keyed rather than one backend per deployment because the dialects differ in what their
 * bindings are, not in where they run: a runtime serving code mode's two dialects needs both, in the
 * same place.
 */
export const byDialect = (runners: Partial<Record<Operation.ScriptDialect, ScriptRunner>>): ScriptRunner => ({
  run: (request, runtime) =>
    Effect.suspend(() => {
      const dialect = Operation.scriptDialectOf(request.source);
      const runner = runners[dialect];
      return runner === undefined
        ? Effect.fail(
            new Operation.ScriptError({
              message: `No backend for dialect "${dialect}"; this runtime serves ${Object.keys(runners).join(', ') || 'none'}.`,
              context: { dialect },
            }),
          )
        : runner.run(request, runtime);
    }),
});

//
// Script data, as a runtime handles it.
//
// The schemas live here rather than beside the kind in `Operation`, because a source's schema needs
// the `Script` object type, whose module reaches the whole `@dxos/schema` barrel: a runtime that runs
// scripts pays for that, and an app's boot path — which loads `Operation` — does not.
//

/** Schema of a snippet source (`Operation.InlineScript`). */
export const InlineSource = Schema.Struct({
  _tag: Schema.Literal('inline'),
  code: Schema.String,
  dialect: Operation.ScriptDialect,
});

/** Schema of a source pointing at a `Script` object (`Operation.ScriptRef`). */
export const ObjectSource = Schema.Struct({
  _tag: Schema.Literal('object'),
  script: Ref.Ref(Script.Script),
});

/** Schema of `Operation.ScriptSource`. */
export const Source = Schema.Union([InlineSource, ObjectSource]);

/** Schema of {@link Request}. */
export const Request = Schema.Struct({
  source: Source,
  input: Schema.optional(Schema.Unknown),
  spaceId: Schema.optional(Schema.String),
  timeoutMs: Schema.optional(Schema.Number),
  maxOutput: Schema.optional(Schema.Number),
  skillTokens: Schema.optional(Schema.Array(Schema.String)),
});

/**
 * The code a source holds: a snippet's own body, or the text of the `Script` object it points at.
 *
 * An object source is two ref loads — the script, then its text — so resolving one needs the database
 * those refs were read from; a snippet needs nothing, which is why a backend in another runtime can
 * be handed one whole.
 */
export const resolveSource = Effect.fnUntraced(function* (
  source: Operation.ScriptSource,
): Effect.fn.Return<{ readonly code: string; readonly dialect: Operation.ScriptDialect }, Operation.ScriptError> {
  if (Operation.isInlineScript(source)) {
    return { code: source.code, dialect: source.dialect };
  }
  const target = yield* Database.load(source.script).pipe(
    Effect.mapError((error) => new Operation.ScriptError({ message: `Script object did not load: ${String(error)}` })),
  );
  if (!Obj.instanceOf(Script.Script, target)) {
    return yield* Effect.fail(
      new Operation.ScriptError({
        message: `A script source must point at a Script object: ${Obj.getTypename(target)}`,
      }),
    );
  }
  const text = yield* Database.load(target.source).pipe(
    Effect.mapError((error) => new Operation.ScriptError({ message: `Script source did not load: ${String(error)}` })),
  );
  return { code: text.content, dialect: Operation.ScriptDialects.TypeScript };
});

/**
 * Annotation carrying a script operation's inline snippet on its persisted record.
 *
 * An annotation rather than a field on `Operation.PersistentOperation`: that schema is rendered into
 * agent prompts field by field, so a new field there changes what every agent reads about every
 * operation record — a cost only script operations should carry.
 */
export const InlineScriptAnnotation = Annotation.make({
  id: 'org.dxos.operation.script.inline',
  schema: InlineSource,
});

/**
 * Serializes a script operation to its registry record: a snippet rides as the
 * {@link InlineScriptAnnotation}, an object source in the record's own `source` ref.
 */
export const serialize = (
  operation: Operation.ScriptDefinition.Any,
  options?: Obj.MakeOptions,
): Operation.PersistentOperation => {
  const annotations = { ...(operation.meta.annotations ?? {}) };
  if (Operation.isInlineScript(operation.source)) {
    Annotation.setDictionary(annotations, InlineScriptAnnotation, operation.source);
  }
  const record = Operation.serialize(
    Operation.make({
      input: operation.input,
      output: operation.output,
      meta: { ...operation.meta, annotations },
      services: [],
    }),
    options,
  );
  const { source } = operation;
  if (Operation.isScriptRef(source)) {
    Obj.update(record, (record) => {
      record.source = source.script;
    });
  }
  return record;
};

/**
 * Reads a script operation back from its registry record, or undefined when the record holds no
 * script — a record of a compiled operation is not a malformed script, so it is not an error.
 */
export const deserialize = (record: Operation.PersistentOperation): Operation.ScriptDefinition.Any | undefined => {
  const definition = Operation.deserialize(record);
  const inline = Option.getOrUndefined(Annotation.get(record, InlineScriptAnnotation));
  // The record's `source` is a ref to any object (it predates script operations), so the typed ref is
  // rebuilt from its URI rather than reinterpreted; {@link resolveSource} is what reports a target
  // that turns out not to be a script.
  const source: Operation.ScriptSource | undefined =
    inline ?? (record.source !== undefined ? Operation.scriptRef(Ref.fromURI(record.source.uri)) : undefined);
  if (source === undefined) {
    return undefined;
  }
  return Operation.makeScript({
    meta: definition.meta,
    input: definition.input,
    output: definition.output,
    source,
  });
};
