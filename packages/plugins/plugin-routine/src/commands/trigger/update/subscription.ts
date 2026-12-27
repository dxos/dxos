//
// Copyright 2025 DXOS.org
//

import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Match from 'effect/Match';
import * as Option from 'effect/Option';

import { CommandConfig } from '@dxos/cli-util';
import { flushAndSync, print, spaceLayer, withTypes } from '@dxos/cli-util';
import { Common } from '@dxos/cli-util';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, JsonSchema, Obj, Query, Ref } from '@dxos/echo';
import { DXN, EID } from '@dxos/keys';

import { RoutineCommandError } from '../../errors.ts';
import { Deep, Delay, Enabled, Input, TriggerId, Typename } from '../options.ts';
import { printTrigger, promptForSchemaInput, selectFunction, selectTrigger } from '../util.ts';

export const subscription = Command.make(
  'subscription',
  {
    spaceId: Common.spaceId.pipe(Options.optional),
    id: TriggerId.pipe(Options.optional),
    enabled: Enabled,
    functionId: Common.functionId.pipe(Options.optional),
    typename: Typename.pipe(Options.optional),
    deep: Deep.pipe(Options.optional),
    delay: Delay.pipe(Options.optional),
    input: Input.pipe(Options.optional),
  },
  (options) =>
    Effect.gen(function* () {
      const { json } = yield* CommandConfig;

      const triggerId = yield* Option.match(options.id, {
        onNone: () => selectTrigger('subscription'),
        onSome: (id) => Effect.succeed(id),
      });
      const dxn = EID.make({ entityId: triggerId });
      const trigger = yield* Database.resolve(Ref.fromURI(dxn), Trigger.Trigger);
      if (trigger.spec?.kind !== 'subscription') {
        return yield* Effect.fail(new RoutineCommandError({ message: `Invalid trigger type: ${trigger.spec?.kind}` }));
      }

      const currentFn = yield* updateFunction(trigger, options.functionId);
      yield* updateSpec(trigger, options.typename, options.deep, options.delay);
      yield* updateInput(trigger, currentFn, options.input);
      yield* updateEnabled(trigger, options.id, options.enabled);

      if (json) {
        yield* Console.log(JSON.stringify(trigger, null, 2));
      } else {
        yield* Console.log(print(yield* printTrigger(trigger)));
      }

      yield* flushAndSync({ indexes: true });
    }),
).pipe(
  Command.withDescription('Update a subscription trigger.'),
  Command.provide(({ spaceId }) => spaceLayer(spaceId, true)),
  Command.provideEffectDiscard(() => withTypes(Operation.PersistentOperation, Script.Script, Trigger.Trigger)),
);

/**
 * Extracts the current typename from a subscription trigger's query AST.
 */
const extractCurrentTypename = (spec: Trigger.SubscriptionSpec | undefined): Option.Option<string> => {
  if (!spec?.query?.ast) {
    return Option.none();
  }
  return Match.value(spec.query.ast).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when({ type: 'select' }, (q) =>
      Match.value(q.filter).pipe(
        Match.withReturnType<Option.Option<string>>(),
        Match.when({ type: 'object' }, (f) =>
          Option.fromNullishOr(f.typename).pipe(
            Option.flatMap((dxn) => Option.fromNullishOr(DXN.isDXN(dxn) ? DXN.getName(dxn) : undefined)),
          ),
        ),
        Match.orElse(() => Option.none()),
      ),
    ),
    Match.orElse(() => Option.none()),
  );
};

/**
 * Handles updating the function for a trigger.
 * Prompts for confirmation if functionId is not provided, then updates the function if confirmed.
 * @returns The current function (either original or newly assigned)
 */
const updateFunction = Effect.fn(function* (trigger: Trigger.Trigger, functionIdOption: Option.Option<string>) {
  // A registry function or a Script: either is a valid target to keep when no replacement is asked for.
  const loaded = trigger.runnable ? yield* Database.load(trigger.runnable) : undefined;
  let currentFn: Operation.PersistentOperation | Script.Script | undefined = Operation.isStored(loaded)
    ? loaded
    : undefined;
  const currentFunctionName = currentFn ? (currentFn.name ?? currentFn.id) : undefined;
  const shouldChangeFunction = yield* Option.match(functionIdOption, {
    onNone: () =>
      Prompt.Confirm({
        message: `Change the function${currentFunctionName ? ` (current: ${currentFunctionName})` : ''}?`,
        initial: false,
      }).pipe(Prompt.run),
    onSome: () => Effect.succeed(true),
  });
  if (shouldChangeFunction) {
    const functionId = yield* Option.match(functionIdOption, {
      onNone: () => selectFunction(),
      onSome: (id) => Effect.succeed(id),
    });
    const functions = yield* Database.query(Filter.type(Operation.PersistentOperation)).run;
    const foundFn = functions.find((fn) => fn.id === functionId);
    if (!foundFn || !Obj.instanceOf(Operation.PersistentOperation, foundFn)) {
      return yield* Effect.fail(new RoutineCommandError({ message: `Function not found: ${functionId}` }));
    }
    Obj.update(trigger, (trigger) => {
      trigger.runnable = Ref.make(foundFn);
    });
    currentFn = foundFn;
  }

  if (!currentFn) {
    const runnableId = trigger.runnable?.uri.toString() ?? 'unknown';
    return yield* Effect.fail(new RoutineCommandError({ message: `Invalid reference for ${runnableId}` }));
  }

  return currentFn;
});

/**
 * Handles updating the subscription trigger spec (typename, deep, delay).
 * Prompts for confirmation if no spec options are provided, then updates the spec if confirmed.
 */
const updateSpec = Effect.fn(function* (
  trigger: Trigger.Trigger,
  typenameOption: Option.Option<string>,
  deepOption: Option.Option<boolean>,
  delayOption: Option.Option<number>,
) {
  const currentSpec = trigger.spec?.kind === 'subscription' ? trigger.spec : undefined;
  const currentTypename = extractCurrentTypename(currentSpec);
  const currentTypenameStr = Option.getOrUndefined(currentTypename);
  const currentDeep = currentSpec?.options?.deep;
  const currentDelay = currentSpec?.options?.delay;
  const specParts: string[] = [];
  if (currentTypenameStr) {
    specParts.push(`typename: ${currentTypenameStr}`);
  }
  if (currentDeep !== undefined) {
    specParts.push(`deep: ${currentDeep}`);
  }
  if (currentDelay !== undefined) {
    specParts.push(`delay: ${currentDelay}`);
  }
  const currentSpecStr = specParts.length > 0 ? specParts.join(', ') : 'none';

  const hasSpecOption = Option.isSome(typenameOption) || Option.isSome(deepOption) || Option.isSome(delayOption);
  const shouldChangeSpec = yield* hasSpecOption
    ? Effect.succeed(true)
    : Prompt.Confirm({
        message: `Change the trigger spec (current: ${currentSpecStr})?`,
        initial: false,
      }).pipe(Prompt.run);
  if (shouldChangeSpec) {
    const typename = yield* Option.match(typenameOption, {
      onNone: () =>
        Prompt.String({
          message: `Enter type name${currentTypenameStr ? ` (current: ${currentTypenameStr})` : ''}:`,
        }).pipe(Prompt.run),
      onSome: (value) => Effect.succeed(value),
    });
    const queryAst = Query.select(Filter.type(DXN.make(typename))).ast;

    const deepOptionValue = yield* Option.match(deepOption, {
      onNone: () =>
        Prompt.Confirm({
          message: 'Watch changes to nested properties (deep)?',
          initial: currentSpec?.options?.deep ?? false,
        }).pipe(
          Prompt.run,
          Effect.map((value) => (value ? Option.some(value) : Option.none())),
        ),
      onSome: () => Effect.succeed(Option.some(true)),
    });

    const delayOptionValue = yield* Option.match(delayOption, {
      onNone: () =>
        Effect.gen(function* () {
          const currentDelay = currentSpec?.options?.delay;
          const delayStr = yield* Prompt.String({
            message: `Debounce delay in milliseconds (optional, press Enter to skip)${currentDelay ? ` (current: ${currentDelay})` : ''}:`,
          }).pipe(Prompt.run);
          return delayStr === '' ? Option.none<number>() : Option.some(parseInt(delayStr, 10));
        }),
      onSome: (value) => Effect.succeed(Option.some(value)),
    });

    const subscriptionOptions: { deep?: boolean; delay?: number } = {};
    if (Option.isSome(deepOptionValue)) {
      subscriptionOptions.deep = deepOptionValue.value;
    }
    if (Option.isSome(delayOptionValue)) {
      subscriptionOptions.delay = delayOptionValue.value;
    }

    Obj.update(trigger, (trigger) => {
      const spec = trigger.spec;
      if (spec?.kind === 'subscription') {
        // Cast needed because QueryAST types are deeply readonly but spec.query expects mutable.
        spec.query = { ast: queryAst } as NonNullable<typeof spec.query>;
        spec.options = Object.keys(subscriptionOptions).length > 0 ? subscriptionOptions : undefined;
      }
    });
  }
});

/**
 * Handles updating the input for a trigger.
 * Prompts for confirmation if input is not provided, then updates the input if confirmed.
 */
const updateInput = Effect.fn(function* (
  trigger: Trigger.Trigger,
  fn: Operation.PersistentOperation | Script.Script,
  inputOption: Option.Option<Record<string, any>>,
) {
  const currentInput = trigger.input as Record<string, any> | undefined;
  const currentInputStr = currentInput ? JSON.stringify(currentInput) : 'none';
  const shouldChangeInput = yield* Option.match(inputOption, {
    onNone: () =>
      Effect.gen(function* () {
        yield* Console.log(`Current input: ${currentInputStr}`);
        return yield* Prompt.Confirm({
          message: 'Change input?',
          initial: false,
        }).pipe(Prompt.run);
      }),
    onSome: () => Effect.succeed(true),
  });
  if (shouldChangeInput) {
    // A Script's input is free-form, so there is no schema to prompt from: keep it unless `--input` names one.
    if (Option.isNone(inputOption) && !Obj.instanceOf(Operation.PersistentOperation, fn)) {
      yield* Console.log('A script has no input schema; pass --input to set its input.');
      return;
    }
    const inputObj = yield* Option.match(inputOption, {
      onNone: () =>
        promptForSchemaInput(
          Obj.instanceOf(Operation.PersistentOperation, fn) && fn.inputSchema
            ? JsonSchema.toEffectSchema(fn.inputSchema)
            : undefined,
          currentInput,
        ),
      onSome: (value) => Effect.succeed(value as Record<string, any>),
    });
    Obj.update(trigger, (trigger) => {
      trigger.input = inputObj;
    });
  }
});

/**
 * Handles updating the enabled status for a trigger.
 * Prompts for enabled if id is not provided.
 */
const updateEnabled = Effect.fn(function* (
  trigger: Trigger.Trigger,
  idOption: Option.Option<string>,
  enabled: boolean,
) {
  const enabledValue = yield* Option.match(idOption, {
    onNone: () =>
      Prompt.Confirm({
        message: 'Enable the trigger?',
        initial: trigger.enabled,
      }).pipe(Prompt.run),
    onSome: () => Effect.succeed(enabled),
  });
  Obj.update(trigger, (trigger) => {
    trigger.enabled = enabledValue;
  });
});
