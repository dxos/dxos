//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import type * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import type { SpaceId } from '@dxos/keys';

import { formatValue } from './format.ts';
import * as ModuleRunner from './ModuleRunner.ts';

/** What one stage of a pipeline did over a run. */
export type StageCounts = {
  readonly id: string;
  /** The constructor that built the stage: map, filter, batch, window or sink. */
  readonly kind: string;
  /** Items that reached the stage. */
  readonly received: number;
  /** Items the stage passed on. */
  readonly passed: number;
  /** Artifacts the stage said it created; absent for a stage that said none. */
  readonly created?: number;
};

/** One run as its reader is shown it: what the script printed and returned, and the failure it ended in. */
export type RunResult = {
  /** What the script printed, then what it returned, or the error as the last line. */
  readonly output: string;
  /** Why the script failed; absent when it ran to its end. */
  readonly error?: string;
  /** Each `@dxos/pipeline` stage the script ran, in pipeline order with the sink last; empty when it ran none. */
  readonly stages: readonly StageCounts[];
};

/**
 * Runs a script operation as a process of its own and answers with everything its reader is shown.
 *
 * A script's prints reach only whoever spawned it, as ephemeral events of its process, so the caller that
 * shows them is the one that spawns: `Operation.invoke` answers with the script's value alone.
 */
export const runOnce = Effect.fnUntraced(function* (
  operation: Operation.ScriptDefinition.Any,
  input: unknown,
  options: {
    readonly spaceId?: SpaceId;
    /** Attribution for the run's trace, such as the trigger a test stands in for. */
    readonly tracing?: Trace.Meta;
  } = {},
): Effect.fn.Return<RunResult, never, Process.ManagerService> {
  const manager = yield* Process.ManagerService;
  const parentThread = yield* Trace.CurrentThread;
  const handle = yield* manager.spawn(operation, {
    ...(operation.meta.name !== undefined ? { name: operation.meta.name } : {}),
    traceMeta: parentThread !== undefined ? { ...options.tracing, parentThread } : options.tracing,
    environment: options.spaceId !== undefined ? { space: options.spaceId } : {},
  });
  const { output, events } = yield* Process.awaitOutputWithEvents(handle, {
    work: handle.submitInput(input),
    eventTypes: [Trace.ScriptPrint, ModuleRunner.StageReport],
  }).pipe(Effect.onInterrupt(() => handle.terminate()));

  const lines = events.flatMap((event) =>
    Trace.isOfType(Trace.ScriptPrint, event) && event.data._tag === 'text' ? [event.data.text] : [],
  );
  // Stages end in no fixed order, so the order they report in is not the pipeline's; each says how many follow it.
  const stages = events
    .flatMap((event) => (Trace.isOfType(ModuleRunner.StageReport, event) ? [event.data] : []))
    .toSorted((left, right) => (right.downstream ?? 0) - (left.downstream ?? 0))
    .map(({ id, kind, in: received, out: passed, created }): StageCounts => ({
      id,
      kind,
      received,
      passed,
      ...(created !== undefined ? { created } : {}),
    }));
  if (Exit.isSuccess(output)) {
    return {
      output: [...lines, ...(output.value !== undefined ? [formatValue(output.value)] : [])].join('\n'),
      stages,
    };
  }
  if (Cause.hasInterruptsOnly(output.cause)) {
    return yield* Effect.interrupt;
  }
  // A script that failed is a result, not a failure of the call: the person who wrote it reads the message.
  const error = failureMessage(output.cause);
  return { output: [...lines, `Error: ${error}`].join('\n'), error, stages };
});

/** Why the process failed, in the words of whatever it failed or died with. */
const failureMessage = (cause: Cause.Cause<unknown>): string => {
  const failure = cause.reasons.find(Cause.isFailReason)?.error ?? cause.reasons.find(Cause.isDieReason)?.defect;
  return failure instanceof Error
    ? failure.message
    : failure !== undefined
      ? formatValue(failure)
      : Cause.pretty(cause);
};
