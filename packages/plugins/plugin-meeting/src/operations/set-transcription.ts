//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import type * as CallsService from '@dxos/plugin-calls/CallsService';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Attention } from '@dxos/react-ui-attention/types';
import { Channel } from '@dxos/types';

import { Meeting, MeetingActivity, MeetingCapabilities, MeetingOperation } from '#types';

import * as ParticipantControl from '../process/ParticipantControl.ts';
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
      yield* Effect.acquireUseRelease(
        Effect.sync(() => requests.begin(registry, callManager, roomId)),
        (request) =>
          Effect.gen(function* () {
            if (!enabled) {
              // The participant process writes the transcript; stopping it makes its agent leave the call. The process this
              // app started is found by the room, whatever meeting is selected now.
              const meeting = yield* roomMeeting(roomId);
              yield* ParticipantControl.stop(manager, { roomId, meeting });
              if (request.current()) {
                setActivity();
              }
              return;
            }

            const meeting = yield* activateRoomMeeting(roomId, request.current);
            // The RealtimeKit meeting the device's session is in: the call the process listens to.
            const meetingId = meeting ? yield* joinedMeetingId : undefined;
            if (!meeting || !meetingId) {
              if (request.current()) {
                log.warn('no meeting or call for the room; transcription left off', { roomId, meetingId });
              }
              return;
            }
            const location = registry.get(settings).processHost ?? 'edge';
            // A Stop issued while the process was spawning has stopped it already, so only a still-wanted start shows.
            if (
              request.current() &&
              (yield* ParticipantControl.start(manager, { roomId, meeting, meetingId, location }))
            ) {
              if (request.current()) {
                setActivity();
              }
            }
          }),
        (request) => Effect.sync(() => request.dispose()),
      );
    }),
  ),
);

export default handler;
