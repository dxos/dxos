//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { CallsServiceClient } from '@dxos/client/calls';
import * as Operation from '@dxos/compute/Operation';
import { Context } from '@dxos/context';
import { Obj, Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Attention } from '@dxos/react-ui-attention/types';
import { Channel } from '@dxos/types';

import { Meeting, MeetingActivity, MeetingCapabilities, MeetingOperation } from '#types';

import * as ParticipantControl from '../process/ParticipantControl.ts';
import { withExpectedAgent } from './expected-agent.ts';
import { resolveUri } from './resolve-uri.ts';
import { TranscriptionRequests } from './transcription-requests.ts';

/**
 * How long a start waits for the joined call's RealtimeKit meeting: Start transcription is offered as soon as Join is
 * pressed, a few seconds before the device's session is in a meeting.
 */
const CALL_READY_TIMEOUT = Duration.seconds(30);

/** Module state, so a request outlives the surface that issued it and a later Stop supersedes a pending Start. */
const requests = new TranscriptionRequests();

/**
 * Makes the meeting the room's transcript goes to active: the room's own meeting, or a new one for a channel.
 * Returns that meeting, or nothing when the room has none; `current` is checked after each wait, so a request that was
 * superseded or outlived its call writes nothing.
 */
const activateRoomMeeting = Effect.fnUntraced(function* (roomId: string, current: () => boolean) {
  const anchor = yield* resolveUri(roomId);
  if (!current()) {
    return undefined;
  }
  if (Obj.instanceOf(Meeting.Meeting, anchor)) {
    yield* Operation.invoke(MeetingOperation.SetActive, { object: anchor });
    return anchor;
  }

  if (!Obj.instanceOf(Channel.Channel, anchor)) {
    return undefined;
  }
  const store = yield* Capability.get(MeetingCapabilities.State);
  if (!store.state.activeMeeting) {
    const db = Obj.getDatabase(anchor);
    invariant(db);
    const { object } = yield* Operation.invoke(MeetingOperation.Create, { channel: anchor });
    const { object: added } = yield* Operation.invoke(SpaceOperation.AddObject, { object }, { spaceId: db.spaceId });
    invariant(Obj.instanceOf(Meeting.Meeting, added));
    if (!current()) {
      return undefined;
    }
    yield* Operation.invoke(MeetingOperation.SetActive, { object: added });
  }
  // A channel's call shows the transcript as a companion beside the channel.
  yield* Operation.invoke(LayoutOperation.UpdateCompanion, { subject: Attention.linkedSegment('transcript') });
  return store.state.activeMeeting;
});

/** The meeting the room's transcript goes to, without activating one: the room's own meeting, or a channel's active one. */
const roomMeeting = Effect.fnUntraced(function* (roomId: string) {
  const anchor = yield* resolveUri(roomId);
  if (Obj.instanceOf(Meeting.Meeting, anchor)) {
    return anchor;
  }
  const store = yield* Capability.get(MeetingCapabilities.State);
  return Obj.instanceOf(Channel.Channel, anchor) ? store.state.activeMeeting : undefined;
});

/**
 * The room's listener on EDGE, through calls-service. A stop names the call the listener was started for, else the
 * call this device is in, else the room's meeting: calls-service reads the space from that meeting's title.
 */
const edgeListener = (
  calls: () => CallsServiceClient,
  roomId: string,
  joinedMeetingId: () => string | undefined,
): ParticipantControl.EdgeListener => ({
  start: ({ meeting, meetingId }) =>
    Effect.tryPromise({
      try: () => calls().startMeetingListener(Context.default(), { meeting, meetingId }),
      catch: (cause) => new CallsService.CallsError({ cause }),
    }),
  stop: ({ meeting, meetingId }) =>
    Effect.tryPromise({
      try: async () => {
        const call = meetingId ?? joinedMeetingId() ?? (await calls().findCallRoomMeeting(Context.default(), roomId));
        if (!call) {
          log.info('no call for the room; no listener to stop', { roomId });
          return;
        }
        await calls().stopMeetingListener(Context.default(), { meeting, meetingId: call });
      },
      catch: (cause) => new CallsService.CallsError({ cause }),
    }),
});

const handler: Operation.WithHandler<typeof MeetingOperation.SetTranscription> = MeetingOperation.SetTranscription.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ enabled, roomId }) {
      const callManager = yield* Capability.get(CallsCapabilities.Manager);
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      // Names this device as the starter, so the rest of the call sees the transcription for as long as it is in it.
      const setActivity = () => {
        const device = enabled ? registry.get(callManager.selfAtom)?.id : undefined;
        const payload: MeetingActivity.TranscriptionPayload = device ? { device } : {};
        callManager.setActivity(MeetingActivity.TRANSCRIPTION_KEY, payload);
      };
      if (roomId === undefined) {
        setActivity();
        return;
      }

      const media = yield* Capability.get(CallsCapabilities.MediaService);
      /** The RealtimeKit meeting the device's session is in, once it is in one; nothing if not within the timeout. */
      const joinedMeetingId = Effect.callback<CallsService.MeetingId>((resume) => {
        const current = registry.get(media.state).meetingId;
        if (current) {
          resume(Effect.succeed(current));
          return;
        }
        const unsubscribe = registry.subscribe(media.state, ({ meetingId }) => {
          if (meetingId) {
            // The cleanup below runs only on interruption, so a wait that succeeds unsubscribes itself.
            unsubscribe();
            resume(Effect.succeed(meetingId));
          }
        });
        return Effect.sync(unsubscribe);
      }).pipe(Effect.timeoutOption(CALL_READY_TIMEOUT), Effect.map(Option.getOrUndefined));
      const settings = yield* Capability.get(MeetingCapabilities.SettingsAtom);
      // The app's process manager, not this operation's own: an operation runs as a process, whose manager spawns only
      // local children, and the participant process belongs on EDGE and must outlive this operation.
      const manager = yield* Capability.get(Capabilities.ProcessManager);
      const client = yield* Capability.get(ClientCapabilities.Client);
      // Read per call: `client.edge` invariants while EDGE is unavailable, as in a story that listens locally.
      const edge = edgeListener(
        () => new CallsServiceClient(client.edge.http),
        roomId,
        () => registry.get(media.state).meetingId,
      );
      const session = {
        joinedAtom: callManager.joinedAtom,
        roomIdAtom: callManager.roomIdAtom,
        stoppedAtom: Atom.make((get) =>
          MeetingActivity.isStopped(get(media.activities)[MeetingActivity.TRANSCRIPTION_KEY]),
        ),
      };
      yield* Effect.acquireUseRelease(
        Effect.sync(() => requests.begin(registry, session, roomId)),
        (request) => {
          // The participant process writes the transcript; stopping it makes its agent leave the call. The listener this
          // app started is found by the room, whatever meeting is selected now.
          const stop = Effect.gen(function* () {
            const meeting = yield* roomMeeting(roomId);
            const location = registry.get(settings).processHost ?? 'edge';
            yield* ParticipantControl.stop(manager, { roomId, meeting, location, edge });
            if (request.current()) {
              setActivity();
            }
            return true;
          });

          /** Whether a listener was started: false when the room has no meeting or call, or the request was superseded. */
          const start = Effect.gen(function* () {
            const meeting = yield* activateRoomMeeting(roomId, request.current);
            // The RealtimeKit meeting the device's session is in: the call the process listens to.
            const meetingId = meeting ? yield* joinedMeetingId : undefined;
            if (!meeting || !meetingId) {
              if (request.current()) {
                log.warn('no meeting or call for the room; transcription left off', { roomId, meetingId });
              }
              return false;
            }
            // The routines that annotate and summarize the transcript; transcription goes on without one that cannot be made.
            const db = Obj.getDatabase(meeting);
            if (db && request.current()) {
              const input = { meeting: Ref.make(meeting) };
              const options = { spaceId: db.spaceId };
              yield* Effect.forEach(
                [
                  Operation.invoke(MeetingOperation.EnsureExtraction, input, options),
                  Operation.invoke(MeetingOperation.EnsureSummary, input, options),
                ],
                Effect.catchCause((cause) =>
                  Effect.sync(() => log.warn('meeting routine not made', { roomId, cause })),
                ),
              );
            }
            const location = registry.get(settings).processHost ?? 'edge';
            // A Stop issued while the process was spawning has stopped it already, so only a still-wanted start shows.
            if (
              !request.current() ||
              !(yield* ParticipantControl.start(manager, { roomId, meeting, meetingId, location, edge }))
            ) {
              return false;
            }
            // Another device's Stop may have reached calls-service before this start did, so the start is undone here.
            if (!request.current() && request.stopped()) {
              yield* ParticipantControl.stop(manager, { roomId, meeting, location, edge });
              return false;
            }
            if (request.current()) {
              setActivity();
            }
            return true;
          });

          // The agent's tile shows it joining or leaving at once, on this device, until the call's roster catches up.
          return enabled
            ? withExpectedAgent(callManager, 'joining', start)
            : withExpectedAgent(callManager, 'leaving', stop);
        },
        (request) => Effect.sync(() => request.dispose()),
      );
    }),
  ),
);

export default handler;
