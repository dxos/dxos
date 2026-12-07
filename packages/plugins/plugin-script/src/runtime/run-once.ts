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

/** One run as its reader is shown it: what the script printed and returned, and the failure it ended in. */
export type RunResult = {
  /** What the script printed, then what it returned, or the error as the last line. */
  readonly output: string;
  /** Why the script failed; absent when it ran to its end. */
  readonly error?: string;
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
    eventTypes: [Trace.ScriptPrint],
  }).pipe(Effect.onInterrupt(() => handle.terminate()));

  const lines = events.flatMap((event) =>
    Trace.isOfType(Trace.ScriptPrint, event) && event.data._tag === 'text' ? [event.data.text] : [],
  );
  if (Exit.isSuccess(output)) {
    return { output: [...lines, ...(output.value !== undefined ? [formatValue(output.value)] : [])].join('\n') };
  }
  if (Cause.hasInterruptsOnly(output.cause)) {
    return yield* Effect.interrupt;
  }
  // A script that failed is a result, not a failure of the call: the person who wrote it reads the message.
  const error = failureMessage(output.cause);
  return { output: [...lines, `Error: ${error}`].join('\n'), error };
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
