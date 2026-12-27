//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import { expect } from 'vitest';

import type * as CallManager from '@dxos/plugin-calls/CallManager';

import { type AgentExpectations, withExpectedAgent } from './expected-agent.ts';

/** Records what the call manager is asked to show: each expectation, and whether it was cancelled. */
const recorder = () => {
  const expectations: { transition: CallManager.AgentTransition; cancelled: boolean }[] = [];
  const calls: AgentExpectations = {
    expectAgent: (transition) => {
      const expectation = { transition, cancelled: false };
      expectations.push(expectation);
      return {
        cancel: () => {
          expectation.cancelled = true;
        },
      };
    },
  };
  return { calls, expectations };
};

describe('withExpectedAgent', () => {
  it.effect(
    'shows the agent joining before the start runs, and leaves it to the roster once the listener started',
    Effect.fnUntraced(function* (_) {
      const { calls, expectations } = recorder();
      const seen: unknown[] = [];
      const started = yield* withExpectedAgent(
        calls,
        'joining',
        Effect.sync(() => {
          seen.push(...expectations.map(({ transition }) => transition));
          return true;
        }),
      );
      expect(started).toBe(true);
      expect(seen).toEqual(['joining']);
      expect(expectations).toEqual([{ transition: 'joining', cancelled: false }]);
    }),
  );

  it.effect(
    'a failed start clears the joining agent at once',
    Effect.fnUntraced(function* (_) {
      const { calls, expectations } = recorder();
      const exit = yield* withExpectedAgent(calls, 'joining', Effect.fail('calls-service refused')).pipe(Effect.exit);
      expect(exit._tag).toBe('Failure');
      expect(expectations).toEqual([{ transition: 'joining', cancelled: true }]);
    }),
  );

  it.effect(
    'a start that started nothing (no meeting or call for the room) clears the joining agent',
    Effect.fnUntraced(function* (_) {
      const { calls, expectations } = recorder();
      expect(yield* withExpectedAgent(calls, 'joining', Effect.succeed(false))).toBe(false);
      expect(expectations).toEqual([{ transition: 'joining', cancelled: true }]);
    }),
  );

  it.effect(
    'a failed stop clears the leaving agent, and an interrupted request clears its expectation',
    Effect.fnUntraced(function* (_) {
      const { calls, expectations } = recorder();
      yield* withExpectedAgent(calls, 'leaving', Effect.fail('calls-service refused')).pipe(Effect.exit);
      const fiber = yield* withExpectedAgent(calls, 'joining', Effect.never).pipe(Effect.forkChild);
      yield* Effect.yieldNow;
      yield* Fiber.interrupt(fiber);
      expect(expectations).toEqual([
        { transition: 'leaving', cancelled: true },
        { transition: 'joining', cancelled: true },
      ]);
    }),
  );
});
