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
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import type { build as esbuildBuild } from 'esbuild-wasm';

import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as OperationRegistry from '@dxos/compute/OperationRegistry';
import * as Echo from '@dxos/echo';
import {
  dxnExternalImportPlugin,
  dxnImportValue,
  findDxnImport,
  parseDxnImportSpecifier,
} from '@dxos/edge-compute/bundler';
import { BaseError } from '@dxos/errors';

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

/** What a script's handler runs against: the space's database, and the invoker and process manager of its own process. */
type HandlerServices = Echo.Database.Service | Operation.ScriptRequirements;

/**
 * A {@link Operation.ScriptRunner} for the operation-module dialect: the script is a whole module that
 * defines an operation with `Operation.make` and `export default`s it with its handler attached.
 *
 * The module runs in this process against the host's own copies of the modules it imports, so the
 * `Operation`, `Schema` and `Effect` the script builds with are the ones the runtime reads — a script
 * cannot bring its own. That is also why it is not a sandbox: it is the user's code in the user's app.
 */
export const make = (options: Options): Operation.ScriptRunner => ({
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

    const lines: string[] = [];
    const print = (...values: unknown[]) => lines.push(values.map(formatValue).join(' '));
    // One console for both the module's \`console\` and Effect's \`Console\`, so either reaches the output.
    const scriptConsole: Console = { ...console, log: print, info: print, warn: print, error: print, debug: print };
    const context = Context.merge(options.context, runtime.context);
    const timeout = request.timeoutMs ?? options.timeout ?? DEFAULT_TIMEOUT;

    const exit = yield* runModule(code, request.input, options, scriptConsole).pipe(
      Effect.provideService(EffectConsole.Console, scriptConsole),
      Effect.provide(operationService(context)),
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
      if (exit.value !== undefined) {
        lines.push(formatValue(exit.value));
      }
      return { output: lines.join('\n') };
    }

    // A script that failed is a result, not a failure of the call: the person who wrote it reads the message.
    const error = errorMessage(exit.cause);
    return { output: [...lines, `Error: ${error}`].join('\n'), error };
  }),
});

/**
 * The `Operation.Service` a script calls: it hands each call to the host by key, and the host finds the operation in
 * the space's stored operations and the handlers of the process that runs the script, then runs it with that process's
 * invoker. A process always carries its handler set, though `Operation.ScriptRequirements` does not name it, so it is
 * read from the context rather than required.
 */
const operationService = (
  context: Context.Context<Echo.Database.Service | Operation.ScriptRequirements>,
): Layer.Layer<Operation.Service> =>
  Layer.effect(
    Operation.Service,
    Effect.gen(function* () {
      const registry = yield* OperationRegistry.Service;
      const invoker = yield* Operation.Service;
      return OperationRegistry.forward(OperationRegistry.host(registry, invoker));
    }),
  ).pipe(
    Layer.provide(
      OperationRegistry.layer.pipe(
        Layer.provide(
          OperationHandlerSet.provide(
            Context.getOption(context, OperationHandlerSet.OperationHandlerProvider).pipe(
              Option.getOrElse(() => OperationHandlerSet.make()),
            ),
          ),
        ),
      ),
    ),
    Layer.provide(Layer.succeedContext(context)),
  );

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

  const decode = Schema.decodeUnknownEffect(exported.input);
  // "Run once" passes no input, which a struct of optional fields reads as `{}`.
  const decoded = yield* decode(input).pipe(
    Effect.catch((error) => (input === undefined ? decode({}) : Effect.fail(error))),
    Effect.mapError((error) => new ModuleError({ message: `Invalid input: ${errorText(error)}` })),
  );
  const program: Effect.Effect<unknown, unknown, HandlerServices> = Effect.suspend(() => exported.handler(decoded));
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

const formatValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
};
