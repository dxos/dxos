//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import { forgetDeleted } from '@dxos/pipeline-conversation';

import * as ConversationRoutine from '../ConversationRoutine.ts';
import { FactLookupOffError } from '../errors.ts';

/**
 * Runs before a tool reads the memory for `session`: refuses in a chat whose reading was turned off, since the skill
 * stays bound to a session that had it, and forgets what deleted messages said, which no run may have seen yet.
 */
export const prepareLookup = Effect.fnUntraced(function* (session: Agent.Session | undefined) {
  if (session && (yield* ConversationRoutine.isTurnedOffFor(session))) {
    return yield* Effect.fail(new FactLookupOffError());
  }
  yield* forgetDeleted();
});

/**
 * {@link prepareLookup} for the session the calling tool works for; none when no assistant called it, in which case
 * the host may provide no process manager at all.
 */
export const prepareCurrentLookup = Effect.gen(function* () {
  const manager = yield* Effect.serviceOption(Process.ManagerService);
  const session = Option.isSome(manager)
    ? yield* Agent.currentSession.pipe(
        Effect.provideService(Process.ManagerService, manager.value),
        Effect.orElseSucceed(() => undefined),
      )
    : undefined;
  yield* prepareLookup(session);
});
