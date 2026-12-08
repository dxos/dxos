//
// Copyright 2026 DXOS.org
//

import type * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import type * as Trigger from '@dxos/compute/Trigger';
import { Obj, Ref } from '@dxos/echo';

import { runInstructionsRef } from './run-instructions.ts';

const isEmptyRecord = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0;

/**
 * Strip RunInstructions' binding (`instructions` and its `input`) from a trigger input bound to an operation, which
 * validates its input strictly. A bare `input: {}` is that binding too: earlier editors left it behind.
 */
const forOperation = (input: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
  if (!input || (!('instructions' in input) && !isEmptyRecord(input.input))) {
    return input;
  }
  const { instructions: _instructions, input: _input, ...rest } = input;
  return rest;
};

/**
 * Whether a `remote` trigger already runs the function `runnable` was published as (`PublishRoutine`): EDGE invokes only
 * deployed functions, so such a trigger keeps the function rather than going back to the Script.
 */
const runsPublished = (trigger: Trigger.Trigger, runnable: Ref.Ref<Obj.Unknown> | undefined): boolean => {
  if (trigger.remote !== true || runnable === undefined) {
    return false;
  }
  const current = trigger.runnable?.peek();
  return (
    Obj.instanceOf(Operation.PersistentOperation, current) && current.source?.uri.toString() === runnable.uri.toString()
  );
};

/**
 * Wire the routine's owned triggers to dispatch its current action (`spec`): an instructions action sets each
 * trigger's `runnable` to RunInstructions with the owned instructions bound into `input`; an operation action
 * binds the operation directly and drops any stale instructions binding. Call after the action (`spec`) changes
 * so a trigger never keeps a binding for the previous action.
 */
export const wireTriggers = (routine: Routine.Routine): void => {
  const instructions = Routine.instructionsRef(routine);
  const fn = instructions ? runInstructionsRef() : Routine.runnableRef(routine);
  for (const ref of routine.triggers) {
    const trigger = ref.target;
    if (!trigger) {
      continue;
    }
    const published = !instructions && runsPublished(trigger, fn);
    Obj.update(trigger, (trigger) => {
      if (!published) {
        trigger.runnable = fn;
      }
      trigger.input = instructions ? { input: {}, ...trigger.input, instructions } : forOperation(trigger.input);
    });
  }
};

/**
 * Creates a fully-wired in-memory routine graph. `instructions` and `trigger` are optional extras beyond the
 * schema fields: when provided they are parented under the routine and wired together (runnable, trigger
 * runnable, the trigger's instructions input binding, and the `triggers` ref) so that a single `Database.add`
 * cascades the whole graph. `triggers` defaults to `[]` so callers that supply a `trigger` need not provide it.
 */
export const makeRoutine = ({
  instructions,
  trigger,
  triggers = [],
  ...props
}: Omit<Obj.MakeProps<typeof Routine.Routine>, 'triggers'> & {
  triggers?: ReadonlyArray<Ref.Ref<Trigger.Trigger>>;
  instructions?: Instructions.Instructions;
  trigger?: Trigger.Trigger;
}): Routine.Routine => {
  const routine = Routine.make({ ...props, triggers });
  // `SetParent` on `spec.instructions` / `triggers` makes each write declare the parent edge too.
  if (instructions) {
    Obj.update(routine, (routine) => {
      routine.spec = { kind: 'instructions', instructions: Ref.make(instructions) };
    });
  }
  if (trigger) {
    Obj.update(routine, (routine) => {
      routine.triggers.push(Ref.make(trigger));
    });
  }
  // Wire every attached trigger (singular or `triggers`) from the action; preserves template-provided
  // input. Gated on `spec`: with no action yet, wiring would null out pre-set trigger runnables.
  if (routine.spec) {
    wireTriggers(routine);
  }
  return routine;
};
