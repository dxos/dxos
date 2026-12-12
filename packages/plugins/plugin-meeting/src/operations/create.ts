// Copyright 2025 DXOS.org

import * as Effect from 'effect/Effect';

import { getSpace } from '@dxos/client/echo';
import * as Operation from '@dxos/compute/Operation';
import { Obj, Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as TranscriptOperation from '@dxos/plugin-transcription/TranscriptOperation';
import { Text } from '@dxos/schema';

import { Meeting, MeetingOperation } from '#types';

const handler: Operation.WithHandler<typeof MeetingOperation.Create> = MeetingOperation.Create.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ name, channel, event, db: targetDb }) {
      const eventTarget = event && (yield* Effect.promise(() => event.load()));
      // Space is derived from whichever anchor is supplied (channel for in-call meetings, event otherwise).
      // Both anchors must resolve to the same space, else the meeting would be written to one DB while
      // linking an event in another — breaking event→meeting lookup.
      const channelSpace = channel ? getSpace(channel) : undefined;
      const eventSpace = eventTarget ? getSpace(eventTarget) : undefined;
      invariant(channelSpace || eventSpace || targetDb, 'create meeting requires a channel, event or db');
      invariant(
        !channelSpace || !eventSpace || channelSpace === eventSpace,
        'channel and event must belong to the same space',
      );
      const db = channelSpace?.db ?? eventSpace?.db ?? targetDb;
      invariant(db);
      const { object: transcript } = yield* Operation.invoke(TranscriptOperation.Create, { db });
      // `event` is a Ref (works for feed/queue events, unlike a relation endpoint).
      const meeting = Obj.make(Meeting.Meeting, {
        name,
        participants: [],
        transcript: Ref.make(transcript),
        notes: Ref.make(Text.make()),
        summary: Ref.make(Text.make()),
        // Present from the start, so two peers' first attachments both land in one array.
        attachments: [],
        ...(event ? { event } : {}),
      });

      // Persist the meeting here when created from an event or a bare db (neither caller has another
      // add path); callers that pass only a channel add the returned meeting themselves.
      if (event || (targetDb && !channel)) {
        db.add(meeting);
      }

      return { object: meeting };
    }),
  ),
);

export default handler;
