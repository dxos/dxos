//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import type * as Capabilities from '@dxos/app-framework/Capabilities';

import { CallsService } from '#types';

import { makeBackend } from './calls-wire.ts';

/** A wire whose methods answer from `answers`, recording each call. */
const makeWire = (answers: Record<string, unknown>) => {
  const calls: { method: string; args: readonly unknown[] }[] = [];
  const wire: Capabilities.HostServiceProxy = Object.fromEntries(
    Object.entries(answers).map(([method, answer]) => [
      method,
      (...args: readonly unknown[]) => {
        calls.push({ method, args });
        return Effect.succeed(answer);
      },
    ]),
  );
  return { wire, calls };
};

describe('CallsWire', () => {
  it.effect(
    'answers each method from the wire, sending the meeting or room id alone',
    Effect.fn(function* ({ expect }) {
      const { wire, calls } = makeWire({
        findMeeting: { ok: true, meetingId: null },
        participants: {
          ok: true,
          participants: [
            { identity: 'did:a', device: 'device-a', hidden: false, audio: true, video: false, screenshare: false },
          ],
        },
        grantAgent: { ok: true, token: 'token', participantId: 'agent', customParticipantId: 'agent-device' },
      });
      const backend = makeBackend(wire);
      expect(yield* backend.findMeeting('room-1')).toBeUndefined();
      expect(yield* backend.participants('meeting-1')).toHaveLength(1);
      expect(yield* backend.grantAgent('meeting-1')).toEqual({
        token: 'token',
        participantId: 'agent',
        customParticipantId: 'agent-device',
      });
      expect(calls).toEqual([
        { method: 'findMeeting', args: ['room-1'] },
        { method: 'participants', args: ['meeting-1'] },
        { method: 'grantAgent', args: ['meeting-1'] },
      ]);
    }),
  );

  it.effect(
    'a refusal for another space is NotAllowed, any other a CallsError',
    Effect.fn(function* ({ expect }) {
      const refused = makeBackend(
        makeWire({ grantAgent: { ok: false, reason: 'not-allowed', message: 'Another space.' } }).wire,
      );
      expect((yield* Effect.flip(refused.grantAgent('meeting-1'))).cause).toBeInstanceOf(CallsService.NotAllowedError);
      const failed = makeBackend(makeWire({ grantAgent: { ok: false, reason: 'failed', message: 'Down.' } }).wire);
      expect((yield* Effect.flip(failed.grantAgent('meeting-1'))).cause).toBeInstanceOf(CallsService.CallsError);
    }),
  );

  it.effect(
    'an answer of the wrong shape is a CallsError',
    Effect.fn(function* ({ expect }) {
      const backend = makeBackend(makeWire({ participants: { ok: true } }).wire);
      expect((yield* Effect.flip(backend.participants('meeting-1'))).cause).toBeInstanceOf(CallsService.CallsError);
    }),
  );
});
