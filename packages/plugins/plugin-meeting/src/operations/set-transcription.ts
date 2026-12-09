//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as CallsCapabilities from '@dxos/plugin-calls/CallsCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Attention } from '@dxos/react-ui-attention/types';
import { Channel } from '@dxos/types';

import { Meeting, MeetingActivity, MeetingCapabilities, MeetingOperation } from '#types';

import { resolveUri } from './resolve-uri.ts';

/** Makes the meeting the room's transcript goes to active: the room's own meeting, or a new one for a channel. */
const activateRoomMeeting = Effect.fnUntraced(function* (roomId: string) {
  const anchor = yield* resolveUri(roomId);
  if (Obj.instanceOf(Meeting.Meeting, anchor)) {
    yield* Operation.invoke(MeetingOperation.SetActive, { object: anchor });
    return;
  }

  if (!Obj.instanceOf(Channel.Channel, anchor)) {
    return;
  }
  const store = yield* Capability.get(MeetingCapabilities.State);
  if (!store.state.activeMeeting) {
    const db = Obj.getDatabase(anchor);
    invariant(db);
    const { object } = yield* Operation.invoke(MeetingOperation.Create, { channel: anchor });
    const { object: added } = yield* Operation.invoke(SpaceOperation.AddObject, { object }, { spaceId: db.spaceId });
    invariant(Obj.instanceOf(Meeting.Meeting, added));
    yield* Operation.invoke(MeetingOperation.SetActive, { object: added });
  }
  // A channel's call shows the transcript as a companion beside the channel.
  yield* Operation.invoke(LayoutOperation.UpdateCompanion, { subject: Attention.linkedSegment('transcript') });
});

const handler: Operation.WithHandler<typeof MeetingOperation.SetTranscription> = MeetingOperation.SetTranscription.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ enabled, roomId }) {
      if (enabled && roomId) {
        yield* activateRoomMeeting(roomId);
      }

      const callManager = yield* Capability.get(CallsCapabilities.Manager);
      // Shared with the call, so every participant keeps or stops keeping their own speech together.
      callManager.setActivity(MeetingActivity.TRANSCRIPTION_KEY, {
        enabled,
      } satisfies MeetingActivity.TranscriptionPayload);
    }),
  ),
);

export default handler;
