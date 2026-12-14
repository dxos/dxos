//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Obj } from '@dxos/echo';
import { Message } from '@dxos/types';

import { MeetingOperation } from '#types';

import * as Addressing from '../process/Addressing.ts';

const handler: Operation.WithHandler<typeof MeetingOperation.Reply> = MeetingOperation.Reply.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ meeting: meetingRef, text, replyTo }) {
      // A typed failure, not a defect: the agent sees a bad `meeting` in the tool result and can retry.
      const meeting = yield* Database.load(meetingRef);
      const transcript = yield* Database.load(meeting.transcript).pipe(Effect.orDie);
      const feed = yield* Database.load(transcript.feed).pipe(Effect.orDie);
      const started = new Date().toISOString();
      const message = Obj.make(Message.Message, {
        created: started,
        // A named participant: the transcript shows its byline, where an assistant-role line renders as a marker.
        sender: { name: Addressing.AGENT_NAME },
        blocks: [{ _tag: 'transcript', started, text }],
        properties: { meeting: { agent: true, ...(replyTo !== undefined ? { replyTo } : {}) } },
      });
      yield* Feed.append(feed, [message]);
      yield* Database.flush();
      return { line: message.id };
    }),
  ),
);

export default handler;
