//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { Transcript } from '@dxos/types';

import { MeetingOperation } from '#types';

import * as Addressing from '../process/Addressing.ts';

const handler: Operation.WithHandler<typeof MeetingOperation.Reply> = MeetingOperation.Reply.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ meeting: meetingRef, text, replyTo }) {
      // A typed failure, not a defect: the agent sees a bad `meeting` in the tool result and can retry.
      const meeting = yield* Database.load(meetingRef);
      const transcript = yield* Database.load(meeting.transcript).pipe(Effect.orDie);
      const feed = yield* Database.load(transcript.feed).pipe(Effect.orDie);
      const id = EntityId.random();
      yield* Feed.append(feed, [
        Transcript.makeEntry({
          _tag: 'utterance',
          id,
          final: true,
          text,
          start: Date.now() - Transcript.startedAt(transcript),
          speaker: { id: 'agent', actor: { role: 'assistant', name: Addressing.AGENT_NAME } },
          ...(replyTo !== undefined && { replyTo }),
        }),
      ]);
      yield* Database.flush();
      return { line: id };
    }),
  ),
);

export default handler;
