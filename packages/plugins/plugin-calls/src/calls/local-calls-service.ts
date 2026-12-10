//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';

import {
  type RealtimeKitMeeting,
  type RealtimeKitRemoteParticipant,
  type RealtimeKitSelf,
  type RealtimeKitSessionApi,
} from '@dxos/av';
import { type CallsServiceClient } from '@dxos/client/calls';
import * as Service from '@dxos/compute/Service';
import { Context } from '@dxos/context';
import { EdgeCallFailedError } from '@dxos/protocols';

import { CallsService } from '#types';

export type LocalCallsServiceOptions = {
  /** Read on each call: the client needs EDGE, which must not be required while the service is built. */
  client: () => CallsServiceClient;
  /** The device's one SDK session, shared with `MediaService`. */
  session: RealtimeKitSessionApi;
};

/** A failed call: the contract's `CallError`, carrying this service's error as its cause. */
const callFailure = (cause: CallsService.Failure): Service.CallError =>
  new Service.CallError({ message: cause.message, cause });

/** calls-service answers a caller outside the room's space with 403. */
const toFailure = (error: unknown): Service.CallError =>
  callFailure(
    error instanceof EdgeCallFailedError && error.status === 403
      ? new CallsService.NotAllowedError({ cause: error })
      : new CallsService.CallsError({ cause: error }),
  );

const callEdge = <A>(call: (ctx: Context) => Promise<A>): Effect.Effect<A, Service.CallError> =>
  Effect.tryPromise({ try: () => call(Context.default()), catch: toFailure });

const notJoined = (meetingId: string) =>
  callFailure(
    new CallsService.NotJoinedError({ message: 'This device is not in the meeting.', context: { meetingId } }),
  );

const toParticipant = (
  participant: RealtimeKitSelf | RealtimeKitRemoteParticipant,
  device: string,
): CallsService.Participant => ({
  identity: participant.name ?? '',
  device,
  host: 'isHost' in participant ? (participant.isHost ?? false) : false,
  hidden: ('flags' in participant && participant.flags?.hiddenParticipant) ?? false,
  audio: participant.audioEnabled ?? false,
  video: participant.videoEnabled ?? false,
  screenshare: participant.screenShareEnabled ?? false,
});

/** The session's meeting when it is the one asked for. */
const joinedMeeting = (session: RealtimeKitSessionApi, meetingId: string): RealtimeKitMeeting | undefined =>
  session.meeting?.meetingId === meetingId ? session.meeting : undefined;

/**
 * `CallsService` for a local host: meeting administration over HTTP through calls-service, and the roster and
 * transcript of the meeting the device's SDK session is in.
 */
export const makeLocalCallsService = ({ client, session }: LocalCallsServiceOptions): CallsService.Client => ({
  joinRoom: ({ roomId, deviceKey }) =>
    callEdge((ctx) => client().joinCallRoom(ctx, { roomId, deviceKey })).pipe(
      Effect.map(({ meetingId, authToken }) => ({
        roomId,
        meetingId: CallsService.MeetingId.make(meetingId),
        authToken,
      })),
    ),

  findMeeting: ({ roomId }) =>
    callEdge((ctx) => client().findCallRoomMeeting(ctx, roomId)).pipe(Effect.map(CallsService.toMeetingId)),

  participants: ({ meetingId }) =>
    Effect.suspend(() => {
      const meeting = joinedMeeting(session, meetingId);
      if (!meeting) {
        // TODO(meetings): read the live roster over REST once calls-service proxies RealtimeKit's active session.
        return Effect.fail(notJoined(meetingId));
      }
      return Effect.succeed([
        toParticipant(meeting.self, meeting.self.customParticipantId ?? ''),
        ...meeting
          .getRemoteParticipants()
          .map((participant) => toParticipant(participant, participant.customParticipantId ?? '')),
      ]);
    }),

  transcript: ({ meetingId }) =>
    Stream.suspend(() => {
      const meeting = joinedMeeting(session, meetingId);
      if (!meeting) {
        return Stream.fail(notJoined(meetingId));
      }
      return Stream.callback<CallsService.SpeakerSegment, Service.Failure>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            // RealtimeKit revises a segment under one id, then sends its final text, sometimes twice.
            const seen = new Set<string>();
            const unsubscribeTranscript = meeting.onTranscript((transcript) => {
              const text = transcript.transcript.trim();
              if (transcript.isPartialTranscript || text.length === 0 || seen.has(transcript.id)) {
                return;
              }
              seen.add(transcript.id);
              Queue.offerUnsafe(queue, { speaker: transcript.name, text, started: transcript.date.toISOString() });
            });
            // The stream ends when the device leaves this meeting.
            const unsubscribeSession = session.changed.on((current) => {
              if (current !== meeting) {
                Queue.endUnsafe(queue);
              }
            });
            return () => {
              unsubscribeTranscript();
              unsubscribeSession();
            };
          }),
          (unsubscribe) => Effect.sync(unsubscribe),
        ),
      );
    }),
});
