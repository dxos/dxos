//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as AgentOperation from '@dxos/assistant-toolkit/AgentOperation';
import { createInvocationPayload } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import { RoutineOperation } from '#types';

import { ensurePipelineCursor } from '../util/index.ts';

// A routine's action is its `runnable`: either an Operation or Script (invoked directly) or the routine's owned
// Instructions object (run as a background process — the same path triggers use — without creating a new
// Chat session object).
const handler: Operation.WithHandler<typeof RoutineOperation.RunRoutine> = RoutineOperation.RunRoutine.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ routine }) {
      const routineObj = yield* Database.load(routine);
      const db = Obj.getDatabase(routineObj);
      invariant(db, 'Routine is not attached to a database.');
      // A pipeline made before it kept its own Cursor gets one here, so this run reads from it.
      yield* ensurePipelineCursor(routineObj);
      // Triggers, not routines, carry the runnable's input binding (e.g. a sync routine's `binding`
      // cursor) and the `remote` flag, so a manual run goes through the first trigger — the one it is
      // also attributed to.
      const trigger = routineObj.triggers[0] ? yield* Database.load(routineObj.triggers[0]) : undefined;

      // An enabled edge routine is registered only on the EDGE dispatcher, so running it means force-running that
      // trigger over HTTP; invoking the runnable here would silently run it on the client instead. A switched-off
      // edge pipeline is not running on EDGE, so a run by hand takes its next batch here, as a local one does.
      const pipelineBatch = routineObj.pipeline && trigger?.spec?.kind === 'feed' && trigger.runnable;
      if (trigger?.remote === true && (trigger.enabled || !pipelineBatch)) {
        const monitor = yield* Trigger.ManagerService;
        yield* monitor.invokeTrigger({ trigger, event: { tick: Date.now() } });
        return;
      }

      // A pipeline's run is its feed's next batch: the dispatcher reads it from the cursor and moves the
      // cursor past it, so a run by hand counts as processed exactly as a fire does.
      if (pipelineBatch) {
        const monitor = yield* Trigger.ManagerService;
        yield* monitor.runPending({ trigger });
        return;
      }

      // The action kind is explicit in `spec`; dispatch by kind rather than dereferencing to classify.
      const spec = routineObj.spec;
      if (spec?.kind === 'instructions') {
        // The instructions carry their own context objects and skills; RunInstructions binds them when it
        // executes. No Chat session object is created — the run appears in the process monitor only.
        yield* Operation.schedule(
          AgentOperation.RunInstructions,
          { instructions: spec.instructions, input: {} },
          { spaceId: db.spaceId },
        );
        return;
      }

      invariant(spec?.kind === 'runnable', 'Routine has no action to run.');
      const operation = yield* Database.load(spec.runnable);
      // A `Script` object is as runnable as an operation record, as it is when a trigger fires it.
      invariant(Operation.isStored(operation), 'Routine has no action to run.');
      // Built by the dispatcher's own payload builder against a synthetic tick, so a manual run resolves
      // `{{event.*}}`/`{{trigger.*}}` templates exactly as a scheduled fire would.
      const input = trigger ? createInvocationPayload(trigger, { tick: Date.now() }) : undefined;
      // Attributed like the fire it stands in for: a child process does not inherit its parent's trace
      // attribution, and the run's history reads the action's own events (a script's stages).
      const triggerRef = routineObj.triggers[0];
      yield* Operation.invoke(
        Operation.toDefinition(operation),
        input,
        triggerRef ? { tracing: { trigger: triggerRef } } : undefined,
      );
    }),
  ),
);

export default handler;
