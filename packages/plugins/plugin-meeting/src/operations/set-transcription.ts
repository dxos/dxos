//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Attention } from '@dxos/react-ui-attention/types';
import { Channel } from '@dxos/types';

import { Meeting, MeetingActivity, MeetingCapabilities, MeetingOperation } from '#types';

import { resolveUri } from './resolve-uri.ts';
import { TranscriptionRequests } from './transcription-requests.ts';

/** Module state, so a request outlives the surface that issued it and a later Stop supersedes a pending Start. */
const requests = new TranscriptionRequests();

/**
 * Makes the meeting the room's transcript goes to active: the room's own meeting, or a new one for a channel.
 * Returns whether a meeting is active for the room; `current` is checked after each wait, so a request that was
 * superseded or outlived its call writes nothing.
 */
const activateRoomMeeting = Effect.fnUntraced(function* (roomId: string, current: () => boolean) {
  const anchor = yield* resolveUri(roomId);
  if (!current()) {
    return false;
  }
  if (Obj.instanceOf(Meeting.Meeting, anchor)) {
    yield* Operation.invoke(MeetingOperation.SetActive, { object: anchor });
    return true;
  }

  if (!Obj.instanceOf(Channel.Channel, anchor)) {
    return false;
  }
  const store = yield* Capability.get(MeetingCapabilities.State);
  if (!store.state.activeMeeting) {
    const db = Obj.getDatabase(anchor);
    invariant(db);
    const { object } = yield* Operation.invoke(MeetingOperation.Create, { channel: anchor });
    const { object: added } = yield* Operation.invoke(SpaceOperation.AddObject, { object }, { spaceId: db.spaceId });
    invariant(Obj.instanceOf(Meeting.Meeting, added));
    if (!current()) {
      return false;
    }
    yield* Operation.invoke(MeetingOperation.SetActive, { object: added });
  }
  // A channel's call shows the transcript as a companion beside the channel.
  yield* Operation.invoke(LayoutOperation.UpdateCompanion, { subject: Attention.linkedSegment('transcript') });
  return true;
});

const handler: Operation.WithHandler<typeof MeetingOperation.SetTranscription> = MeetingOperation.SetTranscription.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ enabled, roomId }) {
      const callManager = yield* Capability.get(CallsCapabilities.Manager);
      // Shared with the call, so every participant keeps or stops keeping their own speech together.
      const setActivity = () =>
        callManager.setActivity(MeetingActivity.TRANSCRIPTION_KEY, {
          enabled,
        } satisfies MeetingActivity.TranscriptionPayload);
      if (roomId === undefined) {
        setActivity();
        return;
      }

      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      yield* Effect.acquireUseRelease(
        Effect.sync(() => requests.begin(registry, callManager, roomId)),
        (request) =>
          Effect.gen(function* () {
            if (enabled && !(yield* activateRoomMeeting(roomId, request.current))) {
              if (request.current()) {
                log.warn('no meeting for the room; transcription left off', { roomId });
              }
              return;
            }
            if (request.current()) {
              setActivity();
            }
          }),
        (request) => Effect.sync(() => request.dispose()),
      );
    }),
  ),
);

export default handler;
