// Copyright 2025 DXOS.org

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';

import { Meeting, MeetingCapabilities, MeetingOperation } from '#types';

import { resolveUri } from './resolve-uri.ts';

const handler: Operation.WithHandler<typeof MeetingOperation.HandlePayload> = MeetingOperation.HandlePayload.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ meetingId }) {
      const store = yield* Capability.get(MeetingCapabilities.State);
      // The id is the meeting's absolute URI (`SetActive`); one not replicated here yet is not written to.
      const meeting = meetingId ? yield* resolveUri(meetingId) : undefined;
      store.updateState((current) => ({
        ...current,
        activeMeeting: meeting && Obj.instanceOf(Meeting.Meeting, meeting) ? meeting : undefined,
      }));
    }),
  ),
);

export default handler;
