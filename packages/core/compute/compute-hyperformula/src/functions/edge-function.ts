//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Filter, JsonSchema, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { isNonNullable } from '@dxos/util';
import { type ProcedureAst } from '@dxos/vendor-hyperformula';
import { type InterpreterState } from '@dxos/vendor-hyperformula';
import { CellError, ErrorType, FunctionArgumentType } from '@dxos/vendor-hyperformula';

import { type AsyncFunction, AsyncFunctionPlugin } from './async-function.ts';

export const EDGE_FUNCTION_NAME = 'DX';

/**
 * The input a call's positional arguments stand for.
 * A script binds them to its own input's fields when it runs, since only its source declares them; a deployed
 * function's record carries its input schema, so they are bound here.
 */
const toInput = (fn: Operation.PersistentOperation | Script.Script, slots: unknown[]): unknown => {
  // The engine fills every optional parameter slot the call left out with `undefined`.
  const args = slots.slice(0, slots.findLastIndex((arg) => arg !== undefined) + 1);
  if (Obj.instanceOf(Script.Script, fn)) {
    return args;
  }
  const input = fn.inputSchema && Operation.positionalInput(JsonSchema.toEffectSchema(fn.inputSchema), args);
  return input ?? { args: args.filter(isNonNullable) };
};

const FUNCTION_TTL = 10_000;

/**
 * A hyperformula function plugin for calling remote (EDGE) functions.
 * https://hyperformula.handsontable.com/guide/custom-functions.html#add-a-simple-custom-function
 */
export class EdgeFunctionPlugin extends AsyncFunctionPlugin {
  dx(ast: ProcedureAst, state: InterpreterState) {
    const handler =
      (subscribe = false): AsyncFunction =>
      async (binding: string, ...args: any) => {
        const space = this.context.space;
        if (!space) {
          return new CellError(ErrorType.REF, 'Missing space');
        }

        // A script is called by its own name; a deployed function's record by the name it was given.
        const [script] = await space.db.query(Filter.type(Script.Script, { binding })).run();
        const [deployed] = script
          ? []
          : await space.db.query(Filter.type(Operation.PersistentOperation, { binding })).run();
        const fn = script ?? deployed;
        if (!fn) {
          log.info('Function not found', { binding });
          return new CellError(ErrorType.REF, 'Function not found');
        }

        if (subscribe) {
          const unsubscribe = Obj.subscribe(fn, () => {
            log('function changed', { fn });
            // TODO(wittjosiah): `ttl` should be 0 to force a recalculation when a new version is deployed.
            //  This needs a ttl to prevent a binding change from causing the function not to be found.
            this.runAsyncFunction(ast, state, handler(false), {
              ttl: FUNCTION_TTL,
            });
          });

          this.context.createSubscription(ast.procedureName, unsubscribe);
        }

        const runtime = this.context.runtime;
        const result = runtime.runPromise(Operation.invoke(fn, toInput(fn, args)).pipe(Effect.orDie));
        return result as any;
      };

    return this.runAsyncFunction(ast, state, handler(true), {
      ttl: FUNCTION_TTL,
    });
  }
}

EdgeFunctionPlugin.implementedFunctions = {
  [EDGE_FUNCTION_NAME]: {
    method: 'dx',
    parameters: [
      // Binding
      { argumentType: FunctionArgumentType.STRING },

      // Remote function arguments (currently supporting up to 8).
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
      { argumentType: FunctionArgumentType.ANY, optionalArg: true },
    ],
    isVolatile: true,
  },
};

export const EdgeFunctionPluginTranslations = {
  enGB: {
    [EDGE_FUNCTION_NAME]: 'Remote function',
  },
  enUS: {
    [EDGE_FUNCTION_NAME]: 'Remote function',
  },
};
