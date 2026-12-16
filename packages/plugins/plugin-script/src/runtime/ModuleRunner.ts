//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as EffectConsole from 'effect/Console';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import type { build as esbuildBuild } from 'esbuild-wasm';

import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Operation from '@dxos/compute/Operation';
import type * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import * as Echo from '@dxos/echo';
import {
  dxnExternalImportPlugin,
  dxnImportValue,
  findDxnImport,
  parseDxnImportSpecifier,
} from '@dxos/edge-compute/bundler';
import { BaseError } from '@dxos/errors';
import { Source, Stage } from '@dxos/pipeline';

import { formatValue } from './format.ts';

/** Loads one module a script may import, by its specifier. */
export type ModuleLoader = () => Promise<unknown>;

/** Turns a TypeScript module into a CommonJS body whose imports are `require(specifier)` calls. */
export type Transpile = (source: string) => Promise<string>;

/**
 * A {@link Transpile} over esbuild's `build`, with every import left external.
 * Lowering `import()` makes a dynamic import a `require` too, so it loads from the module table like a static one;
 * a `dxn:` import keeps its `type` attribute by being rewritten to a `dxn-import:<kind>:<dxn>` specifier.
 */
export const makeTranspile =
  (build: typeof esbuildBuild): Transpile =>
  async (source) => {
    const result = await build({
      stdin: { contents: source, loader: 'ts', sourcefile: 'script.ts' },
      bundle: true,
      write: false,
      format: 'cjs',
      target: 'es2022',
      platform: 'neutral',
      logLevel: 'silent',
      supported: { 'dynamic-import': false },
      plugins: [dxnExternalImportPlugin()],
    });
    return result.outputFiles[0].text;
  };

export type Options = {
  /** The only modules a script can import, keyed by specifier; an import of anything else fails the script. */
  readonly modules: Readonly<Record<string, ModuleLoader>>;
  readonly transpile: Transpile;
  /** The space the script reads and writes: resolves an object source and serves `Database.Service` to the handler. */
  readonly context: Context.Context<Echo.Database.Service>;
  /**
   * The operations a script may resolve by key with `Database.resolve('dxn:<key>')`: the set its process invokes
   * against. An operation is code beside its handler, not an object the space holds, so the database cannot resolve it.
   */
  readonly operations?: OperationHandlerSet.OperationHandlerSet;
  /**
   * Bound on one run when the request sets none. It ends a run that is waiting (on the database, an operation, a
   * timer), not one that never yields: the script runs on this thread, so a synchronous loop blocks until it returns.
   */
  readonly timeout?: Duration.Input;
};

/** The dialects this runner serves: a module whose default export is an operation with a handler. */
export const DIALECTS: readonly Operation.ScriptDialect[] = [
  Operation.ScriptDialects.TypeScript,
  Operation.ScriptDialects.JavaScript,
];

const DEFAULT_TIMEOUT: Duration.Input = '60 seconds';

/**
 * A stage's counts for whoever spawned the run to read off its process, as it reads the script's prints:
 * `Trace.PipelineStage` is durable, and a process hands its live subscribers ephemeral events only.
 */
export const StageReport = Trace.EventType('script.pipelineStage', {
  schema: Trace.PipelineStage.schema,
  isEphemeral: true,
});

/** What a script's handler runs against: the space's database, and the invoker and process manager of its own process. */
type HandlerServices = Echo.Database.Service | ScriptRunner.Requirements;

/**
 * A {@link ScriptRunner.ScriptRunner} for the operation-module dialect: the script is a whole module that
 * defines an operation with `Operation.make` and `export default`s it with its handler attached.
 *
 * The module runs in this process against the host's own copies of the modules it imports, so the
 * `Operation`, `Schema` and `Effect` the script builds with are the ones the runtime reads — a script
 * cannot bring its own. That is also why it is not a sandbox: it is the user's code in the user's app.
 */
export const make = (options: Options): ScriptRunner.ScriptRunner => ({
  run: Effect.fnUntraced(function* (request, runtime) {
    const { code, dialect } = yield* ScriptRunner.resolveSource(request.source).pipe(Effect.provide(options.context));
    if (!DIALECTS.includes(dialect)) {
      return yield* Effect.fail(
        new Operation.ScriptError({
          message: `This runner serves modules (${DIALECTS.join(', ')}), not dialect "${dialect}".`,
          context: { dialect },
        }),
      );
    }

    if (runtime === undefined) {
      return yield* Effect.fail(
        new Operation.ScriptError({
          message: 'A script module runs only as a process, which hands it its operation service.',
        }),
      );
    }

    const writer = yield* ScriptRunner.printWriter(runtime);
    const print = (...values: unknown[]) =>
      writer.write(Trace.ScriptPrint, { _tag: 'text', text: values.map(formatValue).join(' ') });
    // One console for both the module's \`console\` and Effect's \`Console\`, so either reaches the output.
    const scriptConsole: Console = { ...console, log: print, info: print, warn: print, error: print, debug: print };
    const context = Context.merge(options.context, runtime.context);
    const timeout = request.timeoutMs ?? options.timeout ?? DEFAULT_TIMEOUT;

    // Each stage of a `@dxos/pipeline` the script runs writes its own counts to the run's trace.
    const trace = yield* Effect.serviceOption(Trace.TraceService);
    const reportStage = (metric: Stage.Metric) =>
      Effect.sync(() => writer.write(StageReport, metric)).pipe(
        Effect.andThen(
          Option.isSome(trace)
            ? Trace.write(Trace.PipelineStage, metric).pipe(Effect.provideService(Trace.TraceService, trace.value))
            : Effect.void,
        ),
      );
    // And each item's progress through them, which a pipeline's page shows as a card per item.
    const reportItem = Option.isSome(trace)
      ? (event: Stage.ItemEvent) =>
          Trace.write(Trace.PipelineItem, event).pipe(Effect.provideService(Trace.TraceService, trace.value))
      : undefined;
    // And how far the run moved its routine's Cursor, which a pipeline's page counts from.
    const reportRange = Option.isSome(trace)
      ? (range: Source.Range) =>
          Trace.write(Trace.PipelineSource, range).pipe(Effect.provideService(Trace.TraceService, trace.value))
      : undefined;

    const exit = yield* runModule(code, request.input, options, scriptConsole).pipe(
      Effect.provideService(EffectConsole.Console, scriptConsole),
      Effect.provideService(Stage.Reporter, reportStage),
      Effect.provideService(Stage.ItemReporter, reportItem),
      Effect.provideService(Source.Reporter, reportRange),
      Effect.provide(context),
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () =>
          Effect.fail(
            new ModuleError({ message: `Timed out after ${Duration.format(Duration.fromInputUnsafe(timeout))}.` }),
          ),
      }),
      Effect.exit,
    );

    if (Exit.isSuccess(exit)) {
      return exit.value;
    }
    if (Cause.hasInterruptsOnly(exit.cause)) {
      return yield* Effect.interrupt;
    }
    // In the script's own words, whatever it failed or died with: the person who wrote it reads the message.
    return yield* Effect.fail(new Operation.ScriptFailure({ message: errorMessage(exit.cause) }));
  }),
});

/** Why the script itself could not run: it did not compile, imported something unavailable, or exported no handler. */
export class ModuleError extends BaseError.extend('ModuleError', 'Script module could not run') {}

/** Specifiers the transpiled body requires; esbuild emits each import as one `require("…")` call. */
export const requiredModules = (body: string): string[] => [
  ...new Set([...body.matchAll(/(?<![\w$.])require\((["'])([^"']+)\1\)/g)].map((match) => match[2])),
];

const runModule = Effect.fnUntraced(function* (
  code: string,
  input: unknown,
  options: Options,
  scriptConsole: Console,
): Effect.fn.Return<unknown, unknown, HandlerServices> {
  const body = yield* Effect.tryPromise({
    try: () => options.transpile(code),
    catch: (error) => new ModuleError({ message: `The script did not compile: ${errorText(error)}` }),
  });

  const specifiers = requiredModules(body);
  const unavailable = specifiers.filter(
    (specifier) => options.modules[specifier] === undefined && parseDxnImportSpecifier(specifier) === undefined,
  );
  if (unavailable.length > 0) {
    return yield* Effect.fail(
      new ModuleError({
        message: `Scripts cannot import ${unavailable.map((name) => `'${name}'`).join(', ')}. Available: ${Object.keys(options.modules).join(', ')}.`,
      }),
    );
  }

  const loaded = new Map<string, unknown>();
  for (const specifier of specifiers) {
    const request = parseDxnImportSpecifier(specifier);
    if (request !== undefined) {
      const found = yield* findDxnImport(request);
      if (found === undefined) {
        return yield* Effect.fail(new ModuleError({ message: `No ${request.kind} found for "${request.dxn}".` }));
      }
      loaded.set(specifier, { __esModule: true, default: dxnImportValue(found) });
      continue;
    }

    const module = yield* Effect.tryPromise({
      try: () => options.modules[specifier](),
      catch: (error) => new ModuleError({ message: `Module '${specifier}' did not load: ${errorText(error)}` }),
    });
    loaded.set(
      specifier,
      specifier === '@dxos/echo' && options.operations ? withOperations(options.operations) : module,
    );
  }

  const exported = yield* Effect.try({
    try: () => evaluate(body, (specifier) => loaded.get(specifier), scriptConsole),
    catch: (error) => new ModuleError({ message: `The script threw while loading: ${errorText(error)}` }),
  });
  if (!Operation.isOperationWithHandler(exported)) {
    return yield* Effect.fail(
      new ModuleError({
        message: 'A script must `export default` an operation with its handler (`Operation.withHandler`).',
      }),
    );
  }

  // A positional call (a sheet's `=FX("USD", "EUR")`) passes its arguments as an array: only the module knows its
  // input's fields, so it binds them here. An array never decodes as a struct, so no other call reads differently.
  const given = (Array.isArray(input) && Operation.positionalInput(exported.input, input)) || input;
  const decode = Schema.decodeUnknownEffect(exported.input);
  // A trigger passes its input as stored, with live refs (a pipeline's `cursor`), which only the type side admits.
  const accept = Schema.decodeUnknownEffect(Schema.toType(exported.input));
  // "Run once" passes no input, which a struct of optional fields reads as `{}`.
  const decoded = yield* decode(given).pipe(
    Effect.catch((error) =>
      given === undefined ? decode({}) : accept(given).pipe(Effect.catch(() => Effect.fail(error))),
    ),
    Effect.mapError((error) => new ModuleError({ message: `Invalid input: ${errorText(error)}` })),
  );
  // The services the script declares beyond those its process already supplies come from the process's broker, as an
  // operation's do: without them a service it reads optionally is silently absent.
  const program: Effect.Effect<unknown, unknown, HandlerServices> = Effect.scoped(
    Effect.gen(function* () {
      const supplied = yield* Effect.context<never>();
      const declared = (exported.services ?? []).filter((tag) => Option.isNone(Context.getOption(supplied, tag)));
      const services = yield* ServiceBroker.resolveAll(declared, {});
      return yield* Source.withRange(
        decoded,
        Effect.suspend(() => exported.handler(decoded)),
      ).pipe(Effect.provide(services));
    }),
  );
  const output = yield* program;
  return yield* Schema.encodeUnknownEffect(exported.output)(output).pipe(
    Effect.mapError((error) => new ModuleError({ message: `Invalid output: ${errorText(error)}` })),
  );
});

/** `@dxos/echo` whose `Database.resolve` answers an operation key from `operations` before asking the database. */
const withOperations = (operations: OperationHandlerSet.OperationHandlerSet) => {
  const resolve = (ref: Parameters<typeof Echo.Database.resolve>[0], schema?: Echo.Type.AnyEntity) =>
    Effect.gen(function* () {
      const operation =
        typeof ref === 'string' && schema === undefined
          ? yield* Effect.promise(() => operations.getHandlerFor(ref))
          : undefined;
      if (operation !== undefined) {
        return operation;
      }
      return yield* schema === undefined ? Echo.Database.resolve(ref) : Echo.Database.resolve(ref, schema);
    });
  return { ...Echo, Database: { ...Echo.Database, resolve } };
};

/** Runs a CommonJS body and answers its default export (or the whole `module.exports` when it has none). */
const evaluate = (body: string, require: (specifier: string) => unknown, scriptConsole: Console): unknown => {
  const module: { exports: Record<string, unknown> } = { exports: {} };
  // oxlint-disable-next-line typescript/no-implied-eval -- evaluating the user's compiled script is this runner's purpose.
  const factory = new Function('require', 'module', 'exports', 'console', `'use strict';\n${body}`);
  factory(require, module, module.exports, scriptConsole);
  return 'default' in module.exports ? module.exports.default : module.exports;
};

const errorMessage = (cause: Cause.Cause<unknown>): string => {
  const failure = cause.reasons.find(Cause.isFailReason);
  if (failure !== undefined) {
    return errorText(failure.error);
  }
  const defect = cause.reasons.find(Cause.isDieReason);
  return defect !== undefined ? errorText(defect.defect) : Cause.pretty(cause);
};

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : formatValue(error);
