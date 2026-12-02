//
// Copyright 2025 DXOS.org
//

import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { CommandConfig } from '@dxos/cli-util';
import { flushAndSync, print, spaceLayer, withTypes } from '@dxos/cli-util';
import { Common } from '@dxos/cli-util';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, JsonSchema, Obj, Ref } from '@dxos/echo';
import { EID } from '@dxos/keys';

import { RoutineCommandError } from '../../errors.ts';
import { Cron, Enabled, Input, TriggerId } from '../options.ts';
import { printTrigger, promptForSchemaInput, selectFunction, selectTrigger } from '../util.ts';

export const timer = Command.make(
  'timer',
  {
    spaceId: Common.spaceId.pipe(Options.optional),
    id: TriggerId.pipe(Options.optional),
    enabled: Enabled,
    functionId: Common.functionId.pipe(Options.optional),
    cron: Cron.pipe(Options.optional),
    input: Input.pipe(Options.optional),
  },
  (options) =>
    Effect.gen(function* () {
      const { json } = yield* CommandConfig;

      const triggerId = yield* Option.match(options.id, {
        onNone: () => selectTrigger('timer'),
        onSome: (id) => Effect.succeed(id),
      });
      const dxn = EID.make({ entityId: triggerId });
      const trigger = yield* Database.resolve(Ref.fromURI(dxn), Trigger.Trigger);
      if (!trigger.spec || trigger.spec?.kind !== 'timer') {
        return yield* Effect.fail(new RoutineCommandError({ message: `Invalid trigger type: ${trigger.spec?.kind}` }));
      }

      const currentFn = yield* updateFunction(trigger, options.functionId);
      yield* updateCron(trigger, options.cron);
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
  Command.withDescription('Update a timer trigger.'),
  Command.provide(({ spaceId }) => spaceLayer(spaceId, true)),
  Command.provideEffectDiscard(() => withTypes(Operation.PersistentOperation, Script.Script, Trigger.Trigger)),
);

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
 * Handles updating the cron expression for a timer trigger.
 * Prompts for confirmation if cron is not provided, then updates the cron if confirmed.
 */
const updateCron = Effect.fn(function* (trigger: Trigger.Trigger, cronOption: Option.Option<string>) {
  const currentCron = trigger.spec?.kind === 'timer' ? trigger.spec.cron : undefined;
  const shouldChangeCron = yield* Option.match(cronOption, {
    onNone: () =>
      Prompt.Confirm({
        message: `Change the cron expression${currentCron ? ` (current: ${currentCron})` : ''}?`,
        initial: false,
      }).pipe(Prompt.run),
    onSome: () => Effect.succeed(true),
  });
  if (shouldChangeCron) {
    const cron = yield* Option.match(cronOption, {
      onNone: () =>
        Prompt.String({
          message: `Enter cron expression${currentCron ? ` (current: ${currentCron})` : ''}:`,
        }).pipe(Prompt.run),
      onSome: (value) => Effect.succeed(value),
    });
    Obj.update(trigger, (trigger) => {
      if (trigger.spec?.kind === 'timer') {
        trigger.spec.cron = cron;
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
