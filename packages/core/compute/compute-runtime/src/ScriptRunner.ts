//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { Text } from '@dxos/schema';

/**
 * The script backend a runtime runs script operations with.
 *
 * Lives with the runtime because only a runtime uses it — a dependency of the process manager, not of a
 * caller: a client invokes a script operation like any other
 * operation (`Operation.invoke(script, input, { on })`) and never names this. It is a service so a
 * deployment chooses where scripts execute — in process, on a worker thread, in a contained isolate —
 * by providing a different layer to the process manager.
 */
export class Service extends Context.Service<Service, Operation.ScriptRunner>()('@dxos/compute/ScriptRunner') {}

/** Installs `runner` as the runtime's script backend. */
export const layer = (runner: Operation.ScriptRunner): Layer.Layer<Service> => Layer.succeed(Service, runner);

/**
 * Routes each request to the backend registered for its dialect, failing a dialect none claims.
 *
 * Dialect-keyed rather than one backend per deployment because the dialects differ in what their
 * bindings are, not in where they run: a runtime serving code mode's two dialects needs both, in the
 * same place.
 */
export const byDialect = (
  runners: Partial<Record<Operation.ScriptDialect, Operation.ScriptRunner>>,
): Operation.ScriptRunner => ({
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

/** Schema of a snippet source (`Operation.InlineScript`). */
export const InlineSource = Operation.InlineScript;

/** Schema of a source pointing at the `Text` that holds the code (`Operation.ScriptRef`). */
export const ObjectSource = Operation.ScriptRef;

/** Schema of `Operation.ScriptSource`. */
export const Source = Operation.ScriptSource;

/** Schema of `Operation.ScriptRequest`. */
export const Request = Schema.Struct({
  source: Source,
  input: Schema.optional(Schema.Unknown),
  spaceId: Schema.optional(Schema.String),
  timeoutMs: Schema.optional(Schema.Number),
  maxOutput: Schema.optional(Schema.Number),
  skillTokens: Schema.optional(Schema.Array(Schema.String)),
});

/**
 * The code a source holds: a snippet's own body, or the content of the `Text` it points at.
 *
 * An object source is a ref load, so resolving one needs the database the ref was read from; a snippet
 * needs nothing, which is why a backend in another runtime can be handed one whole.
 */
export const resolveSource = Effect.fnUntraced(function* (
  source: Operation.ScriptSource,
): Effect.fn.Return<{ readonly code: string; readonly dialect: Operation.ScriptDialect }, Operation.ScriptError> {
  if (Operation.isInlineScript(source)) {
    return { code: source.code, dialect: source.dialect };
  }
  const text = yield* Database.load(source.text).pipe(
    Effect.mapError((error) => new Operation.ScriptError({ message: `Script source did not load: ${String(error)}` })),
  );
  if (!Obj.instanceOf(Text.Text, text)) {
    return yield* Effect.fail(
      new Operation.ScriptError({ message: `A script source must point at a Text object: ${Obj.getTypename(text)}` }),
    );
  }
  return { code: text.content, dialect: Operation.ScriptDialects.TypeScript };
});
