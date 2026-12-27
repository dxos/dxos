//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import type * as CallManager from '@dxos/plugin-calls/CallManager';

/** What a transcription request asks of the call manager to show the agent joining or leaving at once. */
export type AgentExpectations = Pick<CallManager.CallManager, 'expectAgent'>;

/**
 * Runs a listener's start or stop with the agent's tile showing `transition` at once. The expectation is cancelled,
 * so the tile shows RealtimeKit's roster again, when `effect` fails, is interrupted or reports that it changed nothing;
 * otherwise the roster or the manager's timeout ends it.
 */
export const withExpectedAgent = <E, R>(
  calls: AgentExpectations,
  transition: CallManager.AgentTransition,
  effect: Effect.Effect<boolean, E, R>,
): Effect.Effect<boolean, E, R> =>
  Effect.suspend(() => {
    const expectation = calls.expectAgent(transition);
    return effect.pipe(
      Effect.onExit((exit) =>
        Exit.isSuccess(exit) && exit.value ? Effect.void : Effect.sync(() => expectation.cancel()),
      ),
    );
  });
