//
// Copyright 2026 DXOS.org
//

import type * as Instructions from '@dxos/compute/Instructions';
import * as Routine from '@dxos/compute/Routine';
import type * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { type Feed, Obj, Ref } from '@dxos/echo';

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
    Obj.update(trigger, (trigger) => {
      trigger.runnable = fn;
      trigger.input = instructions ? { input: {}, ...trigger.input, instructions } : forOperation(trigger.input);
    });
  }
};

/**
 * Creates the in-memory graph of a pipeline: a routine marked `pipeline` whose action is `script`, fired by a trigger
 * on `feed` that carries `input` (the objects the script reads and writes). The trigger keeps the feed's position and
 * hands the script the largest batch, though the script reads its new items itself, past the routine's Cursor. It starts
 * disabled unless `enabled` is set, so nothing runs a script no one has tested. One `Database.add` of the routine adds
 * the trigger it owns, the script, and every object `input` names that is not yet in the space.
 */
export const makePipelineRoutine = ({
  name,
  description,
  script,
  feed,
  input,
  enabled = false,
}: {
  name: string;
  description?: string;
  script: Script.Script;
  feed: Feed.Feed;
  input?: Record<string, unknown>;
  enabled?: boolean;
}): Routine.Routine =>
  makeRoutine({
    name,
    ...(description !== undefined ? { description } : {}),
    pipeline: true,
    spec: { kind: 'runnable', runnable: Ref.make(script) },
    trigger: Trigger.make({
      enabled,
      spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),
      ...(input !== undefined ? { input } : {}),
      // Two runs at once would read the same new items from the same position.
      concurrency: 1,
    }),
  });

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
