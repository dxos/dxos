//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Service from '@dxos/compute/Service';

import { CallsService } from '#types';

import {
  type AgentSocketConnect,
  type EdgeCallsBackend,
  makeEdgeCallsService,
  workerdAgentSocket,
} from './edge-calls-service.ts';

/**
 * The key EDGE serves calls-service under to a plugin bundle. Each method takes the meeting or room id alone (EDGE
 * names the invocation's own space, so a process cannot ask about another's) and answers calls-service's result as
 * plain data: `{ ok: true, ... }`, or `{ ok: false, reason, message }` for a refusal.
 */
export const KEY = '@dxos/plugin-calls/CallsWire';

const Refusal = Schema.Struct({ ok: Schema.Literal(false), reason: Schema.String, message: Schema.String });

const FindMeetingResult = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true), meetingId: Schema.NullOr(Schema.String) }),
  Refusal,
]);

const ParticipantsResult = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true), participants: Schema.Array(CallsService.Participant) }),
  Refusal,
]);

const GrantAgentResult = Schema.Union([
  Schema.Struct({
    ok: Schema.Literal(true),
    token: Schema.String,
    participantId: Schema.String,
    customParticipantId: Schema.String,
  }),
  Refusal,
]);

/** A refusal as the contract's `CallError`, `NotAllowed` when the room is in another space. */
const toCallError = ({ reason, message }: Schema.Schema.Type<typeof Refusal>): Service.CallError =>
  new Service.CallError({
    message,
    cause:
      reason === 'not-allowed'
        ? new CallsService.NotAllowedError({ message })
        : new CallsService.CallsError({ message, context: { reason } }),
  });

/** calls-service as the EDGE `CallsService` needs it, over the wire EDGE serves under {@link KEY}. */
export const makeBackend = (wire: Capabilities.HostServiceProxy): EdgeCallsBackend => {
  const send = <A extends { ok: true }>(
    schema: Schema.Codec<A | Schema.Schema.Type<typeof Refusal>, unknown>,
    method: string,
    argument: string,
  ): Effect.Effect<A, Service.CallError> => {
    const call = wire[method];
    if (call === undefined) {
      return Effect.fail(
        new Service.CallError({
          message: `EDGE serves no calls method ${method}.`,
          cause: new CallsService.CallsError({ message: `EDGE serves no calls method ${method}.` }),
        }),
      );
    }
    return call(argument).pipe(
      Effect.flatMap((value) => Schema.decodeUnknownEffect(schema)(value)),
      Effect.mapError(
        (cause) =>
          new Service.CallError({
            message: `calls-service failed on ${method}.`,
            cause: new CallsService.CallsError({ cause }),
          }),
      ),
      Effect.flatMap((result) => (result.ok ? Effect.succeed(result) : Effect.fail(toCallError(result)))),
    );
  };

  return {
    findMeeting: (roomId) =>
      send(FindMeetingResult, 'findMeeting', roomId).pipe(Effect.map(({ meetingId }) => meetingId ?? undefined)),
    participants: (meetingId) =>
      send(ParticipantsResult, 'participants', meetingId).pipe(Effect.map(({ participants }) => participants)),
    grantAgent: (meetingId) =>
      send(GrantAgentResult, 'grantAgent', meetingId).pipe(
        Effect.map(({ token, participantId, customParticipantId }) => ({ token, participantId, customParticipantId })),
      ),
  };
};

/**
 * The EDGE {@link CallsService.Client} over the wire under {@link KEY}: built inside the plugin's isolate, so the agent
 * WebSocket it opens lives as long as the process that holds it.
 */
export const make = (
  wire: Capabilities.HostServiceProxy,
  connect: AgentSocketConnect = workerdAgentSocket,
): CallsService.Client => makeEdgeCallsService({ backend: makeBackend(wire), connect });
